import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { offsetDateISO, todayISO } from '../types/lifeos';

/**
 * Explicitly user-triggered sample data loader so new users can explore all modules immediately.
 * Every seeded record carries `isDemo: true` so the UI and AI clearly distinguish sample items.
 */
export async function seedSampleWorkspace(uid: string): Promise<void> {
  const today = todayISO();
  const batch = writeBatch(db);

  // Sample Goals (2)
  batch.set(doc(db, 'users', uid, 'goals', 'demo_goal_aiml'), {
    ownerId: uid,
    title: 'Transition into an AI/ML Engineer role',
    description: 'Build strong fundamentals in PyTorch, LLM evaluation, and ship two portfolio projects.',
    category: 'Career',
    startDate: offsetDateISO(-14),
    targetDate: offsetDateISO(120),
    priority: 'high',
    status: 'active',
    progress: 33,
    reviewFrequency: 'weekly',
    milestones: [
      { title: 'Complete vector math & PyTorch refresh', dueDate: offsetDateISO(10), done: true },
      { title: 'Deploy a RAG evaluation pipeline project', dueDate: offsetDateISO(45), done: false },
      { title: 'Mock ML system design interviews', dueDate: offsetDateISO(90), done: false },
    ],
    isDemo: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', uid, 'goals', 'demo_goal_fitness'), {
    ownerId: uid,
    title: 'Train consistently 3 days per week',
    description: 'Prioritize sustainable strength and mobility sessions with proper recovery.',
    category: 'Fitness',
    startDate: offsetDateISO(-10),
    targetDate: offsetDateISO(60),
    priority: 'medium',
    status: 'active',
    progress: 50,
    reviewFrequency: 'weekly',
    milestones: [
      { title: 'Complete first 6 scheduled sessions', dueDate: offsetDateISO(7), done: true },
      { title: 'Reach 20 consecutive mobility check-ins', dueDate: offsetDateISO(35), done: false },
    ],
    isDemo: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Sample Tasks (3)
  batch.set(doc(db, 'users', uid, 'tasks', 'demo_task_study'), {
    ownerId: uid,
    title: 'Deep study: attention mechanisms & KV caching',
    description: 'Read paper notes and write a small benchmark script.',
    category: 'Career',
    priority: 'high',
    status: 'pending',
    dueDate: today,
    startTime: '09:00',
    endTime: '10:30',
    isRecurring: false,
    recurrenceRule: '',
    isConfirmedAppointment: false,
    goalId: 'demo_goal_aiml',
    isDemo: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', uid, 'tasks', 'demo_task_workout'), {
    ownerId: uid,
    title: 'Kettlebell strength & core session',
    description: '35-minute full-body workout followed by hip mobility.',
    category: 'Fitness',
    priority: 'medium',
    status: 'pending',
    dueDate: today,
    startTime: '17:30',
    endTime: '18:15',
    isRecurring: true,
    recurrenceRule: 'Mon / Wed / Fri',
    isConfirmedAppointment: false,
    goalId: 'demo_goal_fitness',
    isDemo: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', uid, 'tasks', 'demo_task_review'), {
    ownerId: uid,
    title: 'Evening dinner prep & tomorrow review',
    description: 'Cook warm tomato-egg rice bowl and confirm top 3 priorities.',
    category: 'Nutrition',
    priority: 'low',
    status: 'pending',
    dueDate: today,
    startTime: '19:30',
    endTime: '20:15',
    isRecurring: true,
    recurrenceRule: 'Daily',
    isConfirmedAppointment: false,
    goalId: '',
    isDemo: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Sample Habits (2)
  batch.set(doc(db, 'users', uid, 'habits', 'demo_habit_read'), {
    ownerId: uid,
    title: '30 min technical reading',
    category: 'Career',
    frequency: 'weekdays',
    targetTime: '08:00',
    streak: 4,
    bestStreak: 9,
    completedDates: [offsetDateISO(-3), offsetDateISO(-2), offsetDateISO(-1)],
    isDemo: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', uid, 'habits', 'demo_habit_hydrate'), {
    ownerId: uid,
    title: 'Morning water & sunlight walk',
    category: 'Health',
    frequency: 'daily',
    targetTime: '07:15',
    streak: 6,
    bestStreak: 12,
    completedDates: [offsetDateISO(-2), offsetDateISO(-1)],
    isDemo: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Sample Career Item (1)
  batch.set(doc(db, 'users', uid, 'careerItems', 'demo_career_rag'), {
    ownerId: uid,
    title: 'Build RAG evaluation harness in Python',
    itemType: 'project',
    status: 'active',
    progress: 40,
    targetDate: offsetDateISO(30),
    notes: 'Compare chunking strategies with faithfulness and recall metrics.',
    isDemo: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Sample Pantry & Care & Expense (2)
  batch.set(doc(db, 'users', uid, 'pantryItems', 'demo_pantry_rice'), {
    ownerId: uid,
    name: 'Jasmine rice',
    category: 'Grains',
    quantity: '1 kg',
    inStock: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', uid, 'pantryItems', 'demo_pantry_eggs'), {
    ownerId: uid,
    name: 'Eggs',
    category: 'Protein',
    quantity: '6 count',
    inStock: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', uid, 'pantryItems', 'demo_pantry_tomatoes'), {
    ownerId: uid,
    name: 'Cherry tomatoes',
    category: 'Produce',
    quantity: '250 g',
    inStock: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', uid, 'pantryItems', 'demo_pantry_onions'), {
    ownerId: uid,
    name: 'Onions',
    category: 'Produce',
    quantity: '3 medium',
    inStock: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', uid, 'careRoutines', 'demo_care_morning'), {
    ownerId: uid,
    title: 'Morning skin & grooming reset',
    period: 'morning',
    category: 'skincare',
    stepsSummary: 'Gentle cleanser · Moisturizer · Broad-spectrum SPF 50',
    completedDates: [offsetDateISO(-1)],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', uid, 'expenses', 'demo_exp_groceries'), {
    ownerId: uid,
    title: 'Fresh market produce run',
    amount: 42.5,
    category: 'Food',
    entryType: 'expense',
    date: offsetDateISO(-1),
    notes: 'Sample expense entry',
    isDemo: true,
    createdAt: serverTimestamp(),
  });

  batch.update(doc(db, 'users', uid), {
    demoSeeded: true,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/demoSeed`);
  }
}
