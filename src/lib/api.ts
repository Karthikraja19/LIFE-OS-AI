import type {
  DailyBriefing,
  GoalMilestone,
  ProposedAction,
  RecipeSuggestion,
  WeeklyReview,
} from '../types/lifeos';

export interface AiChatResponse {
  reply: string;
  agents: string[];
  proposedActions: ProposedAction[];
  intent?: string;
  modelUsed?: string;
  provider?: string;
}

export interface GoalDecomposition {
  rationale: string;
  milestones: GoalMilestone[];
  weeklyObjectives: string[];
  dailyTasks: Array<{
    title: string;
    priority: 'high' | 'medium' | 'low';
    startTime?: string;
    endTime?: string;
  }>;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    if (!data.error && (res.status === 502 || res.status === 503 || res.status === 504)) {
      throw new Error('The AI service timed out or is temporarily unavailable. Please try again.');
    }
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data;
}

export function sendAiChat(payload: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  conversationSummary?: string;
  context: Record<string, unknown>;
}): Promise<AiChatResponse> {
  return postJson<AiChatResponse>('/api/ai/chat', payload);
}

export function summarizeConversation(payload: {
  previousSummary?: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<{ summary: string }> {
  return postJson<{ summary: string }>('/api/ai/summarize-conversation', payload);
}

export function fetchDailyBriefing(context: Record<string, unknown>): Promise<DailyBriefing> {
  return postJson<DailyBriefing>('/api/ai/daily-briefing', context);
}

export function decomposeGoalWithAi(payload: {
  title: string;
  description?: string;
  category: string;
  targetDate?: string;
  context?: Record<string, unknown>;
}): Promise<GoalDecomposition> {
  return postJson<GoalDecomposition>('/api/ai/decompose-goal', payload);
}

export function suggestMealsWithAi(payload: {
  ingredients: string[];
  maxMinutes?: number;
  mealType?: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  dietaryPreferences?: string;
  allergies?: string;
}): Promise<{ recipes: RecipeSuggestion[] }> {
  return postJson<{ recipes: RecipeSuggestion[] }>('/api/ai/suggest-meals', payload);
}

export function fetchWeeklyReview(context: Record<string, unknown>): Promise<WeeklyReview> {
  return postJson<WeeklyReview>('/api/ai/weekly-review', context);
}
