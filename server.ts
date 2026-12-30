import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const MODEL_NAME = 'gemini-helium';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// Simple per-IP rate limiter for AI endpoints
const rateBucket = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(req: Request, res: Response, limitPerMin = 25): boolean {
  const ip = (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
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
  const msg = error instanceof Error ? error.message : String(error);
  console.error('[LIFE OS AI Error]:', msg);
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403') || msg.includes('401')) {
    res.status(401).json({
      error: 'The Gemini API key appears invalid or missing. Please verify it in Settings > Secrets.',
    });
    return;
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    res.status(429).json({
      error: 'AI quota reached for the moment. Please try again shortly or upgrade your key in Settings > Secrets.',
    });
    return;
  }
  res.status(502).json({
    error: 'The AI coordinator could not complete this request right now. Please try again.',
  });
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

const ContextSchema = z.object({
  today: z.string().max(20).optional(),
  profile: z.record(z.string(), z.unknown()).optional(),
  goals: z.array(z.record(z.string(), z.unknown())).max(40).optional(),
  tasks: z.array(z.record(z.string(), z.unknown())).max(80).optional(),
  habits: z.array(z.record(z.string(), z.unknown())).max(40).optional(),
  careerItems: z.array(z.record(z.string(), z.unknown())).max(40).optional(),
  workouts: z.array(z.record(z.string(), z.unknown())).max(30).optional(),
  bodyLogs: z.array(z.record(z.string(), z.unknown())).max(20).optional(),
  meals: z.array(z.record(z.string(), z.unknown())).max(30).optional(),
  pantryItems: z.array(z.record(z.string(), z.unknown())).max(60).optional(),
  groceryItems: z.array(z.record(z.string(), z.unknown())).max(60).optional(),
  expenses: z.array(z.record(z.string(), z.unknown())).max(50).optional(),
  careRoutines: z.array(z.record(z.string(), z.unknown())).max(20).optional(),
  memories: z.array(z.record(z.string(), z.unknown())).max(40).optional(),
});

const ChatRequestSchema = z.object({
  message: z.string().min(1).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(3000),
      }),
    )
    .max(12)
    .optional(),
  context: ContextSchema,
});

const GoalDecomposeSchema = z.object({
  title: z.string().min(2).max(140),
  description: z.string().max(800).optional(),
  category: z.string().max(40),
  targetDate: z.string().max(20).optional(),
  context: ContextSchema.optional(),
});

const MealSuggestSchema = z.object({
  ingredients: z.array(z.string().max(60)).max(30),
  maxMinutes: z.number().min(5).max(180).optional(),
  mealType: z.enum(['breakfast', 'lunch', 'dinner', 'snack']).optional(),
  dietaryPreferences: z.string().max(300).optional(),
  allergies: z.string().max(200).optional(),
});

function summarizeContext(ctx: z.infer<typeof ContextSchema>): string {
  const safe = {
    today: ctx.today || new Date().toISOString().slice(0, 10),
    profile: ctx.profile || {},
    goals: (ctx.goals || []).slice(0, 15),
    tasks: (ctx.tasks || []).slice(0, 25),
    habits: (ctx.habits || []).slice(0, 15),
    careerItems: (ctx.careerItems || []).slice(0, 15),
    workouts: (ctx.workouts || []).slice(0, 10),
    bodyLogs: (ctx.bodyLogs || []).slice(0, 7),
    meals: (ctx.meals || []).slice(0, 10),
    pantryItems: (ctx.pantryItems || []).slice(0, 30),
    expenses: (ctx.expenses || []).slice(0, 15),
    careRoutines: (ctx.careRoutines || []).slice(0, 10),
    memories: (ctx.memories || []).slice(0, 20),
  };
  return JSON.stringify(safe);
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'life-os-ai' });
});

