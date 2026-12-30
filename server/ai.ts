import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

// ---------------------------------------------------------------------------
// Provider Abstraction (Gemini primary; local Ollama-compatible slot ready)
// ---------------------------------------------------------------------------

export type AiTaskTier = 'fast' | 'standard' | 'planning';

export interface AiCompletionRequest {
  systemInstruction: string;
  input: string;
  tier?: AiTaskTier;
  jsonSchema?: Record<string, unknown>;
}

export interface AiCompletionResponse {
  text: string;
  modelUsed: string;
  fallbackUsed?: boolean;
  provider: 'gemini' | 'deterministic';
}

export interface ModelPoolEntryStatus {
  model: string;
  status: 'ready' | 'cooldown';
  reason?: 'rate_limit' | 'overloaded' | 'timeout' | 'unavailable';
  retryAfterSeconds?: number;
}

export interface AiProvider {
  readonly name: 'gemini';
  complete(req: AiCompletionRequest): Promise<AiCompletionResponse>;
}

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_FALLBACK_MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-3-flash-preview',
  'gemini-helium',
  'gemma-4-26b-a4b-it',
];
const FAST_FALLBACK_MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-3-flash-preview',
  'gemma-4-26b-a4b-it',
];
const THINKING_LEVEL_MODELS = new Set(['gemini-3.5-flash-lite', 'gemini-helium']);
const TOTAL_DEADLINE_MS = 28_000;
const PER_MODEL_TIMEOUT_MS = 10_500;

type FailureKind = 'auth' | 'bad_request' | 'rate_limit' | 'overloaded' | 'timeout' | 'unavailable' | 'other';

interface CooldownEntry {
  until: number;
  reason: 'rate_limit' | 'overloaded' | 'timeout' | 'unavailable';
  failures: number;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryDelayMs(message: string): number | null {
  // Matches Google API strings like "Please retry in 15h25m20s" or "retry in 42s"
  const full = message.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i);
  if (!full || (!full[1] && !full[2] && !full[3])) return null;
  const hours = Number(full[1] || 0);
  const minutes = Number(full[2] || 0);
  const seconds = Number(full[3] || 0);
  const totalMs = (hours * 3600 + minutes * 60 + seconds) * 1000;
  if (!Number.isFinite(totalMs) || totalMs <= 0) return null;
  return Math.min(totalMs, 6 * 60 * 60 * 1000);
}

function classifyError(error: unknown): FailureKind {
  const name = error instanceof Error ? error.name : '';
  const msg = error instanceof Error ? error.message : String(error);

  if (
    msg.includes('API_KEY_INVALID') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('401') ||
    msg.includes('403')
  ) {
    return 'auth';
  }
  if (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('RateLimit') ||
    msg.includes('429')
  ) {
    return 'rate_limit';
  }
  if (
    name === 'APIConnectionTimeoutError' ||
    name === 'TimeoutError' ||
    name === 'AbortError' ||
    msg.includes('timed out') ||
    msg.includes('ETIMEDOUT')
  ) {
    return 'timeout';
  }
  if (msg.includes('NOT_FOUND') || msg.includes('404')) {
    return 'unavailable';
  }
  if (
    name === 'InternalServerError' ||
    msg.includes('500') ||
    msg.includes('502') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('high demand') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('ECONNRESET') ||
    msg.includes('fetch failed')
  ) {
    return 'overloaded';
  }
  if (msg.includes('400') || msg.includes('INVALID_ARGUMENT')) {
    return 'bad_request';
  }
  return 'other';
}

