import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import { seedSampleWorkspace } from '../lib/demoSeed';
import {
  nextRecurrenceISO,
  sanitizeId,
  todayISO,
  type AiConversationItem,
  type AiMemoryItem,
  type AiMessageItem,
  type BodyLogItem,
  type CareRoutineItem,
  type CareerItem,
  type ExpenseItem,
  type GroceryItem,
  type GoalItem,
  type HabitItem,
  type JournalEntryItem,
  type MealItem,
  type PantryItem,
  type PersonalEventItem,
  type ProposedAction,
  type TaskItem,
  type UserProfile,
  type WorkoutItem,
} from '../types/lifeos';

function computeStreak(dates: string[]): number {
  if (dates.length === 0) return 0;
  const set = new Set(dates);
  const cursor = new Date();
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  if (!set.has(fmt(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  let streak = 0;
  while (set.has(fmt(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

interface LifeOSContextValue {
  user: User | null;
  authReady: boolean;
  authError: string | null;
  dataLoading: boolean;
  profile: UserProfile | null;
  theme: 'dark' | 'light';
  toggleTheme: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  loadSampleData: () => Promise<void>;
  exportAllData: () => void;
  clearDemoData: () => Promise<void>;

  goals: GoalItem[];
  tasks: TaskItem[];
  habits: HabitItem[];
  careerItems: CareerItem[];
  workouts: WorkoutItem[];
  bodyLogs: BodyLogItem[];
  meals: MealItem[];
  pantryItems: PantryItem[];
  groceryItems: GroceryItem[];
  careRoutines: CareRoutineItem[];
  expenses: ExpenseItem[];
  journalEntries: JournalEntryItem[];
  personalEvents: PersonalEventItem[];
  memories: AiMemoryItem[];
  conversations: AiConversationItem[];

  addGoal: (goal: Omit<GoalItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateGoal: (id: string, patch: Partial<GoalItem>) => Promise<void>;
  deleteGoal: (id: string) => Promise<void>;

  addTask: (task: Omit<TaskItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateTask: (id: string, patch: Partial<TaskItem>) => Promise<void>;
  toggleTaskCompletion: (task: TaskItem) => Promise<{ spawnedDate?: string }>;
  deleteTask: (id: string) => Promise<void>;

  addHabit: (habit: Omit<HabitItem, 'id' | 'ownerId' | 'streak' | 'bestStreak' | 'completedDates' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  toggleHabitDate: (habit: HabitItem, date?: string) => Promise<void>;
  deleteHabit: (id: string) => Promise<void>;

  addCareerItem: (item: Omit<CareerItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateCareerItem: (id: string, patch: Partial<CareerItem>) => Promise<void>;
  deleteCareerItem: (id: string) => Promise<void>;

  addWorkout: (w: Omit<WorkoutItem, 'id' | 'ownerId' | 'createdAt'>) => Promise<string>;
  deleteWorkout: (id: string) => Promise<void>;

  addBodyLog: (b: Omit<BodyLogItem, 'id' | 'ownerId' | 'createdAt'>) => Promise<string>;
  deleteBodyLog: (id: string) => Promise<void>;

  addMeal: (m: Omit<MealItem, 'id' | 'ownerId' | 'createdAt'>) => Promise<string>;
  toggleMealFavorite: (m: MealItem) => Promise<void>;
  deleteMeal: (id: string) => Promise<void>;

  addPantryItem: (p: Omit<PantryItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  togglePantryStock: (p: PantryItem) => Promise<void>;
  deletePantryItem: (id: string) => Promise<void>;

  addGroceryItem: (g: Omit<GroceryItem, 'id' | 'ownerId' | 'createdAt'>) => Promise<string>;
  toggleGroceryChecked: (g: GroceryItem) => Promise<void>;
  deleteGroceryItem: (id: string) => Promise<void>;

  addCareRoutine: (r: Omit<CareRoutineItem, 'id' | 'ownerId' | 'completedDates' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  toggleCareRoutineDate: (r: CareRoutineItem, date?: string) => Promise<void>;
  deleteCareRoutine: (id: string) => Promise<void>;

  addExpense: (e: Omit<ExpenseItem, 'id' | 'ownerId' | 'createdAt'>) => Promise<string>;
  deleteExpense: (id: string) => Promise<void>;

  addJournalEntry: (j: Omit<JournalEntryItem, 'id' | 'ownerId' | 'createdAt'>) => Promise<string>;
  deleteJournalEntry: (id: string) => Promise<void>;

  addPersonalEvent: (ev: Omit<PersonalEventItem, 'id' | 'ownerId' | 'createdAt'>) => Promise<string>;
  deletePersonalEvent: (id: string) => Promise<void>;

  addMemory: (m: Omit<AiMemoryItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateMemory: (id: string, patch: Partial<AiMemoryItem>) => Promise<void>;
  deleteMemory: (id: string) => Promise<void>;

  createConversation: (title: string) => Promise<string>;
  updateConversation: (id: string, patch: { title?: string; summary?: string }) => Promise<void>;
  deleteConversation: (id: string) => Promise<void>;
  addMessage: (
    convId: string,
    msg: Omit<AiMessageItem, 'id' | 'ownerId' | 'createdAt'>,
  ) => Promise<string>;
  updateMessageActionStatus: (
    convId: string,
    msgId: string,
    status: 'approved' | 'dismissed',
  ) => Promise<void>;
  applyProposedActions: (actions: ProposedAction[]) => Promise<number>;

  buildAiContext: () => Record<string, unknown>;
}

const LifeOSContext = createContext<LifeOSContextValue | null>(null);

export const useLifeOS = (): LifeOSContextValue => {
  const ctx = useContext(LifeOSContext);
  if (!ctx) throw new Error('useLifeOS must be used inside LifeOSProvider');
  return ctx;
};

function applyThemeClass(theme: 'dark' | 'light') {
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

export const LifeOSProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [dataLoading, setDataLoading] = useState(true);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('lifeos_theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [goals, setGoals] = useState<GoalItem[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [habits, setHabits] = useState<HabitItem[]>([]);
  const [careerItems, setCareerItems] = useState<CareerItem[]>([]);
  const [workouts, setWorkouts] = useState<WorkoutItem[]>([]);
  const [bodyLogs, setBodyLogs] = useState<BodyLogItem[]>([]);
  const [meals, setMeals] = useState<MealItem[]>([]);
  const [pantryItems, setPantryItems] = useState<PantryItem[]>([]);
  const [groceryItems, setGroceryItems] = useState<GroceryItem[]>([]);
  const [careRoutines, setCareRoutines] = useState<CareRoutineItem[]>([]);
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [journalEntries, setJournalEntries] = useState<JournalEntryItem[]>([]);
  const [personalEvents, setPersonalEvents] = useState<PersonalEventItem[]>([]);
  const [memories, setMemories] = useState<AiMemoryItem[]>([]);
  const [conversations, setConversations] = useState<AiConversationItem[]>([]);

  useEffect(() => {
    applyThemeClass(theme);
    localStorage.setItem('lifeos_theme', theme);
  }, [theme]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfile(null);
        setGoals([]);
        setTasks([]);
        setHabits([]);
        setCareerItems([]);
        setWorkouts([]);
        setBodyLogs([]);
        setMeals([]);
        setPantryItems([]);
        setGroceryItems([]);
        setCareRoutines([]);
        setExpenses([]);
        setJournalEntries([]);
        setPersonalEvents([]);
        setMemories([]);
        setConversations([]);
        setDataLoading(false);
      }
    });
    return unsub;
  }, []);

  const uid = user?.uid ?? null;

  // Ensure user profile exists on sign-in
  useEffect(() => {
    if (!authReady || !uid || !user) return;
    let active = true;
    const ensureProfile = async () => {
      const ref = doc(db, 'users', uid);
      try {
        const snap = await getDoc(ref);
        if (!active) return;
        if (!snap.exists()) {
          const initial: UserProfile = {
            ownerId: uid,
            displayName: (user.displayName || 'Friend').slice(0, 100),
            email: (user.email || '').slice(0, 160),
            targetRole: '',
            currentSkills: '',
            dietaryPreferences: '',
            allergies: '',
            wakeTime: '07:00',
            sleepTime: '23:00',
            quietHoursStart: '22:30',
            quietHoursEnd: '07:00',
            theme,
            memoryEnabled: true,
            notificationsEnabled: true,
            notificationFrequency: 'balanced',
            monthlyBudget: 2500,
            demoSeeded: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(ref, initial);
          if (active) setProfile(initial);
        } else {
          const data = snap.data() as UserProfile;
          if (active) {
            setProfile(data);
            if (data.theme === 'light' || data.theme === 'dark') {
              setTheme(data.theme);
            }
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      } finally {
        if (active) setDataLoading(false);
      }
    };
    void ensureProfile();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, uid]);

  // Attach bounded real-time subscriptions strictly scoped to authenticated owner
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsubs: Array<() => void> = [];

    const subscribeCol = <T,>(
      name: string,
      maxDocs: number,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
    ) => {
      const path = `users/${uid}/${name}`;
      const q = query(collection(db, path), where('ownerId', '==', uid), limit(maxDocs));
      const u = onSnapshot(
        q,
        (snap) => {
          const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })) as T[];
          setter(rows);
        },
        (err) => {
          console.error(`Snapshot error (${path}):`, err);
        },
      );
      unsubs.push(u);
    };

    subscribeCol<GoalItem>('goals', 40, setGoals);
    subscribeCol<TaskItem>('tasks', 100, setTasks);
    subscribeCol<HabitItem>('habits', 40, setHabits);
    subscribeCol<CareerItem>('careerItems', 50, setCareerItems);
    subscribeCol<WorkoutItem>('workouts', 40, setWorkouts);
    subscribeCol<BodyLogItem>('bodyLogs', 30, setBodyLogs);
    subscribeCol<MealItem>('meals', 40, setMeals);
    subscribeCol<PantryItem>('pantryItems', 60, setPantryItems);
    subscribeCol<GroceryItem>('groceryItems', 60, setGroceryItems);
    subscribeCol<CareRoutineItem>('careRoutines', 25, setCareRoutines);
    subscribeCol<ExpenseItem>('expenses', 60, setExpenses);
    subscribeCol<JournalEntryItem>('journalEntries', 40, setJournalEntries);
    subscribeCol<PersonalEventItem>('personalEvents', 40, setPersonalEvents);
    subscribeCol<AiMemoryItem>('memories', 50, setMemories);
    subscribeCol<AiConversationItem>('conversations', 20, setConversations);

    return () => {
      for (const fn of unsubs) fn();
    };
  }, [authReady, uid]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      setAuthError(msg);
      throw err;
    }
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
  }, []);

  const requireUid = useCallback((): string => {
    if (!uid) throw new Error('Please sign in first.');
    return uid;
  }, [uid]);

  const updateProfile = useCallback(
    async (patch: Partial<UserProfile>) => {
      const owner = requireUid();
      const ref = doc(db, 'users', owner);
      try {
        await updateDoc(ref, { ...patch, updatedAt: serverTimestamp() });
        setProfile((prev) => (prev ? { ...prev, ...patch } : prev));
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${owner}`);
      }
    },
    [requireUid],
  );

  const toggleTheme = useCallback(async () => {
    const next: 'dark' | 'light' = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (uid) {
      try {
        await updateDoc(doc(db, 'users', uid), { theme: next, updatedAt: serverTimestamp() });
        setProfile((prev) => (prev ? { ...prev, theme: next } : prev));
      } catch {
        // Keep local preference even if offline
      }
    }
  }, [theme, uid]);

  const loadSampleData = useCallback(async () => {
    const owner = requireUid();
    await seedSampleWorkspace(owner);
  }, [requireUid]);

  const clearDemoData = useCallback(async () => {
    const owner = requireUid();
    const collections = ['goals', 'tasks', 'habits', 'careerItems', 'expenses'];
    const batch = writeBatch(db);
    for (const colName of collections) {
      const snap = await getDocs(
        query(collection(db, 'users', owner, colName), where('ownerId', '==', owner), limit(60)),
      );
      for (const d of snap.docs) {
        if ((d.data() as { isDemo?: boolean }).isDemo) {
          batch.delete(d.ref);
        }
      }
    }
    await batch.commit();
  }, [requireUid]);

  // CRUD helpers
  const addGoal = useCallback(
    async (goal: Omit<GoalItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
      const owner = requireUid();
      const id = sanitizeId('goal');
      const ref = doc(db, 'users', owner, 'goals', id);
      try {
        await setDoc(ref, {
          ownerId: owner,
          title: goal.title.slice(0, 140),
          description: (goal.description || '').slice(0, 1000),
          category: goal.category,
          startDate: goal.startDate || todayISO(),
          targetDate: goal.targetDate || '',
          priority: goal.priority,
          status: goal.status || 'active',
          progress: Math.max(0, Math.min(100, Math.round(goal.progress || 0))),
          reviewFrequency: goal.reviewFrequency || 'weekly',
          milestones: (goal.milestones || []).slice(0, 16),
          isDemo: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${owner}/goals/${id}`);
      }
    },
    [requireUid],
  );

  const updateGoal = useCallback(
    async (id: string, patch: Partial<GoalItem>) => {
      const owner = requireUid();
      const clean = { ...patch } as Record<string, unknown>;
      delete clean.id;
      delete clean.ownerId;
      delete clean.createdAt;
      delete clean.isDemo;
      try {
        await updateDoc(doc(db, 'users', owner, 'goals', id), {
          ...clean,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${owner}/goals/${id}`);
      }
    },
    [requireUid],
  );

  const deleteGoal = useCallback(
    async (id: string) => {
      const owner = requireUid();
      try {
        await deleteDoc(doc(db, 'users', owner, 'goals', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${owner}/goals/${id}`);
      }
    },
    [requireUid],
  );

  const addTask = useCallback(
    async (task: Omit<TaskItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
      const owner = requireUid();
      const id = sanitizeId('task');
      try {
        await setDoc(doc(db, 'users', owner, 'tasks', id), {
          ownerId: owner,
          title: task.title.slice(0, 160),
          description: (task.description || '').slice(0, 800),
          category: (task.category || 'General').slice(0, 40),
          priority: task.priority,
          status: task.status || 'pending',
          dueDate: task.dueDate || todayISO(),
          startTime: (task.startTime || '').slice(0, 16),
          endTime: (task.endTime || '').slice(0, 16),
          isRecurring: Boolean(task.isRecurring),
          recurrenceRule: (task.recurrenceRule || '').slice(0, 40),
          isConfirmedAppointment: Boolean(task.isConfirmedAppointment),
          goalId: (task.goalId || '').slice(0, 128),
          subtasks: (task.subtasks || []).slice(0, 12).map((s) => ({
            title: String(s.title || '').slice(0, 140),
            done: Boolean(s.done),
          })),
          isDemo: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${owner}/tasks/${id}`);
      }
    },
    [requireUid],
  );

  const updateTask = useCallback(
    async (id: string, patch: Partial<TaskItem>) => {
      const owner = requireUid();
      const clean = { ...patch } as Record<string, unknown>;
      delete clean.id;
      delete clean.ownerId;
      delete clean.createdAt;
      delete clean.isDemo;
      if (Array.isArray(clean.subtasks)) {
        clean.subtasks = clean.subtasks.slice(0, 12).map((s) => ({
          title: String((s as { title?: unknown }).title || '').slice(0, 140),
          done: Boolean((s as { done?: unknown }).done),
        }));
      }
      try {
        await updateDoc(doc(db, 'users', owner, 'tasks', id), {
          ...clean,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${owner}/tasks/${id}`);
      }
    },
    [requireUid],
  );

  const toggleTaskCompletion = useCallback(
    async (task: TaskItem): Promise<{ spawnedDate?: string }> => {
      const completing = task.status !== 'completed';
      await updateTask(task.id, { status: completing ? 'completed' : 'pending' });
      if (completing && task.isRecurring) {
        const nextDate = nextRecurrenceISO(task.dueDate || todayISO(), task.recurrenceRule);
        const alreadyExists = tasks.some(
          (t) =>
            t.id !== task.id &&
            t.status !== 'completed' &&
            t.dueDate === nextDate &&
            t.title.trim().toLowerCase() === task.title.trim().toLowerCase(),
        );
        if (!alreadyExists) {
          await addTask({
            title: task.title,
            description: task.description || '',
            category: task.category,
            priority: task.priority,
            status: 'pending',
            dueDate: nextDate,
            startTime: task.startTime || '',
            endTime: task.endTime || '',
            isRecurring: true,
            recurrenceRule: task.recurrenceRule || 'Daily',
            isConfirmedAppointment: false,
            goalId: task.goalId || '',
            subtasks: (task.subtasks || []).map((s) => ({ title: s.title, done: false })),
          });
          return { spawnedDate: nextDate };
        }
      }
      return {};
    },
    [addTask, tasks, updateTask],
  );

  const deleteTask = useCallback(
    async (id: string) => {
      const owner = requireUid();
      try {
        await deleteDoc(doc(db, 'users', owner, 'tasks', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${owner}/tasks/${id}`);
      }
    },
    [requireUid],
  );

  const addHabit = useCallback(
    async (
      habit: Omit<
        HabitItem,
        'id' | 'ownerId' | 'streak' | 'bestStreak' | 'completedDates' | 'createdAt' | 'updatedAt'
      >,
    ) => {
      const owner = requireUid();
      const id = sanitizeId('habit');
      try {
        await setDoc(doc(db, 'users', owner, 'habits', id), {
          ownerId: owner,
          title: habit.title.slice(0, 120),
          category: (habit.category || 'Health').slice(0, 40),
          frequency: habit.frequency,
          targetTime: (habit.targetTime || '').slice(0, 16),
          streak: 0,
          bestStreak: 0,
          completedDates: [],
          isDemo: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${owner}/habits/${id}`);
      }
    },
    [requireUid],
  );

  const toggleHabitDate = useCallback(
    async (habit: HabitItem, date = todayISO()) => {
      const owner = requireUid();
      const exists = habit.completedDates.includes(date);
      const nextDates = exists
        ? habit.completedDates.filter((d) => d !== date)
        : [...habit.completedDates, date].slice(-120);
      const nextStreak = computeStreak(nextDates);
      const nextBest = Math.max(habit.bestStreak || 0, nextStreak);
      try {
        await updateDoc(doc(db, 'users', owner, 'habits', habit.id), {
          completedDates: nextDates,
          streak: nextStreak,
          bestStreak: nextBest,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${owner}/habits/${habit.id}`);
      }
    },
    [requireUid],
  );

  const deleteHabit = useCallback(
    async (id: string) => {
      const owner = requireUid();
      try {
        await deleteDoc(doc(db, 'users', owner, 'habits', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${owner}/habits/${id}`);
      }
    },
    [requireUid],
  );

  const addCareerItem = useCallback(
    async (item: Omit<CareerItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
      const owner = requireUid();
      const id = sanitizeId('career');
      try {
        await setDoc(doc(db, 'users', owner, 'careerItems', id), {
          ownerId: owner,
          title: item.title.slice(0, 160),
          itemType: item.itemType,
          status: item.status,
          progress: Math.max(0, Math.min(100, Math.round(item.progress || 0))),
          targetDate: (item.targetDate || '').slice(0, 20),
          notes: (item.notes || '').slice(0, 1000),
          isDemo: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${owner}/careerItems/${id}`);
      }
    },
    [requireUid],
  );

  const updateCareerItem = useCallback(
    async (id: string, patch: Partial<CareerItem>) => {
      const owner = requireUid();
      const clean = { ...patch } as Record<string, unknown>;
      delete clean.id;
      delete clean.ownerId;
      delete clean.createdAt;
      delete clean.isDemo;
      try {
        await updateDoc(doc(db, 'users', owner, 'careerItems', id), {
          ...clean,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${owner}/careerItems/${id}`);
      }
    },
    [requireUid],
  );

  const deleteCareerItem = useCallback(
    async (id: string) => {
      const owner = requireUid();
      try {
        await deleteDoc(doc(db, 'users', owner, 'careerItems', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${owner}/careerItems/${id}`);
      }
    },
    [requireUid],
  );

  const addWorkout = useCallback(
    async (w: Omit<WorkoutItem, 'id' | 'ownerId' | 'createdAt'>) => {
      const owner = requireUid();
      const id = sanitizeId('workout');
      try {
        await setDoc(doc(db, 'users', owner, 'workouts', id), {
          ownerId: owner,
          title: w.title.slice(0, 140),
          workoutType: w.workoutType,
          durationMinutes: Math.max(0, Math.min(600, Math.round(w.durationMinutes))),
          intensity: w.intensity,
          date: w.date || todayISO(),
          exercisesSummary: (w.exercisesSummary || '').slice(0, 600),
          notes: (w.notes || '').slice(0, 600),
          isDemo: false,
          createdAt: serverTimestamp(),
        });
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${owner}/workouts/${id}`);
      }
    },
    [requireUid],
  );

  const deleteWorkout = useCallback(
    async (id: string) => {
      const owner = requireUid();
      await deleteDoc(doc(db, 'users', owner, 'workouts', id));
    },
    [requireUid],
  );

  const addBodyLog = useCallback(
    async (b: Omit<BodyLogItem, 'id' | 'ownerId' | 'createdAt'>) => {
      const owner = requireUid();
      const id = sanitizeId('body');
      const payload: Record<string, unknown> = {
        ownerId: owner,
        date: b.date || todayISO(),
        sleepHours: Math.max(0, Math.min(24, Number(b.sleepHours))),
        energyLevel: Math.max(1, Math.min(5, Math.round(b.energyLevel))),
        notes: (b.notes || '').slice(0, 400),
        createdAt: serverTimestamp(),
      };
      if (typeof b.weightKg === 'number' && b.weightKg >= 20 && b.weightKg <= 400) {
        payload.weightKg = b.weightKg;
      }
      await setDoc(doc(db, 'users', owner, 'bodyLogs', id), payload);
      return id;
    },
    [requireUid],
  );

  const deleteBodyLog = useCallback(
    async (id: string) => {
      const owner = requireUid();
      await deleteDoc(doc(db, 'users', owner, 'bodyLogs', id));
    },
    [requireUid],
  );

  const addMeal = useCallback(
    async (m: Omit<MealItem, 'id' | 'ownerId' | 'createdAt'>) => {
      const owner = requireUid();
      const id = sanitizeId('meal');
      await setDoc(doc(db, 'users', owner, 'meals', id), {
        ownerId: owner,
        title: m.title.slice(0, 140),
        mealType: m.mealType,
        date: m.date || todayISO(),
        ingredientsSummary: (m.ingredientsSummary || '').slice(0, 600),
        prepMinutes: Math.max(0, Math.min(600, Math.round(m.prepMinutes || 20))),
        caloriesEstimate: Math.max(0, Math.min(5000, Math.round(m.caloriesEstimate || 0))),
        isFavorite: Boolean(m.isFavorite),
        isDemo: false,
        createdAt: serverTimestamp(),
      });
      return id;
    },
    [requireUid],
  );

  const toggleMealFavorite = useCallback(
    async (m: MealItem) => {
      const owner = requireUid();
      await updateDoc(doc(db, 'users', owner, 'meals', m.id), {
        isFavorite: !m.isFavorite,
      });
    },
    [requireUid],
  );

  const deleteMeal = useCallback(
    async (id: string) => {
      const owner = requireUid();
      await deleteDoc(doc(db, 'users', owner, 'meals', id));
    },
    [requireUid],
  );

  const addPantryItem = useCallback(
    async (p: Omit<PantryItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
      const owner = requireUid();
      const id = sanitizeId('pantry');
      await setDoc(doc(db, 'users', owner, 'pantryItems', id), {
        ownerId: owner,
        name: p.name.slice(0, 100),
        category: (p.category || 'General').slice(0, 40),
        quantity: (p.quantity || '').slice(0, 40),
        inStock: Boolean(p.inStock),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return id;
    },
    [requireUid],
  );

  const togglePantryStock = useCallback(
    async (p: PantryItem) => {
      const owner = requireUid();
      await updateDoc(doc(db, 'users', owner, 'pantryItems', p.id), {
        inStock: !p.inStock,
        updatedAt: serverTimestamp(),
      });
    },
    [requireUid],
  );

  const deletePantryItem = useCallback(
    async (id: string) => {
      const owner = requireUid();
      await deleteDoc(doc(db, 'users', owner, 'pantryItems', id));
    },
    [requireUid],
  );

  const addGroceryItem = useCallback(
    async (g: Omit<GroceryItem, 'id' | 'ownerId' | 'createdAt'>) => {
      const owner = requireUid();
      const id = sanitizeId('groc');
      await setDoc(doc(db, 'users', owner, 'groceryItems', id), {
        ownerId: owner,
        name: g.name.slice(0, 100),
        category: (g.category || 'General').slice(0, 40),
        quantity: (g.quantity || '').slice(0, 40),
        checked: Boolean(g.checked),
        createdAt: serverTimestamp(),
      });
      return id;
    },
    [requireUid],
  );

  const toggleGroceryChecked = useCallback(
    async (g: GroceryItem) => {
      const owner = requireUid();
      await updateDoc(doc(db, 'users', owner, 'groceryItems', g.id), {
        checked: !g.checked,
      });
    },
    [requireUid],
  );

  const deleteGroceryItem = useCallback(
    async (id: string) => {
      const owner = requireUid();
      await deleteDoc(doc(db, 'users', owner, 'groceryItems', id));
    },
    [requireUid],
  );

  const addCareRoutine = useCallback(
    async (
      r: Omit<CareRoutineItem, 'id' | 'ownerId' | 'completedDates' | 'createdAt' | 'updatedAt'>,
    ) => {
      const owner = requireUid();
      const id = sanitizeId('care');
      await setDoc(doc(db, 'users', owner, 'careRoutines', id), {
        ownerId: owner,
        title: r.title.slice(0, 120),
        period: r.period,
        category: r.category,
        stepsSummary: (r.stepsSummary || '').slice(0, 500),
        completedDates: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return id;
    },
    [requireUid],
  );

  const toggleCareRoutineDate = useCallback(
    async (r: CareRoutineItem, date = todayISO()) => {
      const owner = requireUid();
      const exists = r.completedDates.includes(date);
      const next = exists
        ? r.completedDates.filter((d) => d !== date)
        : [...r.completedDates, date].slice(-120);
      await updateDoc(doc(db, 'users', owner, 'careRoutines', r.id), {
        completedDates: next,
        updatedAt: serverTimestamp(),
      });
    },
    [requireUid],
  );

  const deleteCareRoutine = useCallback(
    async (id: string) => {
      const owner = requireUid();
      await deleteDoc(doc(db, 'users', owner, 'careRoutines', id));
    },
    [requireUid],
  );

  const addExpense = useCallback(
    async (e: Omit<ExpenseItem, 'id' | 'ownerId' | 'createdAt'>) => {
      const owner = requireUid();
      const id = sanitizeId('exp');
      await setDoc(doc(db, 'users', owner, 'expenses', id), {
        ownerId: owner,
        title: e.title.slice(0, 120),
        amount: Math.max(0, Math.min(10000000, Number(e.amount))),
        category: (e.category || 'General').slice(0, 40),
        entryType: e.entryType,
        date: e.date || todayISO(),
        notes: (e.notes || '').slice(0, 300),
        isDemo: false,
        createdAt: serverTimestamp(),
      });
      return id;
    },
    [requireUid],
  );

  const deleteExpense = useCallback(
    async (id: string) => {
      const owner = requireUid();
      await deleteDoc(doc(db, 'users', owner, 'expenses', id));
    },
    [requireUid],
  );

  const addJournalEntry = useCallback(
    async (j: Omit<JournalEntryItem, 'id' | 'ownerId' | 'createdAt'>) => {
      const owner = requireUid();
      const id = sanitizeId('journal');
      await setDoc(doc(db, 'users', owner, 'journalEntries', id), {
        ownerId: owner,
        title: j.title.slice(0, 140),
        content: j.content.slice(0, 2500),
        entryType: j.entryType,
        mood: j.mood || 'calm',
        date: j.date || todayISO(),
        createdAt: serverTimestamp(),
      });
      return id;
    },
    [requireUid],
  );

  const deleteJournalEntry = useCallback(
    async (id: string) => {
      const owner = requireUid();
      await deleteDoc(doc(db, 'users', owner, 'journalEntries', id));
    },
    [requireUid],
  );

  const addPersonalEvent = useCallback(
    async (ev: Omit<PersonalEventItem, 'id' | 'ownerId' | 'createdAt'>) => {
      const owner = requireUid();
      const id = sanitizeId('event');
      await setDoc(doc(db, 'users', owner, 'personalEvents', id), {
        ownerId: owner,
        title: ev.title.slice(0, 120),
        person: (ev.person || '').slice(0, 100),
        eventType: ev.eventType,
        date: ev.date || todayISO(),
        notes: (ev.notes || '').slice(0, 400),
        createdAt: serverTimestamp(),
      });
      return id;
    },
    [requireUid],
  );

  const deletePersonalEvent = useCallback(
    async (id: string) => {
      const owner = requireUid();
      await deleteDoc(doc(db, 'users', owner, 'personalEvents', id));
    },
    [requireUid],
  );

  const addMemory = useCallback(
    async (m: Omit<AiMemoryItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
      const owner = requireUid();
      const id = sanitizeId('mem');
      await setDoc(doc(db, 'users', owner, 'memories', id), {
        ownerId: owner,
        category: m.category,
        label: m.label.slice(0, 100),
        value: m.value.slice(0, 500),
        source: m.source || 'manual',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return id;
    },
    [requireUid],
  );

  const updateMemory = useCallback(
    async (id: string, patch: Partial<AiMemoryItem>) => {
      const owner = requireUid();
      const clean = { ...patch } as Record<string, unknown>;
      delete clean.id;
      delete clean.ownerId;
      delete clean.createdAt;
      if (typeof clean.label === 'string') clean.label = clean.label.slice(0, 100);
      if (typeof clean.value === 'string') clean.value = clean.value.slice(0, 500);
      await updateDoc(doc(db, 'users', owner, 'memories', id), {
        ...clean,
        updatedAt: serverTimestamp(),
      });
    },
    [requireUid],
  );

  const deleteMemory = useCallback(
    async (id: string) => {
      const owner = requireUid();
      await deleteDoc(doc(db, 'users', owner, 'memories', id));
    },
    [requireUid],
  );

  const createConversation = useCallback(
    async (title: string) => {
      const owner = requireUid();
      const id = sanitizeId('conv');
      await setDoc(doc(db, 'users', owner, 'conversations', id), {
        ownerId: owner,
        title: title.slice(0, 120) || 'New conversation',
        summary: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return id;
    },
    [requireUid],
  );

  const updateConversation = useCallback(
    async (id: string, patch: { title?: string; summary?: string }) => {
      const owner = requireUid();
      const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (typeof patch.title === 'string') payload.title = patch.title.trim().slice(0, 120) || 'Conversation';
      if (typeof patch.summary === 'string') payload.summary = patch.summary.slice(0, 800);
      await updateDoc(doc(db, 'users', owner, 'conversations', id), payload);
    },
    [requireUid],
  );

  const deleteConversation = useCallback(
    async (id: string) => {
      const owner = requireUid();
      const msgSnap = await getDocs(
        query(collection(db, 'users', owner, 'conversations', id, 'messages'), where('ownerId', '==', owner), limit(100)),
      );
      const batch = writeBatch(db);
      for (const d of msgSnap.docs) {
        batch.delete(d.ref);
      }
      batch.delete(doc(db, 'users', owner, 'conversations', id));
      await batch.commit();
    },
    [requireUid],
  );

  const addMessage = useCallback(
    async (
      convId: string,
      msg: Omit<AiMessageItem, 'id' | 'ownerId' | 'createdAt'>,
    ) => {
      const owner = requireUid();
      const id = sanitizeId('msg');
      await setDoc(doc(db, 'users', owner, 'conversations', convId, 'messages', id), {
        ownerId: owner,
        role: msg.role,
        content: msg.content.slice(0, 6000),
        agents: (msg.agents || []).slice(0, 10),
        proposedActions: (msg.proposedActions || []).slice(0, 16),
        actionsStatus: msg.actionsStatus,
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'users', owner, 'conversations', convId), {
        updatedAt: serverTimestamp(),
      });
      return id;
    },
    [requireUid],
  );

  const updateMessageActionStatus = useCallback(
    async (convId: string, msgId: string, status: 'approved' | 'dismissed') => {
      const owner = requireUid();
      await updateDoc(doc(db, 'users', owner, 'conversations', convId, 'messages', msgId), {
        actionsStatus: status,
      });
    },
    [requireUid],
  );

  const applyProposedActions = useCallback(
    async (actions: ProposedAction[]) => {
      let count = 0;
      for (const act of actions) {
        const p = act.payload || {};
        try {
          if (act.type === 'create_task') {
            await addTask({
              title: String(p.title || act.label),
              description: String(p.description || ''),
              category: String(p.category || 'General'),
              priority: (['high', 'medium', 'low'].includes(String(p.priority)) ? p.priority : 'medium') as TaskItem['priority'],
              status: 'pending',
              dueDate: String(p.dueDate || todayISO()),
              startTime: String(p.startTime || ''),
              endTime: String(p.endTime || ''),
            });
            count += 1;
          } else if (act.type === 'create_goal') {
            const validCats = ['Career', 'Education', 'Fitness', 'Health', 'Finance', 'Personal development', 'Relationships', 'Lifestyle', 'Hobbies'];
            const cat = validCats.includes(String(p.category)) ? (p.category as GoalItem['category']) : 'Personal development';
            const ms = Array.isArray(p.milestones)
              ? p.milestones.slice(0, 12).map((m: Record<string, unknown>) => ({
                  title: String(m.title || 'Milestone'),
                  dueDate: String(m.dueDate || ''),
                  done: Boolean(m.done),
                }))
              : [];
            await addGoal({
              title: String(p.title || act.label),
              description: String(p.description || ''),
              category: cat,
              startDate: todayISO(),
              targetDate: String(p.targetDate || ''),
              priority: (['high', 'medium', 'low'].includes(String(p.priority)) ? p.priority : 'medium') as GoalItem['priority'],
              status: 'active',
              progress: 0,
              reviewFrequency: 'weekly',
              milestones: ms,
            });
            count += 1;
          } else if (act.type === 'create_habit') {
            await addHabit({
              title: String(p.title || act.label),
              category: String(p.category || 'Health'),
              frequency: (['daily', 'weekdays', 'weekly'].includes(String(p.frequency)) ? p.frequency : 'daily') as HabitItem['frequency'],
              targetTime: String(p.targetTime || ''),
            });
            count += 1;
          } else if (act.type === 'create_workout') {
            await addWorkout({
              title: String(p.title || act.label),
              workoutType: (['strength', 'cardio', 'mobility', 'yoga', 'walk', 'rest'].includes(String(p.workoutType)) ? p.workoutType : 'strength') as WorkoutItem['workoutType'],
              durationMinutes: Number(p.durationMinutes) || 35,
              intensity: (['low', 'moderate', 'high'].includes(String(p.intensity)) ? p.intensity : 'moderate') as WorkoutItem['intensity'],
              date: String(p.date || todayISO()),
              exercisesSummary: String(p.exercisesSummary || ''),
            });
            count += 1;
          } else if (act.type === 'create_meal') {
            await addMeal({
              title: String(p.title || act.label),
              mealType: (['breakfast', 'lunch', 'dinner', 'snack'].includes(String(p.mealType)) ? p.mealType : 'dinner') as MealItem['mealType'],
              date: String(p.date || todayISO()),
              prepMinutes: Number(p.prepMinutes) || 25,
              ingredientsSummary: String(p.ingredientsSummary || ''),
            });
            count += 1;
          } else if (act.type === 'create_grocery') {
            await addGroceryItem({
              name: String(p.name || act.label),
              category: String(p.category || 'General'),
              quantity: String(p.quantity || ''),
              checked: false,
            });
            count += 1;
          } else if (act.type === 'create_career_item') {
            await addCareerItem({
              title: String(p.title || act.label),
              itemType: (['skill', 'certification', 'project', 'application', 'interview', 'resume'].includes(String(p.itemType)) ? p.itemType : 'skill') as CareerItem['itemType'],
              status: (['planned', 'active', 'completed', 'applied', 'interviewing', 'offer'].includes(String(p.status)) ? p.status : 'planned') as CareerItem['status'],
              progress: Number(p.progress) || 0,
              targetDate: String(p.targetDate || ''),
              notes: String(p.notes || ''),
            });
            count += 1;
          } else if (act.type === 'create_memory' && profile?.memoryEnabled !== false) {
            const cat = (['profile', 'preference', 'goal', 'routine', 'diet', 'career'].includes(String(p.category)) ? p.category : 'preference') as AiMemoryItem['category'];
            const label = String(p.label || 'Preference').trim();
            const val = String(p.value || act.label).trim();
            const existing = memories.find(
              (m) => m.category === cat && m.label.trim().toLowerCase() === label.toLowerCase(),
            );
            if (existing) {
              await updateMemory(existing.id, { value: val, source: 'assistant' });
            } else {
              await addMemory({ category: cat, label, value: val, source: 'assistant' });
            }
            count += 1;
          } else if (act.type === 'reschedule_task' && p.taskId) {
            await updateTask(String(p.taskId), {
              dueDate: String(p.dueDate || todayISO()),
              startTime: String(p.startTime || ''),
              endTime: String(p.endTime || ''),
            });
            count += 1;
          }
        } catch (err) {
          console.error('Failed to apply proposed action:', act, err);
        }
      }
      return count;
    },
    [addCareerItem, addGoal, addGroceryItem, addHabit, addMeal, addMemory, addTask, addWorkout, memories, profile?.memoryEnabled, updateMemory, updateTask],
  );

  const buildAiContext = useCallback(() => {
    const stripTs = <T extends Record<string, unknown>>(arr: T[]) =>
      arr.map(({ createdAt: _c, updatedAt: _u, ownerId: _o, ...rest }) => rest);

    return {
      today: todayISO(),
      profile: profile
        ? {
            displayName: profile.displayName,
            targetRole: profile.targetRole,
            currentSkills: profile.currentSkills,
            dietaryPreferences: profile.dietaryPreferences,
            allergies: profile.allergies,
            wakeTime: profile.wakeTime,
            sleepTime: profile.sleepTime,
            monthlyBudget: profile.monthlyBudget,
          }
        : {},
      goals: stripTs(goals as unknown as Record<string, unknown>[]),
      tasks: stripTs(tasks as unknown as Record<string, unknown>[]),
      habits: stripTs(habits as unknown as Record<string, unknown>[]),
      careerItems: stripTs(careerItems as unknown as Record<string, unknown>[]),
      workouts: stripTs(workouts as unknown as Record<string, unknown>[]),
      bodyLogs: stripTs(bodyLogs as unknown as Record<string, unknown>[]),
      meals: stripTs(meals as unknown as Record<string, unknown>[]),
      pantryItems: stripTs(pantryItems as unknown as Record<string, unknown>[]),
      groceryItems: stripTs(groceryItems as unknown as Record<string, unknown>[]),
      careRoutines: stripTs(careRoutines as unknown as Record<string, unknown>[]),
      expenses: stripTs(expenses as unknown as Record<string, unknown>[]),
      journalEntries: stripTs(journalEntries as unknown as Record<string, unknown>[]),
      personalEvents: stripTs(personalEvents as unknown as Record<string, unknown>[]),
      memories: profile?.memoryEnabled === false ? [] : stripTs(memories as unknown as Record<string, unknown>[]),
    };
  }, [
    bodyLogs,
    careRoutines,
    careerItems,
    expenses,
    goals,
    groceryItems,
    habits,
    journalEntries,
    meals,
    memories,
    pantryItems,
    personalEvents,
    profile,
    tasks,
    workouts,
  ]);

  const exportAllData = useCallback(() => {
    const payload = {
      exportedAt: new Date().toISOString(),
      ...buildAiContext(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `life-os-ai-export-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [buildAiContext]);

  const value = useMemo<LifeOSContextValue>(
    () => ({
      user,
      authReady,
      authError,
      dataLoading,
      profile,
      theme,
      toggleTheme,
      signInWithGoogle,
      signOutUser,
      updateProfile,
      loadSampleData,
      exportAllData,
      clearDemoData,
      goals,
      tasks,
      habits,
      careerItems,
      workouts,
      bodyLogs,
      meals,
      pantryItems,
      groceryItems,
      careRoutines,
      expenses,
      journalEntries,
      personalEvents,
      memories,
      conversations,
      addGoal,
      updateGoal,
      deleteGoal,
      addTask,
      updateTask,
      toggleTaskCompletion,
      deleteTask,
      addHabit,
      toggleHabitDate,
      deleteHabit,
      addCareerItem,
      updateCareerItem,
      deleteCareerItem,
      addWorkout,
      deleteWorkout,
      addBodyLog,
      deleteBodyLog,
      addMeal,
      toggleMealFavorite,
      deleteMeal,
      addPantryItem,
      togglePantryStock,
      deletePantryItem,
      addGroceryItem,
      toggleGroceryChecked,
      deleteGroceryItem,
      addCareRoutine,
      toggleCareRoutineDate,
      deleteCareRoutine,
      addExpense,
      deleteExpense,
      addJournalEntry,
      deleteJournalEntry,
      addPersonalEvent,
      deletePersonalEvent,
      addMemory,
      updateMemory,
      deleteMemory,
      createConversation,
      updateConversation,
      deleteConversation,
      addMessage,
      updateMessageActionStatus,
      applyProposedActions,
      buildAiContext,
    }),
    [
      user,
      authReady,
      authError,
      dataLoading,
      profile,
      theme,
      toggleTheme,
      signInWithGoogle,
      signOutUser,
      updateProfile,
      loadSampleData,
      exportAllData,
      clearDemoData,
      goals,
      tasks,
      habits,
      careerItems,
      workouts,
      bodyLogs,
      meals,
      pantryItems,
      groceryItems,
      careRoutines,
      expenses,
      journalEntries,
      personalEvents,
      memories,
      conversations,
      addGoal,
      updateGoal,
      deleteGoal,
      addTask,
      updateTask,
      toggleTaskCompletion,
      deleteTask,
      addHabit,
      toggleHabitDate,
      deleteHabit,
      addCareerItem,
      updateCareerItem,
      deleteCareerItem,
      addWorkout,
      deleteWorkout,
      addBodyLog,
      deleteBodyLog,
      addMeal,
      toggleMealFavorite,
      deleteMeal,
      addPantryItem,
      togglePantryStock,
      deletePantryItem,
      addGroceryItem,
      toggleGroceryChecked,
      deleteGroceryItem,
      addCareRoutine,
      toggleCareRoutineDate,
      deleteCareRoutine,
      addExpense,
      deleteExpense,
      addJournalEntry,
      deleteJournalEntry,
      addPersonalEvent,
      deletePersonalEvent,
      addMemory,
      updateMemory,
      deleteMemory,
      createConversation,
      updateConversation,
      deleteConversation,
      addMessage,
      updateMessageActionStatus,
      applyProposedActions,
      buildAiContext,
    ],
  );

  return <LifeOSContext.Provider value={value}>{children}</LifeOSContext.Provider>;
};