app.post('/api/ai/chat', async (req: Request, res: Response) => {
  if (!checkRateLimit(req, res)) return;
  const parsed = ChatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid chat request payload.' });
    return;
  }

  const { message, history = [], context } = parsed.data;
  const today = context.today || new Date().toISOString().slice(0, 10);

  const systemInstruction = `You are the Life Coordinator — the central Personal AI Chief of Staff inside LIFE OS AI.
You coordinate across 8 specialized domains:
1. Scheduling Agent (daily plans, conflict detection, protecting rest, never altering confirmed appointments without approval)
2. Goal Planning Agent (breaking goals into milestones, weekly objectives, daily actions)
3. Career Coach Agent (skills, projects, certifications, interview prep, AI/ML/Data/Software paths)
4. Fitness Agent (general wellness, workouts, rest days — never medical diagnosis or unsafe exercises)
5. Nutrition Agent (meals from pantry, cooking steps, grocery items, respecting allergies and diet)
6. Personal Care Agent (morning/evening routines, sustainable self-care)
7. Finance Agent (expense categorization, budget observations — never execute financial transactions)
8. Life Analytics Agent (honest progress summaries based strictly on logged user data)

CRITICAL GROUNDING RULES:
- Use ONLY the actual user data provided in USER_CONTEXT.
- Never invent completed activities, fake metrics, or pretend sample/demo records (isDemo: true) represent real life history. If records are marked isDemo: true, note clearly when referencing them.
- Explain clearly WHY you recommend each plan or adjustment.
- If the user asks to create goals, schedule tasks, add workouts, cook meals, add groceries, save career items, log memories, or add habits, put them inside "proposedActions" so the user can review and click "Approve & Save". NEVER claim they are already saved!
- Keep "reply" concise, warm, calm, structured with clean plain prose or short bullet points (avoid excessive markdown walls).

Respond strictly as a JSON object with this schema:
{
  "reply": "string — clear, thoughtful guidance referencing real user records and explaining why",
  "agents": ["array of 1-3 relevant domains used, e.g. Scheduling, Career Coach, Fitness"],
  "proposedActions": [
    {
      "id": "short unique id like act_1",
      "type": "create_task | create_goal | create_habit | create_workout | create_meal | create_grocery | create_career_item | create_memory | reschedule_task",
      "label": "short human-readable summary of the action",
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

  const prompt = `TODAY: ${today}\nUSER_CONTEXT: ${summarizeContext(context)}\n\n${transcript ? `RECENT CONVERSATION:\n${transcript}\n\n` : ''}USER REQUEST: ${message}`;

  try {
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      system_instruction: systemInstruction,
      input: prompt,
      generation_config: { thinking_level: 'low' },
      response_format: { type: 'text', mime_type: 'application/json' },
      store: false,
    });

    const parsedJson = extractJsonObject(interaction.output_text || '');
    if (!parsedJson || typeof parsedJson.reply !== 'string') {
      res.json({
        reply: interaction.output_text || 'I analyzed your workspace, though I had trouble formatting structured actions. Please try asking again.',
        agents: ['Life Coordinator'],
        proposedActions: [],
      });
      return;
    }

    const agents = Array.isArray(parsedJson.agents)
      ? parsedJson.agents.filter((a): a is string => typeof a === 'string').slice(0, 4)
      : ['Life Coordinator'];
    const proposedActions = Array.isArray(parsedJson.proposedActions)
      ? parsedJson.proposedActions.slice(0, 10)
      : [];

    res.json({
      reply: parsedJson.reply,
      agents,
      proposedActions,
    });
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

  const systemInstruction = `You are LIFE OS AI generating a calm, sharp, actionable Daily Briefing from the user's real workspace data.
Never invent completed activities or fake appointments. If there are no tasks or goals yet, give encouraging onboarding suggestions to add their first priority.
Return a strict JSON object:
{
  "headline": "short 1-sentence morning/afternoon/evening summary",
  "priorities": ["up to 3 concrete priority recommendations referencing real items when available"],
  "conflicts": ["any time-block overlaps detected today, or empty array"],
  "suggestions": ["2 practical cross-module tips (energy, career, meals, rest) explaining why"]
}`;

  try {
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      system_instruction: systemInstruction,
      input: `TODAY: ${today}\nUSER_CONTEXT: ${summarizeContext(ctx)}`,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            headline: { type: 'string' },
            priorities: { type: 'array', items: { type: 'string' } },
            conflicts: { type: 'array', items: { type: 'string' } },
            suggestions: { type: 'array', items: { type: 'string' } },
          },
          required: ['headline', 'priorities', 'conflicts', 'suggestions'],
        },
      },
      store: false,
    });

    const data = extractJsonObject(interaction.output_text || '');
    if (!data) {
      res.status(502).json({ error: 'Could not format daily briefing.' });
      return;
    }
    res.json(data);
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
Turn a high-level goal into concrete, measurable milestones, weekly objectives, and initial daily tasks the user can review and edit before saving.
Return strict JSON:
{
  "rationale": "1-2 sentences explaining how this plan paces progress sustainably",
  "milestones": [{ "title": "string", "dueDate": "YYYY-MM-DD", "done": false }],
  "weeklyObjectives": ["3-4 concise weekly targets"],
  "dailyTasks": [{ "title": "string", "priority": "high"|"medium"|"low", "startTime": "HH:MM", "endTime": "HH:MM" }]
}`;

  try {
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      system_instruction: systemInstruction,
      input: `TODAY: ${today}\nGOAL: ${title}\nCATEGORY: ${category}\nTARGET DATE: ${targetDate || '60-90 days'}\nDETAILS: ${description}\nUSER PROFILE: ${JSON.stringify(context?.profile || {})}`,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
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
      },
      store: false,
    });

    const data = extractJsonObject(interaction.output_text || '');
    if (!data) {
      res.status(502).json({ error: 'Could not generate goal roadmap.' });
      return;
    }
    res.json(data);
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

  const { ingredients, maxMinutes = 30, mealType = 'dinner', dietaryPreferences = '', allergies = '' } = parsed.data;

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
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      system_instruction: systemInstruction,
      input: `MEAL TYPE: ${mealType}\nMAX TIME: ${maxMinutes} minutes\nAVAILABLE INGREDIENTS: ${ingredients.join(', ')}\nDIETARY PREFERENCES: ${dietaryPreferences || 'None specified'}\nALLERGIES (STRICTLY AVOID): ${allergies || 'None listed'}`,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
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
      },
      store: false,
    });

    const data = extractJsonObject(interaction.output_text || '');
    if (!data) {
      res.status(502).json({ error: 'Could not suggest meals.' });
      return;
    }
    res.json(data);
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
  const systemInstruction = `You are the Life Analytics Agent inside LIFE OS AI.
Generate an honest, encouraging weekly progress report strictly from the logged data in USER_CONTEXT. Never fabricate metrics or completed items. Distinguish demo items (isDemo: true) if present.
Return strict JSON:
{
  "summary": "2-3 sentence honest overview of momentum",
  "wins": ["up to 3 concrete wins grounded in data"],
  "gaps": ["up to 3 areas needing attention or balance"],
  "nextWeekFocus": ["3 actionable recommendations explaining why"]
}`;

  try {
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      system_instruction: systemInstruction,
      input: `USER_CONTEXT: ${summarizeContext(ctx)}`,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            wins: { type: 'array', items: { type: 'string' } },
            gaps: { type: 'array', items: { type: 'string' } },
            nextWeekFocus: { type: 'array', items: { type: 'string' } },
          },
          required: ['summary', 'wins', 'gaps', 'nextWeekFocus'],
        },
      },
      store: false,
    });

    const data = extractJsonObject(interaction.output_text || '');
    if (!data) {
      res.status(502).json({ error: 'Could not generate weekly review.' });
      return;
    }
    res.json(data);
  } catch (error) {
    handleAiError(error, res);
  }
});

// Mount Vite in dev or static dist in production
async function startServer() {
  if (!isProduction) {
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