function resolveModelPool(tier: AiTaskTier = 'standard'): string[] {
  const primary = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
  const envFallbacks = (process.env.GEMINI_FALLBACK_MODELS || '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  const defaults = tier === 'fast' ? FAST_FALLBACK_MODELS : DEFAULT_FALLBACK_MODELS;
  const list = [primary, ...(envFallbacks.length > 0 ? envFallbacks : defaults)];
  return Array.from(new Set(list));
}

export class GeminiProvider implements AiProvider {
  readonly name = 'gemini' as const;
  private client: GoogleGenAI | null;
  private hasApiKey: boolean;
  private cooldowns = new Map<string, CooldownEntry>();

  constructor(apiKey?: string) {
    this.hasApiKey = Boolean(apiKey && apiKey.trim().length > 0);
    this.client = this.hasApiKey
      ? new GoogleGenAI({
          apiKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        })
      : null;
  }

  private isCoolingDown(model: string, now = Date.now()): boolean {
    const entry = this.cooldowns.get(model);
    if (!entry) return false;
    if (entry.until <= now) {
      this.cooldowns.delete(model);
      return false;
    }
    return true;
  }

  private recordFailure(model: string, kind: FailureKind, message: string) {
    if (kind !== 'rate_limit' && kind !== 'overloaded' && kind !== 'timeout' && kind !== 'unavailable') {
      return;
    }
    const prev = this.cooldowns.get(model);
    const failures = (prev?.failures || 0) + 1;
    let durationMs: number;
    if (kind === 'rate_limit') {
      durationMs = parseRetryDelayMs(message) ?? 10 * 60_000;
    } else if (kind === 'unavailable') {
      durationMs = 30 * 60_000;
    } else if (kind === 'timeout') {
      durationMs = failures >= 2 ? 3 * 60_000 : 60_000;
    } else {
      durationMs = failures >= 2 ? 2 * 60_000 : 45_000;
    }
    this.cooldowns.set(model, {
      until: Date.now() + durationMs,
      reason: kind,
      failures,
    });
  }

  getPoolStatus(tier: AiTaskTier = 'standard'): ModelPoolEntryStatus[] {
    const now = Date.now();
    return resolveModelPool(tier).map((model) => {
      const entry = this.cooldowns.get(model);
      if (entry && entry.until > now) {
        return {
          model,
          status: 'cooldown',
          reason: entry.reason,
          retryAfterSeconds: Math.ceil((entry.until - now) / 1000),
        };
      }
      return { model, status: 'ready' };
    });
  }

  async complete(req: AiCompletionRequest): Promise<AiCompletionResponse> {
    if (!this.client || !this.hasApiKey) {
      throw new Error('MISSING_GEMINI_API_KEY');
    }

    const pool = resolveModelPool(req.tier);
    const primaryModel = pool[0];
    const now = Date.now();

    // Prefer ready models first; if every model is cooling down, still probe the one expiring soonest.
    const readyModels = pool.filter((m) => !this.isCoolingDown(m, now));
    const orderedCandidates =
      readyModels.length > 0
        ? readyModels
        : [...pool].sort(
            (a, b) => (this.cooldowns.get(a)?.until || 0) - (this.cooldowns.get(b)?.until || 0),
          );

    const responseFormat = req.jsonSchema
      ? { type: 'text' as const, mime_type: 'application/json' as const, schema: req.jsonSchema }
      : { type: 'text' as const, mime_type: 'application/json' as const };

    const deadline = Date.now() + TOTAL_DEADLINE_MS;
    let lastError: unknown;

    for (let i = 0; i < orderedCandidates.length; i += 1) {
      const remaining = deadline - Date.now();
      if (remaining < 2_000) break;

      const model = orderedCandidates[i];
      const timeout = Math.min(PER_MODEL_TIMEOUT_MS, remaining);
      const useThinking = THINKING_LEVEL_MODELS.has(model);
      const thinkingLevel =
        req.tier === 'fast'
          ? 'minimal'
          : req.tier === 'planning' && model !== 'gemini-3.5-flash-lite'
            ? 'medium'
            : 'low';

      try {
        const interaction = await this.client.interactions.create(
          {
            model,
            system_instruction: req.systemInstruction,
            input: req.input,
            response_format: responseFormat,
            store: false,
            stream: false,
            ...(useThinking ? { generation_config: { thinking_level: thinkingLevel } } : {}),
          },
          { timeout, maxRetries: 0 },
        );
        this.cooldowns.delete(model);
        return {
          text: interaction.output_text || '',
          modelUsed: model,
          fallbackUsed: model !== primaryModel,
          provider: 'gemini',
        };
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        const kind = classifyError(err);

        // Invalid API key fails on every model — stop immediately.
        if (kind === 'auth') {
          throw err;
        }

        this.recordFailure(model, kind, msg);
        console.warn(`[LIFE OS AI Pool] ${model} failed (${kind}); trying next fallback.`);

        const hasNext = i < orderedCandidates.length - 1;
        if (!hasNext) {
          break;
        }

        // Only pause briefly for transient overload; rate limits & unavailable switch instantly.
        if (kind === 'overloaded') {
          const pause = 200 + Math.floor(Math.random() * 200);
          if (deadline - Date.now() > pause + 2_000) {
            await sleep(pause);
          }
        }
      }
    }

    throw lastError ?? new Error('All configured AI models are temporarily unavailable.');
  }
}

// ---------------------------------------------------------------------------
// Zod Request & AI Output Schemas
// ---------------------------------------------------------------------------

function boundedRecordList(maxItems: number) {
  return z
    .array(z.record(z.string(), z.unknown()))
    .max(500)
    .transform((arr) => arr.slice(0, maxItems))
    .optional();
}

export const ContextSchema = z.object({
  today: z.string().max(32).optional(),
  profile: z.record(z.string(), z.unknown()).nullable().optional(),
  goals: boundedRecordList(60),
  tasks: boundedRecordList(150),
  habits: boundedRecordList(60),
  careerItems: boundedRecordList(80),
  workouts: boundedRecordList(60),
  bodyLogs: boundedRecordList(50),
  meals: boundedRecordList(60),
  pantryItems: boundedRecordList(80),
  groceryItems: boundedRecordList(80),
  expenses: boundedRecordList(80),
  careRoutines: boundedRecordList(40),
  journalEntries: boundedRecordList(60),
  personalEvents: boundedRecordList(60),
  memories: boundedRecordList(80),
});

export type AiContext = z.infer<typeof ContextSchema>;

export const ChatRequestSchema = z.object({
  message: z.string().trim().min(1).max(4000),
  conversationSummary: z.string().max(2000).nullable().optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(6500),
      }),
    )
    .max(20)
    .transform((arr) => arr.slice(-12))
    .optional(),
  context: ContextSchema.default({}),
});

