import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import {
  buildCrossModuleMetrics,
  buildRelevantContextJson,
  ChatRequestSchema,
  ChatResponseSchema,
  ContextSchema,
  DailyBriefingSchema,
  detectIntent,
  extractJsonObject,
  GeminiProvider,
  GoalDecomposeSchema,
  GoalDecompositionResponseSchema,
  MealSuggestResponseSchema,
  MealSuggestSchema,
  sanitizeProposedActions,
  SummarizeConversationSchema,
  tryDeterministicReply,
  WeeklyReviewSchema,
} from './server/ai.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const aiProvider = new GeminiProvider(process.env.GEMINI_API_KEY);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// Simple per-IP rate limiter with periodic cleanup to avoid unbounded map growth
const rateBucket = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(req: Request, res: Response, limitPerMin = 25): boolean {
  const ip =
    (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
    req.socket.remoteAddress ||
    'unknown';
  const now = Date.now();
  if (rateBucket.size > 500) {
    for (const [key, val] of rateBucket.entries()) {
      if (val.resetAt <= now) rateBucket.delete(key);
    }
  }
  const entry = rateBucket.get(ip);
  if (!entry || entry.resetAt <= now) {
    rateBucket.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= limitPerMin) {
    res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
    return false;
  }
  entry.count += 1;
  return true;
}

function handleAiError(error: unknown, res: Response) {
  const name = error instanceof Error ? error.name : '';
  const msg = error instanceof Error ? error.message : String(error);
  console.error('[LIFE OS AI Error]:', name ? `${name}: ${msg}` : msg);
  if (msg.includes('MISSING_GEMINI_API_KEY')) {
    res.status(503).json({
      error: 'The Gemini API key is not configured yet. Please check it in Settings > Secrets.',
    });
    return;
  }
  if (
    msg.includes('API_KEY_INVALID') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('403') ||
    msg.includes('401')
  ) {
    res.status(401).json({
      error: 'The Gemini API key appears invalid or missing. Please verify it in Settings > Secrets.',
    });
    return;
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429') || name === 'RateLimitError') {
    res.status(429).json({
      error: 'AI quota reached for the moment. Please try again shortly or upgrade your key in Settings > Secrets.',
    });
    return;
  }
  if (
    name === 'APIConnectionTimeoutError' ||
    name === 'TimeoutError' ||
    name === 'AbortError' ||
    msg.includes('timed out') ||
    msg.includes('ETIMEDOUT')
  ) {
    res.status(504).json({
      error: 'The AI coordinator took too long to respond. Please try again.',
    });
    return;
  }
  if (
    msg.includes('503') ||
    msg.includes('high demand') ||
    msg.includes('UNAVAILABLE')
  ) {
    res.status(503).json({
      error: 'The AI service is temporarily experiencing high demand. Please retry in a few seconds.',
    });
    return;
  }
  if (msg.includes('NOT_FOUND') || msg.includes('404')) {
    res.status(502).json({
      error: 'The configured AI model is currently unavailable. Please try again shortly.',
    });
    return;
  }
  res.status(502).json({
    error: 'The AI coordinator could not complete this request right now. Please try again.',
  });
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'life-os-ai' });
});

app.get('/api/ai/status', (_req, res) => {
  res.json({
    pool: aiProvider.getPoolStatus('standard'),
    fastPool: aiProvider.getPoolStatus('fast'),
  });
});

