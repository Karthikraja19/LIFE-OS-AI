export type NavTab = 'home' | 'planner' | 'goals' | 'assistant' | 'mylife' | 'profile';
export type LifeModule = 'career' | 'fitness' | 'nutrition' | 'care' | 'finance' | 'personal';

export type GoalCategory =
  | 'Career'
  | 'Education'
  | 'Fitness'
  | 'Health'
  | 'Finance'
  | 'Personal development'
  | 'Relationships'
  | 'Lifestyle'
  | 'Hobbies';

export type Priority = 'high' | 'medium' | 'low';

export interface UserProfile {
  ownerId: string;
  displayName: string;
  email?: string;
  targetRole?: string;
  currentSkills?: string;
  dietaryPreferences?: string;
  allergies?: string;
  wakeTime?: string;
  sleepTime?: string;
  quietHoursStart?: string;
  quietHoursEnd?: string;
  theme: 'dark' | 'light';
  memoryEnabled: boolean;
  notificationsEnabled: boolean;
  notificationFrequency?: 'low' | 'balanced' | 'proactive';
  monthlyBudget?: number;
  demoSeeded?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GoalMilestone {
  title: string;
  dueDate: string;
  done: boolean;
}

export interface GoalItem {
  id: string;
  ownerId: string;
  title: string;
  description?: string;
  category: GoalCategory;
  startDate?: string;
  targetDate?: string;
  priority: Priority;
  status: 'active' | 'paused' | 'completed';
  progress: number;
  reviewFrequency?: 'daily' | 'weekly' | 'monthly';
  milestones: GoalMilestone[];
  isDemo?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TaskSubtask {
  title: string;
  done: boolean;
}

export interface TaskItem {
  id: string;
  ownerId: string;
  title: string;
  description?: string;
  category: string;
  priority: Priority;
  status: 'pending' | 'in_progress' | 'completed';
  dueDate: string;
  startTime?: string;
  endTime?: string;
  isRecurring?: boolean;
  recurrenceRule?: string;
  isConfirmedAppointment?: boolean;
  goalId?: string;
  subtasks?: TaskSubtask[];
  isDemo?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HabitItem {
  id: string;
  ownerId: string;
  title: string;
  category: string;
  frequency: 'daily' | 'weekdays' | 'weekly';
  targetTime?: string;
  streak: number;
  bestStreak?: number;
  completedDates: string[];
  isDemo?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CareerItem {
  id: string;
  ownerId: string;
  title: string;
  itemType: 'skill' | 'certification' | 'project' | 'application' | 'interview' | 'resume';
  status: 'planned' | 'active' | 'completed' | 'applied' | 'interviewing' | 'offer';
  progress: number;
  targetDate?: string;
  notes?: string;
  isDemo?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkoutItem {
  id: string;
  ownerId: string;
  title: string;
  workoutType: 'strength' | 'cardio' | 'mobility' | 'yoga' | 'walk' | 'rest';
  durationMinutes: number;
  intensity: 'low' | 'moderate' | 'high';
  date: string;
  exercisesSummary?: string;
  notes?: string;
  isDemo?: boolean;
  createdAt?: unknown;
}

export interface BodyLogItem {
  id: string;
  ownerId: string;
  date: string;
  weightKg?: number;
  sleepHours: number;
  energyLevel: number;
  notes?: string;
  createdAt?: unknown;
}

export interface MealItem {
  id: string;
  ownerId: string;
  title: string;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  date: string;
  ingredientsSummary?: string;
  prepMinutes: number;
  caloriesEstimate?: number;
  isFavorite?: boolean;
  isDemo?: boolean;
  createdAt?: unknown;
}

export interface PantryItem {
  id: string;
  ownerId: string;
  name: string;
  category: string;
  quantity?: string;
  inStock: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GroceryItem {
  id: string;
  ownerId: string;
  name: string;
  category: string;
  quantity?: string;
  checked: boolean;
  createdAt?: unknown;
}

export interface CareRoutineItem {
  id: string;
  ownerId: string;
  title: string;
  period: 'morning' | 'evening' | 'weekly';
  category: 'skincare' | 'haircare' | 'grooming' | 'hygiene' | 'self-care';
  stepsSummary?: string;
  completedDates: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExpenseItem {
  id: string;
  ownerId: string;
  title: string;
  amount: number;
  category: string;
  entryType: 'expense' | 'subscription' | 'bill' | 'savings';
  date: string;
  notes?: string;
  isDemo?: boolean;
  createdAt?: unknown;
}

export interface JournalEntryItem {
  id: string;
  ownerId: string;
  title: string;
  content: string;
  entryType: 'journal' | 'gratitude' | 'reflection' | 'travel' | 'hobby';
  mood?: 'calm' | 'energized' | 'focused' | 'tired' | 'grateful' | 'stressed';
  date: string;
  createdAt?: unknown;
}

export interface PersonalEventItem {
  id: string;
  ownerId: string;
  title: string;
  person?: string;
  eventType: 'birthday' | 'anniversary' | 'gathering' | 'travel' | 'reminder';
  date: string;
  notes?: string;
  createdAt?: unknown;
}

export interface AiMemoryItem {
  id: string;
  ownerId: string;
  category: 'profile' | 'preference' | 'goal' | 'routine' | 'diet' | 'career';
  label: string;
  value: string;
  source?: 'manual' | 'assistant' | 'goal' | 'conversation';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProposedAction {
  id: string;
  type:
    | 'create_task'
    | 'create_goal'
    | 'create_habit'
    | 'create_workout'
    | 'create_meal'
    | 'create_grocery'
    | 'create_career_item'
    | 'create_memory'
    | 'reschedule_task';
  label: string;
  payload: Record<string, unknown>;
}

export interface AiConversationItem {
  id: string;
  ownerId: string;
  title: string;
  summary?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AiMessageItem {
  id: string;
  ownerId: string;
  role: 'user' | 'assistant';
  content: string;
  agents?: string[];
  proposedActions?: ProposedAction[];
  actionsStatus: 'none' | 'pending' | 'approved' | 'dismissed';
  createdAt?: unknown;
}

export interface DailyBriefing {
  headline: string;
  priorities: string[];
  conflicts: string[];
  suggestions: string[];
}

export interface WeeklyReview {
  summary: string;
  wins: string[];
  gaps: string[];
  nextWeekFocus: string[];
}

export interface RecipeSuggestion {
  title: string;
  prepMinutes: number;
  caloriesEstimate: number;
  usedIngredients: string[];
  missingIngredients: string[];
  steps: string[];
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function offsetDateISO(days: number, baseIso?: string): string {
  const d = baseIso ? new Date(`${baseIso}T12:00:00`) : new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function nextRecurrenceISO(baseIso: string, rule?: string): string {
  const normalized = (rule || 'Daily').toLowerCase();
  if (normalized.includes('week') && !normalized.includes('weekday')) {
    return offsetDateISO(7, baseIso);
  }
  if (normalized.includes('weekday')) {
    const d = new Date(`${baseIso}T12:00:00`);
    do {
      d.setDate(d.getDate() + 1);
    } while (d.getDay() === 0 || d.getDay() === 6);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  return offsetDateISO(1, baseIso);
}

export function sanitizeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export const LIFE_ASSETS = {
  appIcon: '/src/assets/images/lifeos_app_icon_1798546974464.jpg',
  heroBanner: '/src/assets/images/hero_command_banner_1798546974807.jpg',
  careerDesk: '/src/assets/images/career_studio_visual_1798546975969.jpg',
  kitchenBowl: '/src/assets/images/wellness_kitchen_visual_1798546976276.jpg',
  fitnessSpace: '/src/assets/images/wellness_fitness_visual_1798546976387.jpg',
} as const;