export const GoalDecomposeSchema = z.object({
  title: z.string().min(2).max(140),
  description: z.string().max(800).optional(),
  category: z.string().max(40),
  targetDate: z.string().max(20).optional(),
  context: ContextSchema.optional(),
});

export const MealSuggestSchema = z.object({
  ingredients: z.array(z.string().max(60)).max(30),
  maxMinutes: z.number().min(5).max(180).optional(),
  mealType: z.enum(['breakfast', 'lunch', 'dinner', 'snack']).optional(),
  dietaryPreferences: z.string().max(300).optional(),
  allergies: z.string().max(200).optional(),
});

export const SummarizeConversationSchema = z.object({
  previousSummary: z.string().max(2000).nullable().optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(6500),
      }),
    )
    .min(1)
    .max(24),
});

const ACTION_TYPES = [
  'create_task',
  'create_goal',
  'create_habit',
  'create_workout',
  'create_meal',
  'create_grocery',
  'create_career_item',
  'create_memory',
  'reschedule_task',
] as const;

export const ProposedActionSchema = z.object({
  id: z.string().min(1).max(40),
  type: z.enum(ACTION_TYPES),
  label: z.string().min(1).max(180),
  payload: z.record(z.string(), z.unknown()),
});

export const ChatResponseSchema = z.object({
  reply: z.string().min(1).max(6000),
  intent: z.string().max(40).optional(),
  agents: z.array(z.string().max(40)).max(4).default(['Life Coordinator']),
  proposedActions: z.array(ProposedActionSchema).max(10).default([]),
});