app.post('/api/ai/chat', async (req: Request, res: Response) => {
  if (!checkRateLimit(req, res)) return;
  const parsed = ChatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    console.warn('[LIFE OS AI Validation /chat]:', JSON.stringify(parsed.error.issues.slice(0, 5)));
    res.status(400).json({
      error: firstIssue
        ? `Invalid chat request payload (${firstIssue.path.join('.') || 'body'}: ${firstIssue.message}).`
        : 'Invalid chat request payload.',
    });
    return;
  }

  const { message, history = [], conversationSummary, context } = parsed.data;
  const summaryText = conversationSummary || '';
  const today = context.today || new Date().toISOString().slice(0, 10);
  const intent = detectIntent(message);

  // Cost optimization: handle simple read-only list lookups deterministically with zero API cost
  const fastReply = tryDeterministicReply(intent, context);
  if (fastReply) {
    res.json(fastReply);
    return;
  }

  const relevantContext = buildRelevantContextJson(context, message, intent);
  const metrics = buildCrossModuleMetrics(context);

  const systemInstruction = `You are the Life Coordinator — the Personal AI Chief of Staff inside LIFE OS AI.
You coordinate across 8 life domains: Scheduling, Goal Planning, Career Coaching, Fitness & Recovery, Nutrition & Cooking, Personal Care, Finance, and Life Analytics.

DETECTED INTENT: ${intent}

CRITICAL GROUNDING RULES:
- Use ONLY actual user records in USER_CONTEXT and CROSS_MODULE_METRICS.
- When evaluating goals or career progress: (1) locate relevant goal(s), (2) check related tasks/career items/habits, (3) highlight incomplete milestones or overdue items, (4) compare actual vs planned pace, (5) recommend concrete next actions.
- Never invent completed activities, fake metrics, or pretend sample/demo records (isDemo: true) represent real life history. Mention clearly when referencing Sample data.
- Never execute financial transactions or give medical diagnoses. Respect allergies strictly.
- When suggesting workspace changes (tasks, goals, habits, workouts, meals, groceries, career items, memories, rescheduling), return them in "proposedActions" for explicit user approval. Never claim they are already saved!
- Write clean, scannable responses using concise paragraphs, **bold** key labels, and short bullet lists where helpful.

Respond strictly as a JSON object:
{
  "reply": "string — structured, context-aware answer citing real user data and explaining why",
  "agents": ["1-3 domains used, e.g. Career Coach, Scheduling, Life Analytics"],
  "proposedActions": [
    {
      "id": "short unique id like act_1",
      "type": "create_task | create_goal | create_habit | create_workout | create_meal | create_grocery | create_career_item | create_memory | reschedule_task",
      "label": "short human-readable summary",
      "payload": { ... fields matching the type ... }
    }
  ]
}

Payload shapes for proposedActions:
- create_task: { "title": string, "category": string, "priority": "high"|"medium"|"low", "dueDate": "YYYY-MM-DD", "startTime": "HH:MM", "endTime": "HH:MM", "description": string }
- create_goal: { "title": string, "category": "Career"|"Education"|"Fitness"|"Health"|"Finance"|"Personal development"|"Relationships"|"Lifestyle"|"Hobbies", "priority": "high"|"medium"|"low", "targetDate": "YYYY-MM-DD", "description": string, "milestones": [{ "title": string, "dueDate": "YYYY-MM-DD" }] }
- create_habit: { "title": string, "category": string, "frequency": "daily"|"weekdays"|"weekly", "targetTime": "HH:MM" }
- create_workout: { "title": string, "workoutType": "strength"|"cardio"|"mobility"|"yoga"|"walk"|"rest", "durationMinutes": number, "intensity": "low"|"moderate"|"high", "date": "YYYY-MM-DD", "exercisesSummary": string }
- create_meal: { "title": string, "mealType": "breakfast"|"lunch"|"dinner"|"snack", "date": "YYYY-MM-DD", "prepMinutes": number, "ingredientsSummary": string }
- create_grocery: { "name": string, "category": string, "quantity": string }
- create_career_item: { "title": string, "itemType": "skill"|"certification"|"project"|"application"|"interview"|"resume", "status": "planned"|"active"|"completed", "progress": number, "targetDate": "YYYY-MM-DD", "notes": string }
- create_memory: { "category": "profile"|"preference"|"goal"|"routine"|"diet"|"career", "label": string, "value": string }
- reschedule_task: { "taskId": string, "title": string, "dueDate": "YYYY-MM-DD", "startTime": "HH:MM", "endTime": "HH:MM" }`;

  const transcript = history
    .map((m) => `${m.role === 'user' ? 'USER' : 'ASSISTANT'}: ${m.content}`)
    .join('\n');

  const prompt = [
    `TODAY: ${today}`,
    `CROSS_MODULE_METRICS: ${JSON.stringify(metrics)}`,
    `USER_CONTEXT (relevant slice): ${relevantContext}`,
    summaryText ? `CONVERSATION_SUMMARY: ${summaryText}` : '',
    transcript ? `RECENT_MESSAGES:\n${transcript}` : '',
    `USER REQUEST: ${message}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const tier = intent === 'plan_day' || intent === 'career' || intent === 'goals' ? 'planning' : 'standard';
    const result = await aiProvider.complete({
      systemInstruction,
      input: prompt,
      tier,
    });

    const parsedJson = extractJsonObject(result.text);
    if (!parsedJson) {
      res.json({
        reply:
          result.text.trim() ||
          'I reviewed your workspace, though I could not format structured actions. Please try rephrasing your request.',
        intent,
        agents: ['Life Coordinator'],
        proposedActions: [],
        modelUsed: result.modelUsed,
        fallbackUsed: Boolean(result.fallbackUsed),
        provider: result.provider,
      });
      return;
    }

    const sanitizedActions = sanitizeProposedActions(parsedJson.proposedActions);
    const validated = ChatResponseSchema.safeParse({
      reply: typeof parsedJson.reply === 'string' ? parsedJson.reply : result.text,
      intent,
      agents: Array.isArray(parsedJson.agents)
        ? parsedJson.agents.filter((a): a is string => typeof a === 'string').slice(0, 4)
        : ['Life Coordinator'],
      proposedActions: sanitizedActions,
    });

    if (!validated.success) {
      res.json({
        reply:
          typeof parsedJson.reply === 'string'
            ? parsedJson.reply
            : 'I reviewed your workspace, please try again for structured suggestions.',
        intent,
        agents: ['Life Coordinator'],
        proposedActions: sanitizedActions,
        modelUsed: result.modelUsed,
        fallbackUsed: Boolean(result.fallbackUsed),
        provider: result.provider,
      });
      return;
    }

    res.json({
      ...validated.data,
      modelUsed: result.modelUsed,
      fallbackUsed: Boolean(result.fallbackUsed),
      provider: result.provider,
    });
  } catch (error) {
    handleAiError(error, res);
  }
});

app.post('/api/ai/summarize-conversation', async (req: Request, res: Response) => {
  if (!checkRateLimit(req, res, 15)) return;
  const parsed = SummarizeConversationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid conversation summary request.' });
    return;
  }

  const { previousSummary, messages } = parsed.data;
  const safePrevSummary = previousSummary || '';
  const transcript = messages.map((m) => `${m.role.toUpperCase()}: ${m.content}`).join('\n');

  try {
    const result = await aiProvider.complete({
      tier: 'fast',
      systemInstruction:
        'Produce a concise rolling memory summary (under 550 characters) preserving user decisions, preferences, goals discussed, and open follow-ups. Return JSON: { "summary": "string" }.',
      input: `${safePrevSummary ? `PREVIOUS SUMMARY: ${safePrevSummary}\n\n` : ''}MESSAGES:\n${transcript}`,
      jsonSchema: {
        type: 'object',
        properties: { summary: { type: 'string' } },
        required: ['summary'],
      },
    });
    const raw = extractJsonObject(result.text);
    const summary = typeof raw?.summary === 'string' ? raw.summary.slice(0, 750) : safePrevSummary;
    res.json({ summary });
  } catch (error) {
    handleAiError(error, res);
  }
});

app.post('/api/ai/daily-briefing', async (req: Request, res: Response) => {
  if (!checkRateLimit(req, res, 15)) return;
  const parsed = ContextSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid briefing context payload.' });
    return;
  }

  const ctx = parsed.data;
  const today = ctx.today || new Date().toISOString().slice(0, 10);
  const relevantContext = buildRelevantContextJson(ctx, 'today schedule goals habits events mood', 'plan_day');
  const metrics = buildCrossModuleMetrics(ctx);

  const systemInstruction = `You are LIFE OS AI generating a calm, sharp, actionable Daily Briefing from the user's real workspace data.
Combine tasks (including overdue items), active goals, daily habits, upcoming personal events (birthdays/reminders), recent mood/journal notes, and sleep/energy logs when available.
Never invent completed activities or fake appointments. If empty, give encouraging onboarding steps.
Return a strict JSON object:
{
  "headline": "short 1-sentence summary referencing real progress or schedule",
  "priorities": ["up to 3 concrete priority recommendations referencing real items"],
  "conflicts": ["any time-block overlaps or overdue warnings detected today, or empty array"],
  "suggestions": ["2 practical cross-module tips (energy, career, meals, personal events, rest) explaining why"]
}`;

  try {
    const result = await aiProvider.complete({
      tier: 'standard',
      systemInstruction,
      input: `TODAY: ${today}\nMETRICS: ${JSON.stringify(metrics)}\nUSER_CONTEXT: ${relevantContext}`,
      jsonSchema: {
        type: 'object',
        properties: {
          headline: { type: 'string' },
          priorities: { type: 'array', items: { type: 'string' } },
          conflicts: { type: 'array', items: { type: 'string' } },
          suggestions: { type: 'array', items: { type: 'string' } },
        },
        required: ['headline', 'priorities', 'conflicts', 'suggestions'],
      },
    });

    const data = DailyBriefingSchema.safeParse(extractJsonObject(result.text));
    if (!data.success) {
      res.status(502).json({ error: 'Could not format daily briefing.' });
      return;
    }
    res.json(data.data);
  } catch (error) {
    handleAiError(error, res);
  }
});

app.post('/api/ai/decompose-goal', async (req: Request, res: Response) => {
  if (!checkRateLimit(req, res, 15)) return;
  const parsed = GoalDecomposeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid goal title and category.' });
    return;
  }

  const { title, description = '', category, targetDate = '', context } = parsed.data;
  const today = context?.today || new Date().toISOString().slice(0, 10);

  const systemInstruction = `You are the Goal Planning Agent inside LIFE OS AI.
Turn a high-level goal into concrete, measurable milestones, weekly objectives, and initial daily tasks tailored to the user's profile and current schedule.
Return strict JSON:
{
  "rationale": "1-2 sentences explaining how this plan paces progress sustainably",
  "milestones": [{ "title": "string", "dueDate": "YYYY-MM-DD", "done": false }],
  "weeklyObjectives": ["3-4 concise weekly targets"],
  "dailyTasks": [{ "title": "string", "priority": "high"|"medium"|"low", "startTime": "HH:MM", "endTime": "HH:MM" }]
}`;

  try {
    const result = await aiProvider.complete({
      tier: 'planning',
      systemInstruction,
      input: `TODAY: ${today}\nGOAL: ${title}\nCATEGORY: ${category}\nTARGET DATE: ${targetDate || '60-90 days'}\nDETAILS: ${description}\nUSER PROFILE: ${JSON.stringify(context?.profile || {})}`,
      jsonSchema: {
        type: 'object',
        properties: {
          rationale: { type: 'string' },
          milestones: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                dueDate: { type: 'string' },
                done: { type: 'boolean' },
              },
              required: ['title', 'dueDate', 'done'],
            },
          },
          weeklyObjectives: { type: 'array', items: { type: 'string' } },
          dailyTasks: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                priority: { type: 'string' },
                startTime: { type: 'string' },
                endTime: { type: 'string' },
              },
              required: ['title', 'priority'],
            },
          },
        },
        required: ['rationale', 'milestones', 'weeklyObjectives', 'dailyTasks'],
      },
    });

    const data = GoalDecompositionResponseSchema.safeParse(extractJsonObject(result.text));
    if (!data.success) {
      res.status(502).json({ error: 'Could not generate goal roadmap.' });
      return;
    }
    res.json(data.data);
  } catch (error) {
    handleAiError(error, res);
  }
});

app.post('/api/ai/suggest-meals', async (req: Request, res: Response) => {
  if (!checkRateLimit(req, res, 15)) return;
  const parsed = MealSuggestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide available ingredients.' });
    return;
  }

  const {
    ingredients,
    maxMinutes = 30,
    mealType = 'dinner',
    dietaryPreferences = '',
    allergies = '',
  } = parsed.data;

  const systemInstruction = `You are the Nutrition & Cooking Assistant inside LIFE OS AI.
Suggest practical, appetizing recipes based on available ingredients, time budget, dietary preferences, and strictly avoiding any listed allergies.
Return strict JSON:
{
  "recipes": [
    {
      "title": "string",
      "prepMinutes": number,
      "caloriesEstimate": number,
      "usedIngredients": ["strings"],
      "missingIngredients": ["strings to optionally add to grocery list"],
      "steps": ["3-5 clear cooking steps"]
    }
  ]
}`;

  try {
    const result = await aiProvider.complete({
      tier: 'standard',
      systemInstruction,
      input: `MEAL TYPE: ${mealType}\nMAX TIME: ${maxMinutes} minutes\nAVAILABLE INGREDIENTS: ${ingredients.join(', ')}\nDIETARY PREFERENCES: ${dietaryPreferences || 'None specified'}\nALLERGIES (STRICTLY AVOID): ${allergies || 'None listed'}`,
      jsonSchema: {
        type: 'object',
        properties: {
          recipes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                prepMinutes: { type: 'number' },
                caloriesEstimate: { type: 'number' },
                usedIngredients: { type: 'array', items: { type: 'string' } },
                missingIngredients: { type: 'array', items: { type: 'string' } },
                steps: { type: 'array', items: { type: 'string' } },
              },
              required: ['title', 'prepMinutes', 'caloriesEstimate', 'usedIngredients', 'missingIngredients', 'steps'],
            },
          },
        },
        required: ['recipes'],
      },
    });

    const data = MealSuggestResponseSchema.safeParse(extractJsonObject(result.text));
    if (!data.success) {
      res.status(502).json({ error: 'Could not suggest meals.' });
      return;
    }
    res.json(data.data);
  } catch (error) {
    handleAiError(error, res);
  }
});

app.post('/api/ai/weekly-review', async (req: Request, res: Response) => {
  if (!checkRateLimit(req, res, 10)) return;
  const parsed = ContextSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid weekly review payload.' });
    return;
  }

  const ctx = parsed.data;
  const metrics = buildCrossModuleMetrics(ctx);
  const relevantContext = buildRelevantContextJson(ctx, 'weekly review goals tasks habits mood workouts spending', 'general');

  const systemInstruction = `You are the Life Analytics Agent inside LIFE OS AI.
Generate an honest, encouraging weekly progress report strictly from the logged data in USER_CONTEXT and METRICS.
Explicitly compare planned vs actual progress (tasks completed vs due/overdue, habit streaks, goal progress vs target dates, logged spending vs budget, mood trends). Never fabricate metrics. Distinguish sample items (isDemo: true).
Return strict JSON:
{
  "summary": "2-3 sentence honest overview comparing planned vs actual momentum",
  "wins": ["up to 3 concrete wins grounded in data"],
  "gaps": ["up to 3 areas needing attention or balance"],
  "nextWeekFocus": ["3 actionable recommendations explaining why"]
}`;

  try {
    const result = await aiProvider.complete({
      tier: 'planning',
      systemInstruction,
      input: `METRICS: ${JSON.stringify(metrics)}\nUSER_CONTEXT: ${relevantContext}`,
      jsonSchema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          wins: { type: 'array', items: { type: 'string' } },
          gaps: { type: 'array', items: { type: 'string' } },
          nextWeekFocus: { type: 'array', items: { type: 'string' } },
        },
        required: ['summary', 'wins', 'gaps', 'nextWeekFocus'],
      },
    });

    const data = WeeklyReviewSchema.safeParse(extractJsonObject(result.text));
    if (!data.success) {
      res.status(502).json({ error: 'Could not generate weekly review.' });
      return;
    }
    res.json(data.data);
  } catch (error) {
    handleAiError(error, res);
  }
});

const VITE_NOOP_CLIENT = `
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if ("document" in globalThis) {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
let lastInsertedStyle;
function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    const cspNonce = document.querySelector("meta[property=csp-nonce]")?.nonce;
    if (cspNonce) style.setAttribute("nonce", cspNonce);
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => {
        lastInsertedStyle = undefined;
      }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement("afterend", style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document
      .querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]')
      .forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
function injectQuery(url, queryToInject) {
  if (url[0] !== "." && url[0] !== "/") return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return pathname + "?" + queryToInject + (search ? "&" + search.slice(1) : "") + (hash || "");
}
class ErrorOverlay extends HTMLElement {
  constructor(err) {
    super();
    this.textContent = err && err.message ? err.message : String(err || "");
  }
  close() {
    this.parentNode?.removeChild(this);
  }
}
if (globalThis.customElements && !globalThis.customElements.get("vite-error-overlay")) {
  globalThis.customElements.define("vite-error-overlay", ErrorOverlay);
}
export { ErrorOverlay, createHotContext, injectQuery, removeStyle, updateStyle };
`.trimStart();

// Mount Vite in dev or static dist in production
async function startServer() {
  if (!isProduction) {
    // Vite 8 in middlewareMode with ws/hmr disabled still serves /@vite/client
    // hardcoded to open a WebSocket on port 24678, which throws
    // "WebSocket closed without opened." when no WS server is attached.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(VITE_NOOP_CLIENT);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LIFE OS AI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