export const DailyBriefingSchema = z.object({
  headline: z.string().min(1).max(300),
  priorities: z.array(z.string().max(280)).max(5),
  conflicts: z.array(z.string().max(280)).max(6),
  suggestions: z.array(z.string().max(300)).max(4),
});

export const GoalDecompositionResponseSchema = z.object({
  rationale: z.string().min(1).max(600),
  milestones: z
    .array(
      z.object({
        title: z.string().min(1).max(160),
        dueDate: z.string().max(20),
        done: z.boolean().default(false),
      }),
    )
    .max(12),
  weeklyObjectives: z.array(z.string().max(240)).max(6),
  dailyTasks: z
    .array(
      z.object({
        title: z.string().min(1).max(160),
        priority: z.enum(['high', 'medium', 'low']).catch('medium'),
        startTime: z.string().max(16).optional(),
        endTime: z.string().max(16).optional(),
      }),
    )
    .max(8),
});

export const MealSuggestResponseSchema = z.object({
  recipes: z
    .array(
      z.object({
        title: z.string().min(1).max(160),
        prepMinutes: z.number().min(1).max(300),
        caloriesEstimate: z.number().min(0).max(4000),
        usedIngredients: z.array(z.string().max(60)).max(25),
        missingIngredients: z.array(z.string().max(60)).max(20),
        steps: z.array(z.string().max(320)).max(10),
      }),
    )
    .max(5),
});

export const WeeklyReviewSchema = z.object({
  summary: z.string().min(1).max(800),
  wins: z.array(z.string().max(280)).max(5),
  gaps: z.array(z.string().max(280)).max(5),
  nextWeekFocus: z.array(z.string().max(300)).max(5),
});

export function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  try {
    const val = JSON.parse(trimmed);
    return val && typeof val === 'object' && !Array.isArray(val)
      ? (val as Record<string, unknown>)
      : null;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        const val = JSON.parse(trimmed.slice(start, end + 1));
        return val && typeof val === 'object' && !Array.isArray(val)
          ? (val as Record<string, unknown>)
          : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function sanitizeProposedActions(rawActions: unknown): Array<z.infer<typeof ProposedActionSchema>> {
  if (!Array.isArray(rawActions)) return [];
  const valid: Array<z.infer<typeof ProposedActionSchema>> = [];
  for (let i = 0; i < Math.min(rawActions.length, 10); i += 1) {
    const item = rawActions[i];
    const parsed = ProposedActionSchema.safeParse({
      ...(item && typeof item === 'object' ? (item as Record<string, unknown>) : {}),
      id:
        item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string'
          ? (item as { id: string }).id.slice(0, 40)
          : `act_${i + 1}`,
    });
    if (parsed.success) {
      valid.push(parsed.data);
    }
  }
  return valid;
}

// ---------------------------------------------------------------------------
// Intent Detection & Cost-Saving Deterministic Fast Paths
// ---------------------------------------------------------------------------

export type DetectedIntent =
  | 'list_tasks'
  | 'list_habits'
  | 'career'
  | 'goals'
  | 'plan_day'
  | 'create_action'
  | 'nutrition'
  | 'fitness'
  | 'finance'
  | 'journal'
  | 'memory'
  | 'general';

export function detectIntent(message: string): DetectedIntent {
  const m = message.toLowerCase().trim();
  if (
    /^(show|list|what are|view|check)\s+(my\s+)?(unfinished|pending|open|remaining|today'?s?)\s+tasks\??\.?$/i.test(m)
  ) {
    return 'list_tasks';
  }
  if (/^(show|list|what)\s+(my\s+)?(pending|remaining|today'?s?)\s+habits\??\.?$/i.test(m)) {
    return 'list_habits';
  }
  if (/\b(career|resume|interview|job|application|skill|certification|ai\/ml|portfolio)\b/.test(m)) {
    return 'career';
  }
  if (/\b(add|create|schedule|book|remind|log|remember|save|reschedule)\b/.test(m)) {
    return 'create_action';
  }
  if (/\b(plan my day|organize today|daily plan|my schedule)\b/.test(m)) {
    return 'plan_day';
  }
  if (/\b(cook|meal|recipe|dinner|lunch|breakfast|pantry|grocery|groceries|calories|diet)\b/.test(m)) {
    return 'nutrition';
  }
  if (/\b(workout|fitness|exercise|sleep|energy|gym|stretch|recovery|weight)\b/.test(m)) {
    return 'fitness';
  }
  if (/\b(budget|spend|spending|expense|saving|savings|bill|subscription|money|finance)\b/.test(m)) {
    return 'finance';
  }
  if (/\b(journal|mood|gratitude|stress|birthday|anniversary|event|family|friend)\b/.test(m)) {
    return 'journal';
  }
  if (/\b(goal|milestone|roadmap|progress|target)\b/.test(m)) {
    return 'goals';
  }
  if (/\b(memory|remember|forget|preference)\b/.test(m)) {
    return 'memory';
  }
  return 'general';
}

export function tryDeterministicReply(
  intent: DetectedIntent,
  ctx: AiContext,
): { reply: string; intent: DetectedIntent; agents: string[]; proposedActions: []; modelUsed: string; provider: 'deterministic' } | null {
  const today = ctx.today || new Date().toISOString().slice(0, 10);

  if (intent === 'list_tasks') {
    const tasks = (ctx.tasks || []).filter((t) => t.status !== 'completed');
    if (tasks.length === 0) {
      return {
        reply: 'You have no unfinished tasks right now. Want me to draft a plan for today or suggest a task tied to one of your active goals?',
        intent,
        agents: ['Scheduling'],
        proposedActions: [],
        modelUsed: 'rule-based',
        provider: 'deterministic',
      };
    }
    const rank: Record<string, number> = { high: 0, medium: 1, low: 2 };
    const sorted = [...tasks].sort((a, b) => {
      const pa = rank[String(a.priority || 'medium')] ?? 1;
      const pb = rank[String(b.priority || 'medium')] ?? 1;
      if (pa !== pb) return pa - pb;
      return String(a.dueDate || '').localeCompare(String(b.dueDate || ''));
    });
    const overdue = sorted.filter((t) => String(t.dueDate || '') && String(t.dueDate) < today);
    const lines = sorted.slice(0, 8).map((t, idx) => {
      const due = String(t.dueDate || 'No date');
      const time = t.startTime ? ` ${String(t.startTime)}` : '';
      const demo = t.isDemo ? ' (Sample)' : '';
      const flag = due < today ? ' — overdue' : due === today ? ' — today' : '';
      return `${idx + 1}. **${String(t.title || 'Untitled')}** (${String(t.priority || 'medium')}, ${due}${time})${flag}${demo}`;
    });
    const extra = sorted.length > 8 ? `\n\n…and ${sorted.length - 8} more open tasks in your Planner.` : '';
    const overdueNote =
      overdue.length > 0
        ? `\n\nYou have ${overdue.length} overdue item${overdue.length === 1 ? '' : 's'}. Ask "Reschedule my overdue tasks" if you want me to propose new slots.`
        : '';
    return {
      reply: `Here are your **${sorted.length} unfinished tasks** sorted by priority:\n\n${lines.join('\n')}${extra}${overdueNote}`,
      intent,
      agents: ['Scheduling'],
      proposedActions: [],
      modelUsed: 'rule-based',
      provider: 'deterministic',
    };
  }

  if (intent === 'list_habits') {
    const habits = ctx.habits || [];
    if (habits.length === 0) {
      return {
        reply: 'You have no habits set up yet. Try adding one small daily anchor in the Planner.',
        intent,
        agents: ['Habits'],
        proposedActions: [],
        modelUsed: 'rule-based',
        provider: 'deterministic',
      };
    }
    const pending = habits.filter((h) => !Array.isArray(h.completedDates) || !h.completedDates.includes(today));
    const done = habits.length - pending.length;
    if (pending.length === 0) {
      return {
        reply: `You completed all **${habits.length}/${habits.length}** habits logged for today.`,
        intent,
        agents: ['Habits'],
        proposedActions: [],
        modelUsed: 'rule-based',
        provider: 'deterministic',
      };
    }
    const lines = pending.map((h) => `- **${String(h.title)}** (${String(h.streak || 0)}d streak${h.targetTime ? `, target ${String(h.targetTime)}` : ''})`);
    return {
      reply: `You've completed **${done}/${habits.length}** habits today. Still remaining:\n\n${lines.join('\n')}`,
      intent,
      agents: ['Habits'],
      proposedActions: [],
      modelUsed: 'rule-based',
      provider: 'deterministic',
    };
  }

  return null;
}

// ---------------------------------------------------------------------------
// Relevant Context & Memory Retrieval (reduces token bloat)
// ---------------------------------------------------------------------------

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3),
  );
}

function relevanceScore(item: Record<string, unknown>, queryTokens: Set<string>, preferredCats: string[]): number {
  const hay = JSON.stringify(item).toLowerCase();
  let score = 0;
  queryTokens.forEach((tok) => {
    if (hay.includes(tok)) score += 3;
  });
  const cat = String(item.category || item.itemType || item.entryType || '').toLowerCase();
  if (preferredCats.some((p) => cat.includes(p))) score += 4;
  if (item.priority === 'high') score += 1;
  if (item.status === 'active' || item.status === 'pending' || item.status === 'in_progress') score += 1;
  return score;
}

function pickTop<T extends Record<string, unknown>>(
  arr: T[] | undefined,
  maxItems: number,
  queryTokens: Set<string>,
  preferredCats: string[] = [],
): T[] {
  if (!arr || arr.length === 0) return [];
  if (arr.length <= maxItems) return arr;
  return [...arr]
    .map((item) => ({ item, s: relevanceScore(item, queryTokens, preferredCats) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, maxItems)
    .map((x) => x.item);
}

export function buildRelevantContextJson(
  ctx: AiContext,
  queryText = '',
  intent: DetectedIntent = 'general',
): string {
  const tokens = tokenize(queryText);
  const today = ctx.today || new Date().toISOString().slice(0, 10);

  const intentCats: Record<DetectedIntent, string[]> = {
    career: ['career', 'education', 'skill', 'project', 'interview'],
    goals: ['career', 'education', 'fitness', 'health', 'finance'],
    plan_day: ['career', 'health', 'fitness', 'personal'],
    create_action: [],
    nutrition: ['diet', 'nutrition', 'food', 'meal'],
    fitness: ['fitness', 'health', 'workout', 'sleep'],
    finance: ['finance', 'budget', 'savings'],
    journal: ['reflection', 'gratitude', 'relationship', 'event'],
    memory: ['preference', 'profile', 'routine'],
    list_tasks: [],
    list_habits: [],
    general: [],
  };
  const cats = intentCats[intent] || [];

  // Always keep concise profile & today's high-signal items
  const goals = pickTop(ctx.goals, intent === 'career' || intent === 'goals' ? 15 : 8, tokens, cats);
  const tasks = pickTop(
    ctx.tasks,
    intent === 'plan_day' || intent === 'career' ? 25 : 15,
    tokens,
    cats,
  );
  const habits = pickTop(ctx.habits, 12, tokens, cats);
  const memories = pickTop(ctx.memories, 12, tokens, cats);

  // Include module arrays generously only when relevant (saves substantial tokens)
  const careerItems =
    intent === 'career' || intent === 'goals' || intent === 'general'
      ? pickTop(ctx.careerItems, intent === 'career' ? 25 : 10, tokens, cats)
      : [];
  const workouts =
    intent === 'fitness' || intent === 'plan_day' || intent === 'general'
      ? pickTop(ctx.workouts, intent === 'fitness' ? 15 : 5, tokens, cats)
      : [];
  const bodyLogs =
    intent === 'fitness' || intent === 'plan_day' || intent === 'general'
      ? (ctx.bodyLogs || []).slice(-7)
      : [];
  const meals =
    intent === 'nutrition' || intent === 'plan_day' || intent === 'general'
      ? pickTop(ctx.meals, intent === 'nutrition' ? 15 : 5, tokens, cats)
      : [];
  const pantryItems =
    intent === 'nutrition' || intent === 'create_action'
      ? (ctx.pantryItems || []).slice(0, 30)
      : [];
  const groceryItems =
    intent === 'nutrition' ? (ctx.groceryItems || []).slice(0, 20) : [];
  const expenses =
    intent === 'finance' || intent === 'general'
      ? pickTop(ctx.expenses, intent === 'finance' ? 30 : 10, tokens, cats)
      : [];
  const careRoutines =
    intent === 'plan_day' || intent === 'general'
      ? (ctx.careRoutines || []).slice(0, 10)
      : [];
  const journalEntries =
    intent === 'journal' || intent === 'plan_day' || intent === 'general'
      ? (ctx.journalEntries || []).slice(0, intent === 'journal' ? 12 : 5)
      : [];
  const personalEvents =
    intent === 'journal' || intent === 'plan_day' || intent === 'general'
      ? (ctx.personalEvents || []).slice(0, 10)
      : [];

  return JSON.stringify({
    today,
    profile: ctx.profile || {},
    goals,
    tasks,
    habits,
    careerItems,
    workouts,
    bodyLogs,
    meals,
    pantryItems,
    groceryItems,
    expenses,
    careRoutines,
    journalEntries,
    personalEvents,
    memories,
  });
}

// Compute concise cross-module snapshot stats to ground AI reasoning in facts
export function buildCrossModuleMetrics(ctx: AiContext): Record<string, unknown> {
  const today = ctx.today || new Date().toISOString().slice(0, 10);
  const tasks = ctx.tasks || [];
  const goals = ctx.goals || [];
  const habits = ctx.habits || [];
  const expenses = ctx.expenses || [];
  const events = ctx.personalEvents || [];

  const overdueTasks = tasks.filter(
    (t) => t.status !== 'completed' && typeof t.dueDate === 'string' && t.dueDate < today,
  ).length;
  const dueTodayTasks = tasks.filter((t) => t.dueDate === today);
  const doneTodayTasks = dueTodayTasks.filter((t) => t.status === 'completed').length;
  const completedAllTasks = tasks.filter((t) => t.status === 'completed').length;
  const habitsDoneToday = habits.filter(
    (h) => Array.isArray(h.completedDates) && h.completedDates.includes(today),
  ).length;
  const spentTotal = expenses
    .filter((e) => e.entryType !== 'savings')
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const savedTotal = expenses
    .filter((e) => e.entryType === 'savings')
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const upcomingEventsCount = events.filter(
    (ev) => typeof ev.date === 'string' && ev.date >= today,
  ).length;
  const avgGoalProgress =
    goals.length > 0
      ? Math.round(goals.reduce((s, g) => s + (Number(g.progress) || 0), 0) / goals.length)
      : 0;

  return {
    today,
    totalGoals: goals.length,
    avgGoalProgress,
    totalTasks: tasks.length,
    completedAllTasks,
    dueTodayCount: dueTodayTasks.length,
    doneTodayCount: doneTodayTasks,
    overdueTasks,
    habitsTotal: habits.length,
    habitsDoneToday,
    loggedSpending: Number(spentTotal.toFixed(2)),
    loggedSavings: Number(savedTotal.toFixed(2)),
    upcomingEventsCount,
  };
}
