import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  ChefHat,
  Circle,
  Dumbbell,
  Heart,
  Plus,
  Sparkles,
  Star,
  Trash2,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import {
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLifeOS } from '../../context/LifeOSContext';
import { suggestMealsWithAi } from '../../lib/api';
import {
  LIFE_ASSETS,
  offsetDateISO,
  todayISO,
  type CareerItem,
  type LifeModule,
  type RecipeSuggestion,
} from '../../types/lifeos';

const MODULES: Array<{ id: LifeModule; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'career', label: 'Career', icon: Briefcase },
  { id: 'fitness', label: 'Fitness', icon: Dumbbell },
  { id: 'nutrition', label: 'Nutrition', icon: UtensilsCrossed },
  { id: 'care', label: 'Care', icon: Sparkles },
  { id: 'finance', label: 'Finance', icon: Wallet },
  { id: 'personal', label: 'Personal', icon: Heart },
];

const CHART_COLORS = ['#6366F1', '#A855F7', '#10B981', '#F59E0B', '#38BDF8', '#F43F5E'];

export const MyLifeView: React.FC<{
  activeModule: LifeModule;
  onSelectModule: (m: LifeModule) => void;
  onAskAi: (prefill: string) => void;
}> = ({ activeModule, onSelectModule, onAskAi }) => {
  const {
    profile,
    careerItems,
    addCareerItem,
    updateCareerItem,
    deleteCareerItem,
    workouts,
    addWorkout,
    deleteWorkout,
    bodyLogs,
    addBodyLog,
    meals,
    addMeal,
    toggleMealFavorite,
    deleteMeal,
    pantryItems,
    addPantryItem,
    togglePantryStock,
    deletePantryItem,
    groceryItems,
    addGroceryItem,
    toggleGroceryChecked,
    deleteGroceryItem,
    careRoutines,
    addCareRoutine,
    toggleCareRoutineDate,
    deleteCareRoutine,
    expenses,
    addExpense,
    deleteExpense,
    journalEntries,
    addJournalEntry,
    deleteJournalEntry,
    personalEvents,
    addPersonalEvent,
    deletePersonalEvent,
    theme,
  } = useLifeOS();

  const today = todayISO();
  const weekAgo = offsetDateISO(-6);
  const tooltipStyle = {
    backgroundColor: theme === 'dark' ? '#0F172A' : '#FFFFFF',
    borderColor: theme === 'dark' ? '#334155' : '#E2E8F0',
    borderRadius: 12,
    color: theme === 'dark' ? '#F8FAFC' : '#0F172A',
    fontSize: 12,
  };

  // Career state
  const [cTitle, setCTitle] = useState('');
  const [cType, setCType] = useState<CareerItem['itemType']>('skill');
  const [cNotes, setCNotes] = useState('');

  // Fitness state
  const [wTitle, setWTitle] = useState('');
  const [wType, setWType] = useState<'strength' | 'cardio' | 'mobility' | 'yoga' | 'walk' | 'rest'>('strength');
  const [wDur, setWDur] = useState('35');
  const [wIntensity, setWIntensity] = useState<'low' | 'moderate' | 'high'>('moderate');
  const [bSleep, setBSleep] = useState('7.5');
  const [bWeight, setBWeight] = useState('');
  const [bEnergy, setBEnergy] = useState('4');

  // Nutrition state
  const [pName, setPName] = useState('');
  const [gName, setGName] = useState('');
  const [mTitle, setMTitle] = useState('');
  const [mType, setMType] = useState<'breakfast' | 'lunch' | 'dinner' | 'snack'>('dinner');
  const [mPrep, setMPrep] = useState('25');
  const [cookPrompt, setCookPrompt] = useState('');
  const [recipes, setRecipes] = useState<RecipeSuggestion[]>([]);
  const [cookLoading, setCookLoading] = useState(false);
  const [cookError, setCookError] = useState<string | null>(null);

  // Care state
  const [careTitle, setCareTitle] = useState('');
  const [carePeriod, setCarePeriod] = useState<'morning' | 'evening' | 'weekly'>('morning');
  const [careCat, setCareCat] = useState<'skincare' | 'haircare' | 'grooming' | 'hygiene' | 'self-care'>('skincare');
  const [careSteps, setCareSteps] = useState('');

  // Finance state
  const [eTitle, setETitle] = useState('');
  const [eAmount, setEAmount] = useState('');
  const [eCat, setECat] = useState('Food');
  const [eType, setEType] = useState<'expense' | 'subscription' | 'bill' | 'savings'>('expense');

  // Personal state
  const [jTitle, setJTitle] = useState('');
  const [jContent, setJContent] = useState('');
  const [jType, setJType] = useState<'journal' | 'gratitude' | 'reflection' | 'travel' | 'hobby'>('gratitude');
  const [jMood, setJMood] = useState<'calm' | 'energized' | 'focused' | 'tired' | 'grateful' | 'stressed'>('grateful');
  const [evTitle, setEvTitle] = useState('');
  const [evPerson, setEvPerson] = useState('');
  const [evDate, setEvDate] = useState(today);
  const [evType, setEvType] = useState<'birthday' | 'anniversary' | 'gathering' | 'travel' | 'reminder'>('birthday');

  const sleepData = useMemo(
    () =>
      [...bodyLogs]
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-10)
        .map((l) => ({ date: l.date.slice(5), sleep: l.sleepHours, energy: l.energyLevel })),
    [bodyLogs],
  );

  const financeSummary = useMemo(() => {
    const spent = expenses
      .filter((x) => x.entryType !== 'savings')
      .reduce((s, x) => s + x.amount, 0);
    const saved = expenses
      .filter((x) => x.entryType === 'savings')
      .reduce((s, x) => s + x.amount, 0);
    const recurring = expenses
      .filter((x) => x.entryType === 'subscription' || x.entryType === 'bill')
      .reduce((s, x) => s + x.amount, 0);
    const savingsRate = spent + saved > 0 ? Math.round((saved / (spent + saved)) * 100) : 0;
    const byCat = new Map<string, number>();
    for (const x of expenses) {
      if (x.entryType === 'savings') continue;
      byCat.set(x.category, (byCat.get(x.category) || 0) + x.amount);
    }
    const pie = Array.from(byCat.entries())
      .map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }))
      .sort((a, b) => b.value - a.value);
    return { spent, saved, recurring, savingsRate, pie };
  }, [expenses]);

  const fitnessWeekly = useMemo(() => {
    const recent = workouts.filter((w) => w.date >= weekAgo);
    return {
      sessions: recent.length,
      minutes: recent.reduce((s, w) => s + w.durationMinutes, 0),
    };
  }, [workouts, weekAgo]);

  const nutritionWeekly = useMemo(() => {
    const recent = meals.filter((m) => m.date >= weekAgo);
    const cals = recent.reduce((s, m) => s + (m.caloriesEstimate || 0), 0);
    const daySet = new Set(recent.map((m) => m.date));
    return {
      count: recent.length,
      avgDailyCalories: daySet.size > 0 ? Math.round(cals / daySet.size) : 0,
    };
  }, [meals, weekAgo]);

  const moodSummary = useMemo(() => {
    const counts = new Map<string, number>();
    for (const j of journalEntries) {
      if (!j.mood) continue;
      counts.set(j.mood, (counts.get(j.mood) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([mood, count]) => ({ mood, count }))
      .sort((a, b) => b.count - a.count);
  }, [journalEntries]);

  const handleSuggestRecipes = async () => {
    const fromPantry = pantryItems.filter((p) => p.inStock).map((p) => p.name);
    const custom = cookPrompt
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const ingredients = Array.from(new Set([...custom, ...fromPantry]));
    if (ingredients.length === 0) {
      setCookError('Add pantry items or type ingredients above (e.g., rice, eggs, tomatoes, onions).');
      return;
    }
    setCookLoading(true);
    setCookError(null);
    try {
      const res = await suggestMealsWithAi({
        ingredients,
        maxMinutes: 35,
        mealType: mType,
        dietaryPreferences: profile?.dietaryPreferences || '',
        allergies: profile?.allergies || '',
      });
      setRecipes(res.recipes);
    } catch (err) {
      setCookError(err instanceof Error ? err.message : 'Unable to suggest recipes right now.');
    } finally {
      setCookLoading(false);
    }
  };

  const budget = profile?.monthlyBudget || 2500;
  const budgetPct = Math.min(100, Math.round((financeSummary.spent / Math.max(1, budget)) * 100));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          My Life
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Connected workspaces for career, health, cooking, personal care, finance, and reflection
        </p>
      </div>

      {/* Module Selector */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {MODULES.map(({ id, label, icon: Icon }) => {
          const active = activeModule === id;
          return (
            <button
              key={id}
              onClick={() => onSelectModule(id)}
              className={`min-h-[42px] inline-flex items-center gap-2 px-4 rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white dark:bg-[#121826] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-indigo-500/40'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {label}
            </button>
          );
        })}
      </div>

      {/* CAREER MODULE */}
      {activeModule === 'career' && (
        <div className="space-y-6">
          <div className="relative overflow-hidden rounded-3xl bg-[#0B1020] text-white min-h-[160px] flex items-end p-6 border border-slate-800/60">
            <img
              src={LIFE_ASSETS.careerDesk}
              alt="Focused minimalist workspace"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-75"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F1A]/95 via-[#0B0F1A]/55 to-transparent" />
            <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4 w-full">
              <div>
                <p className="text-xs text-slate-300">Career Development Workspace</p>
                <h2 className="font-display text-xl sm:text-2xl font-bold mt-1">
                  {profile?.targetRole || 'Define your target role in Profile'}
                </h2>
                {profile?.currentSkills && (
                  <p className="text-xs text-slate-300 mt-1 max-w-xl">Skills: {profile.currentSkills}</p>
                )}
              </div>
              <button
                onClick={() =>
                  onAskAi(
                    `Create a focused career roadmap toward ${profile?.targetRole || 'AI/ML Engineering'} with milestones, portfolio projects, and weekly study slots.`,
                  )
                }
                className="min-h-[42px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium whitespace-nowrap shrink-0"
              >
                Ask AI Career Coach
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!cTitle.trim()) return;
                void addCareerItem({
                  title: cTitle.trim(),
                  itemType: cType,
                  status: 'active',
                  progress: 0,
                  notes: cNotes.trim(),
                });
                setCTitle('');
                setCNotes('');
              }}
              className="lg:col-span-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 space-y-3"
            >
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Add career item
              </h3>
              <input
                type="text"
                value={cTitle}
                onChange={(e) => setCTitle(e.target.value)}
                placeholder="Skill, certification, project, or job application"
                className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-sm text-slate-900 dark:text-slate-100"
              />
              <select
                value={cType}
                onChange={(e) => setCType(e.target.value as CareerItem['itemType'])}
                className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="skill">Skill</option>
                <option value="certification">Certification</option>
                <option value="project">Portfolio project</option>
                <option value="resume">Resume improvement</option>
                <option value="application">Job application</option>
                <option value="interview">Interview prep</option>
              </select>
              <textarea
                value={cNotes}
                onChange={(e) => setCNotes(e.target.value)}
                placeholder="Links, milestones, or interview notes"
                rows={2}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] p-3 text-sm text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium"
              >
                <Plus className="w-4 h-4" />
                Save Item
              </button>
            </form>

            <section className="lg:col-span-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Roadmap & Tracker ({careerItems.length})
                </h3>
                {careerItems.length > 0 && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {careerItems.filter((c) => c.itemType === 'skill').length} skills · {careerItems.filter((c) => c.itemType === 'project').length} projects · {careerItems.filter((c) => c.itemType === 'application' || c.itemType === 'interview').length} pipeline
                  </p>
                )}
              </div>
              {careerItems.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Track your skills, certifications, portfolio builds, and applications here.
                </p>
              ) : (
                <div className="space-y-4">
                  {careerItems.map((item) => (
                    <div key={item.id} className="pb-4 border-b border-slate-100 dark:border-slate-800/80 last:border-0 last:pb-0 space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{item.title}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 capitalize mt-0.5">
                            {item.itemType}
                            {item.targetDate ? ` · Target ${item.targetDate}` : ''}
                            {item.isDemo ? ' · Sample' : ''}
                          </p>
                          {item.notes && (
                            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{item.notes}</p>
                          )}
                        </div>
                        <button
                          onClick={() => void deleteCareerItem(item.id)}
                          aria-label={`Delete ${item.title}`}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-500 shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label={`Status for ${item.title}`}
                          value={item.status}
                          onChange={(e) =>
                            void updateCareerItem(item.id, {
                              status: e.target.value as CareerItem['status'],
                              progress: e.target.value === 'completed' || e.target.value === 'offer' ? 100 : item.progress,
                            })
                          }
                          className="min-h-[32px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs text-slate-800 dark:text-slate-200"
                        >
                          <option value="planned">Planned</option>
                          <option value="active">Active</option>
                          <option value="completed">Completed</option>
                          <option value="applied">Applied</option>
                          <option value="interviewing">Interviewing</option>
                          <option value="offer">Offer</option>
                        </select>
                        <input
                          type="date"
                          aria-label={`Target date for ${item.title}`}
                          value={item.targetDate || ''}
                          onChange={(e) => void updateCareerItem(item.id, { targetDate: e.target.value })}
                          className="min-h-[32px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-[11px] font-mono-num text-slate-700 dark:text-slate-300"
                        />
                      </div>
                      <div className="flex items-center gap-3">
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={item.progress}
                          onChange={(e) =>
                            void updateCareerItem(item.id, {
                              progress: Number(e.target.value),
                              status: Number(e.target.value) === 100 ? 'completed' : 'active',
                            })
                          }
                          className="flex-1 accent-indigo-500"
                        />
                        <span className="font-mono-num text-xs text-slate-600 dark:text-slate-300 w-9 text-right">
                          {item.progress}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* FITNESS MODULE */}
      {activeModule === 'fitness' && (
        <div className="space-y-6">
          <div className="relative overflow-hidden rounded-3xl bg-[#0B1020] text-white min-h-[150px] flex items-end p-6 border border-slate-800/60">
            <img
              src={LIFE_ASSETS.fitnessSpace}
              alt="Minimalist home fitness corner"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-75"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F1A]/95 via-[#0B0F1A]/55 to-transparent" />
            <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4 w-full">
              <div>
                <p className="text-xs text-slate-300">General wellness guidance · Not medical advice</p>
                <h2 className="font-display text-xl sm:text-2xl font-bold mt-1">
                  Fitness, Recovery & Sleep
                </h2>
                <p className="text-xs text-slate-300 mt-1 tabular-nums">
                  Last 7 days: {fitnessWeekly.sessions} session{fitnessWeekly.sessions === 1 ? '' : 's'} · {fitnessWeekly.minutes} active min
                </p>
              </div>
              <button
                onClick={() =>
                  onAskAi('Suggest a balanced 3-day weekly workout plan based on my recent sessions and sleep energy.')
                }
                className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium whitespace-nowrap shrink-0"
              >
                Ask AI Workout Plan
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 space-y-5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!wTitle.trim()) return;
                  void addWorkout({
                    title: wTitle.trim(),
                    workoutType: wType,
                    durationMinutes: Number(wDur) || 30,
                    intensity: wIntensity,
                    date: today,
                  });
                  setWTitle('');
                }}
                className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 space-y-3"
              >
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">Log workout</h3>
                <input
                  type="text"
                  value={wTitle}
                  onChange={(e) => setWTitle(e.target.value)}
                  placeholder="e.g., Full-body kettlebell circuit"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-sm text-slate-900 dark:text-slate-100"
                />
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={wType}
                    onChange={(e) => setWType(e.target.value as typeof wType)}
                    className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="strength">Strength</option>
                    <option value="cardio">Cardio</option>
                    <option value="mobility">Mobility</option>
                    <option value="yoga">Yoga</option>
                    <option value="walk">Walk</option>
                    <option value="rest">Rest day</option>
                  </select>
                  <input
                    type="number"
                    min={5}
                    max={300}
                    value={wDur}
                    onChange={(e) => setWDur(e.target.value)}
                    placeholder="Min"
                    className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2.5 text-xs font-mono-num text-slate-900 dark:text-slate-100"
                  />
                  <select
                    value={wIntensity}
                    onChange={(e) => setWIntensity(e.target.value as typeof wIntensity)}
                    className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="low">Low</option>
                    <option value="moderate">Moderate</option>
                    <option value="high">High</option>
                  </select>
                </div>
                <button type="submit" className="w-full min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium">
                  Save Session
                </button>
              </form>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void addBodyLog({
                    date: today,
                    sleepHours: Number(bSleep) || 7,
                    energyLevel: Number(bEnergy) || 3,
                    weightKg: bWeight ? Number(bWeight) : undefined,
                  });
                  setBWeight('');
                }}
                className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 space-y-3"
              >
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">Daily recovery check-in</h3>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[11px] text-slate-500">Sleep (hrs)</label>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={24}
                      value={bSleep}
                      onChange={(e) => setBSleep(e.target.value)}
                      className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2.5 text-xs font-mono-num text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500">Weight (kg)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={bWeight}
                      onChange={(e) => setBWeight(e.target.value)}
                      placeholder="Optional"
                      className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2.5 text-xs font-mono-num text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500">Energy (1-5)</label>
                    <select
                      value={bEnergy}
                      onChange={(e) => setBEnergy(e.target.value)}
                      className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="5">5 - Great</option>
                      <option value="4">4 - Good</option>
                      <option value="3">3 - Steady</option>
                      <option value="2">2 - Low</option>
                      <option value="1">1 - Tired</option>
                    </select>
                  </div>
                </div>
                <button type="submit" className="w-full min-h-[42px] rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium">
                  Log Check-In
                </button>
              </form>
            </div>

            <div className="lg:col-span-7 space-y-5">
              {sleepData.length > 0 && (
                <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5">
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">Sleep trend (hours)</h3>
                  <div className="h-44">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={sleepData}>
                        <XAxis dataKey="date" tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                        <YAxis domain={[0, 12]} tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} width={28} />
                        <Tooltip contentStyle={tooltipStyle} />
                        <Line type="monotone" dataKey="sleep" stroke="#10B981" strokeWidth={2.5} dot={{ r: 3 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              )}

              <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
                  Workout History ({workouts.length})
                </h3>
                {workouts.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">No workouts logged yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {workouts.map((w) => (
                      <div key={w.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{w.title}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                            {w.workoutType} · <span className="font-mono-num">{w.durationMinutes} min</span> · {w.intensity} · <span className="font-mono-num">{w.date}</span>
                          </p>
                        </div>
                        <button
                          onClick={() => void deleteWorkout(w.id)}
                          aria-label={`Delete workout ${w.title}`}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      )}

      {/* NUTRITION MODULE */}
      {activeModule === 'nutrition' && (
        <div className="space-y-6">
          <div className="relative overflow-hidden rounded-3xl bg-[#0B1020] text-white min-h-[150px] flex items-end p-6 border border-slate-800/60">
            <img
              src={LIFE_ASSETS.kitchenBowl}
              alt="Fresh warm rice bowl with soft-boiled egg and blistered tomatoes"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-75"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F1A]/95 via-[#0B0F1A]/55 to-transparent" />
            <div className="relative z-10">
              <p className="text-xs text-slate-300">
                {profile?.allergies ? `Strictly avoiding: ${profile.allergies}` : 'Set allergies or diet preferences in Profile'}
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-bold mt-1">
                Nutrition, Pantry & AI Cooking Assistant
              </h2>
              <p className="text-xs text-slate-300 mt-1 tabular-nums">
                Last 7 days: {nutritionWeekly.count} meal{nutritionWeekly.count === 1 ? '' : 's'} logged
                {nutritionWeekly.avgDailyCalories > 0 ? ` · ~${nutritionWeekly.avgDailyCalories} kcal/day avg` : ''}
              </p>
            </div>
          </div>

          {/* AI Cooking Assistant */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <ChefHat className="w-5 h-5 text-amber-500" />
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                What can I cook tonight?
              </h3>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={cookPrompt}
                onChange={(e) => setCookPrompt(e.target.value)}
                placeholder="Extra ingredients (comma-separated, combined with your pantry)"
                className="flex-1 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3.5 text-sm text-slate-900 dark:text-slate-100"
              />
              <button
                onClick={() => void handleSuggestRecipes()}
                disabled={cookLoading}
                className="min-h-[44px] px-5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-sm font-medium whitespace-nowrap shrink-0"
              >
                {cookLoading ? 'Thinking...' : 'Suggest Recipes'}
              </button>
            </div>
            {cookError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{cookError}</p>
            )}
            {recipes.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                {recipes.map((r, i) => (
                  <div key={i} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F1A] p-4 space-y-2.5">
                    <div>
                      <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">{r.title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                        {r.prepMinutes} min · ~{r.caloriesEstimate} kcal
                      </p>
                    </div>
                    <ol className="text-xs text-slate-700 dark:text-slate-300 space-y-1 list-decimal list-inside">
                      {r.steps.map((s, si) => (
                        <li key={si}>{s}</li>
                      ))}
                    </ol>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        onClick={() =>
                          void addMeal({
                            title: r.title,
                            mealType: mType,
                            date: today,
                            prepMinutes: r.prepMinutes,
                            caloriesEstimate: r.caloriesEstimate,
                            ingredientsSummary: r.usedIngredients.join(', '),
                          })
                        }
                        className="min-h-[36px] px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
                      >
                        Add to Meal Plan
                      </button>
                      {r.missingIngredients.length > 0 && (
                        <button
                          onClick={async () => {
                            for (const ing of r.missingIngredients) {
                              await addGroceryItem({ name: ing, category: 'Recipe', checked: false });
                            }
                          }}
                          className="min-h-[36px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Add {r.missingIngredients.length} missing to groceries
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
            {/* Pantry */}
            <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 space-y-3">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">Pantry</h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!pName.trim()) return;
                  void addPantryItem({ name: pName.trim(), category: 'Pantry', inStock: true });
                  setPName('');
                }}
                className="flex gap-2"
              >
                <input
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  placeholder="Ingredient"
                  className="flex-1 min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-xs text-slate-900 dark:text-slate-100"
                />
                <button type="submit" className="min-h-[40px] px-3 rounded-xl bg-indigo-600 text-white text-xs font-medium">Add</button>
              </form>
              <div className="space-y-1.5">
                {pantryItems.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-2">No pantry items yet.</p>
                ) : (
                  pantryItems.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-2 py-1.5">
                      <button onClick={() => void togglePantryStock(p)} className="flex items-center gap-2 text-left min-w-0">
                        {p.inStock ? <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" /> : <Circle className="w-4 h-4 text-slate-400 shrink-0" />}
                        <span className={`text-xs truncate ${p.inStock ? 'text-slate-900 dark:text-slate-100' : 'line-through text-slate-400'}`}>{p.name}</span>
                      </button>
                      <button onClick={() => void deletePantryItem(p.id)} aria-label={`Delete ${p.name}`} className="min-h-[32px] min-w-[32px] flex items-center justify-center text-slate-400 hover:text-rose-500"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Grocery List */}
            <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 space-y-3">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">Grocery List</h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!gName.trim()) return;
                  void addGroceryItem({ name: gName.trim(), category: 'Groceries', checked: false });
                  setGName('');
                }}
                className="flex gap-2"
              >
                <input
                  value={gName}
                  onChange={(e) => setGName(e.target.value)}
                  placeholder="Buy item"
                  className="flex-1 min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-xs text-slate-900 dark:text-slate-100"
                />
                <button type="submit" className="min-h-[40px] px-3 rounded-xl bg-indigo-600 text-white text-xs font-medium">Add</button>
              </form>
              <div className="space-y-1.5">
                {groceryItems.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-2">Grocery list is clear.</p>
                ) : (
                  groceryItems.map((g) => (
                    <div key={g.id} className="flex items-center justify-between gap-2 py-1.5">
                      <button onClick={() => void toggleGroceryChecked(g)} className="flex items-center gap-2 text-left min-w-0">
                        {g.checked ? <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" /> : <Circle className="w-4 h-4 text-slate-400 shrink-0" />}
                        <span className={`text-xs truncate ${g.checked ? 'line-through text-slate-400' : 'text-slate-900 dark:text-slate-100'}`}>{g.name}</span>
                      </button>
                      <button onClick={() => void deleteGroceryItem(g.id)} aria-label={`Delete ${g.name}`} className="min-h-[32px] min-w-[32px] flex items-center justify-center text-slate-400 hover:text-rose-500"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Meal Log */}
            <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 space-y-3">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">Meal Plan</h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!mTitle.trim()) return;
                  void addMeal({
                    title: mTitle.trim(),
                    mealType: mType,
                    date: today,
                    prepMinutes: Number(mPrep) || 20,
                  });
                  setMTitle('');
                }}
                className="space-y-2"
              >
                <input
                  value={mTitle}
                  onChange={(e) => setMTitle(e.target.value)}
                  placeholder="Meal name"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-xs text-slate-900 dark:text-slate-100"
                />
                <div className="flex gap-2">
                  <select
                    value={mType}
                    onChange={(e) => setMType(e.target.value as typeof mType)}
                    className="flex-1 min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="breakfast">Breakfast</option>
                    <option value="lunch">Lunch</option>
                    <option value="dinner">Dinner</option>
                    <option value="snack">Snack</option>
                  </select>
                  <input
                    value={mPrep}
                    onChange={(e) => setMPrep(e.target.value)}
                    type="number"
                    className="w-16 min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs font-mono-num text-slate-900 dark:text-slate-100"
                  />
                  <button type="submit" className="min-h-[38px] px-3 rounded-xl bg-indigo-600 text-white text-xs font-medium">Log</button>
                </div>
              </form>
              <div className="space-y-2">
                {meals.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-2">No meals logged yet.</p>
                ) : (
                  meals.map((m) => (
                    <div key={m.id} className="flex items-center justify-between gap-2 py-1">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">{m.title}</p>
                        <p className="text-[11px] text-slate-500 capitalize">
                          {m.mealType} · {m.prepMinutes}m
                          {m.caloriesEstimate ? ` · ~${m.caloriesEstimate} kcal` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button onClick={() => void toggleMealFavorite(m)} aria-label={`Favorite ${m.title}`} className="min-h-[32px] min-w-[32px] flex items-center justify-center">
                          <Star className={`w-3.5 h-3.5 ${m.isFavorite ? 'fill-amber-400 text-amber-400' : 'text-slate-400'}`} />
                        </button>
                        <button onClick={() => void deleteMeal(m.id)} aria-label={`Delete ${m.title}`} className="min-h-[32px] min-w-[32px] flex items-center justify-center text-slate-400 hover:text-rose-500"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* PERSONAL CARE MODULE */}
      {activeModule === 'care' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!careTitle.trim()) return;
              void addCareRoutine({
                title: careTitle.trim(),
                period: carePeriod,
                category: careCat,
                stepsSummary: careSteps.trim(),
              });
              setCareTitle('');
              setCareSteps('');
            }}
            className="lg:col-span-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 space-y-3"
          >
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">Add care routine</h3>
            <input
              value={careTitle}
              onChange={(e) => setCareTitle(e.target.value)}
              placeholder="e.g., Evening wind-down & skincare"
              className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-sm text-slate-900 dark:text-slate-100"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={carePeriod}
                onChange={(e) => setCarePeriod(e.target.value as typeof carePeriod)}
                className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="morning">Morning</option>
                <option value="evening">Evening</option>
                <option value="weekly">Weekly</option>
              </select>
              <select
                value={careCat}
                onChange={(e) => setCareCat(e.target.value as typeof careCat)}
                className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="skincare">Skincare</option>
                <option value="haircare">Haircare</option>
                <option value="grooming">Grooming</option>
                <option value="hygiene">Hygiene</option>
                <option value="self-care">Self-care</option>
              </select>
            </div>
            <textarea
              value={careSteps}
              onChange={(e) => setCareSteps(e.target.value)}
              placeholder="Steps separated by · (e.g., Cleanse · Serum · Moisturizer)"
              rows={2}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] p-3 text-sm text-slate-900 dark:text-slate-100"
            />
            <button type="submit" className="w-full min-h-[42px] rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium">
              Save Routine
            </button>
          </form>

          <section className="lg:col-span-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 space-y-3">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Today&apos;s Personal Care ({careRoutines.length})
            </h3>
            {careRoutines.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Build calm morning, evening, or weekly skincare, haircare, and grooming checklists.
              </p>
            ) : (
              <div className="space-y-2.5">
                {careRoutines.map((r) => {
                  const done = r.completedDates.includes(today);
                  return (
                    <div
                      key={r.id}
                      className={`rounded-2xl border p-4 flex items-start justify-between gap-3 ${
                        done
                          ? 'border-emerald-500/40 bg-emerald-500/10'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <button
                        onClick={() => void toggleCareRoutineDate(r, today)}
                        className="flex items-start gap-3 text-left flex-1 min-w-0"
                      >
                        {done ? <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" /> : <Circle className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />}
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{r.title}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 capitalize mt-0.5">
                            {r.period} · {r.category}
                          </p>
                          {r.stepsSummary && (
                            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{r.stepsSummary}</p>
                          )}
                        </div>
                      </button>
                      <button onClick={() => void deleteCareRoutine(r.id)} className="text-slate-400 hover:text-rose-500 shrink-0">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* FINANCE MODULE */}
      {activeModule === 'finance' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Logged Spending</p>
              <p className="font-mono-num text-2xl font-semibold text-slate-900 dark:text-slate-100 mt-1">
                ${financeSummary.spent.toFixed(2)}
              </p>
              <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 mt-3 overflow-hidden">
                <div className={`h-full rounded-full ${budgetPct > 90 ? 'bg-rose-500' : 'bg-indigo-500'}`} style={{ width: `${budgetPct}%` }} />
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5 font-mono-num">{budgetPct}% of ${budget} budget</p>
            </div>
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Logged Savings</p>
              <p className="font-mono-num text-2xl font-semibold text-emerald-500 mt-1">
                ${financeSummary.saved.toFixed(2)}
              </p>
              <p className="text-[11px] text-slate-500 mt-2 tabular-nums">
                Savings rate {financeSummary.savingsRate}% · Recurring bills ${financeSummary.recurring.toFixed(2)}
              </p>
            </div>
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Remaining Budget</p>
              <p className="font-mono-num text-2xl font-semibold text-slate-900 dark:text-slate-100 mt-1">
                ${Math.max(0, budget - financeSummary.spent).toFixed(2)}
              </p>
              <p className="text-[11px] text-slate-500 mt-2">Update monthly target in Profile</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const amt = Number(eAmount);
                if (!eTitle.trim() || !Number.isFinite(amt) || amt <= 0) return;
                void addExpense({
                  title: eTitle.trim(),
                  amount: amt,
                  category: eCat,
                  entryType: eType,
                  date: today,
                });
                setETitle('');
                setEAmount('');
              }}
              className="lg:col-span-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 space-y-3"
            >
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">Log entry</h3>
              <input
                value={eTitle}
                onChange={(e) => setETitle(e.target.value)}
                placeholder="e.g., Groceries, Cloud subscription, Emergency fund"
                className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-sm text-slate-900 dark:text-slate-100"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  step="0.01"
                  value={eAmount}
                  onChange={(e) => setEAmount(e.target.value)}
                  placeholder="Amount"
                  className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2.5 text-xs font-mono-num text-slate-900 dark:text-slate-100"
                />
                <select
                  value={eCat}
                  onChange={(e) => setECat(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option>Food</option>
                  <option>Housing</option>
                  <option>Transport</option>
                  <option>Learning</option>
                  <option>Health</option>
                  <option>Software</option>
                  <option>Lifestyle</option>
                </select>
                <select
                  value={eType}
                  onChange={(e) => setEType(e.target.value as typeof eType)}
                  className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="expense">Expense</option>
                  <option value="subscription">Subscription</option>
                  <option value="bill">Bill</option>
                  <option value="savings">Savings</option>
                </select>
              </div>
              <button type="submit" className="w-full min-h-[42px] rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium">
                Save Financial Entry
              </button>
            </form>

            <div className="lg:col-span-7 space-y-5">
              {financeSummary.pie.length > 0 && (
                <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5">
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
                    Spending by Category
                  </h3>
                  <div className="grid sm:grid-cols-2 gap-4 items-center">
                    <div className="h-44">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie data={financeSummary.pie} dataKey="value" nameKey="name" innerRadius={40} outerRadius={68} paddingAngle={3}>
                            {financeSummary.pie.map((_, idx) => (
                              <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={tooltipStyle} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <ul className="space-y-2 text-xs">
                      {financeSummary.pie.map((cat, idx) => (
                        <li key={cat.name} className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-2 text-slate-700 dark:text-slate-300 truncate">
                            <span
                              className="w-2.5 h-2.5 rounded-sm shrink-0"
                              style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                            />
                            {cat.name}
                          </span>
                          <span className="font-mono-num font-medium text-slate-900 dark:text-slate-100">
                            ${cat.value.toFixed(2)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </section>
              )}

              <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
                  Entries ({expenses.length})
                </h3>
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {expenses.map((ex) => (
                    <div key={ex.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{ex.title}</p>
                        <p className="text-xs text-slate-500 capitalize">
                          {ex.category} · {ex.entryType} · <span className="font-mono-num">{ex.date}</span>
                          {ex.isDemo ? ' · Sample' : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`font-mono-num text-sm font-semibold ${ex.entryType === 'savings' ? 'text-emerald-500' : 'text-slate-900 dark:text-slate-100'}`}>
                          {ex.entryType === 'savings' ? '+' : '-'}${ex.amount.toFixed(2)}
                        </span>
                        <button onClick={() => void deleteExpense(ex.id)} aria-label={`Delete ${ex.title}`} className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-rose-500"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>
        </div>
      )}

      {/* PERSONAL LIFE & JOURNAL MODULE */}
      {activeModule === 'personal' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 space-y-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!jTitle.trim() || !jContent.trim()) return;
                void addJournalEntry({
                  title: jTitle.trim(),
                  content: jContent.trim(),
                  entryType: jType,
                  mood: jMood,
                  date: today,
                });
                setJTitle('');
                setJContent('');
              }}
              className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 space-y-3"
            >
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Journal & Gratitude Reflection
              </h3>
              <input
                value={jTitle}
                onChange={(e) => setJTitle(e.target.value)}
                placeholder="Headline for today's reflection"
                className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-sm text-slate-900 dark:text-slate-100"
              />
              <textarea
                value={jContent}
                onChange={(e) => setJContent(e.target.value)}
                placeholder="What went well, what are you grateful for, or how is work-life balance feeling?"
                rows={3}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] p-3 text-sm text-slate-900 dark:text-slate-100"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={jType}
                  onChange={(e) => setJType(e.target.value as typeof jType)}
                  className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="gratitude">Gratitude</option>
                  <option value="journal">Journal</option>
                  <option value="reflection">Work-life reflection</option>
                  <option value="hobby">Hobby note</option>
                  <option value="travel">Travel idea</option>
                </select>
                <select
                  value={jMood}
                  onChange={(e) => setJMood(e.target.value as typeof jMood)}
                  className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="grateful">Grateful</option>
                  <option value="calm">Calm</option>
                  <option value="focused">Focused</option>
                  <option value="energized">Energized</option>
                  <option value="tired">Tired</option>
                  <option value="stressed">Stressed</option>
                </select>
              </div>
              <button type="submit" className="w-full min-h-[42px] rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium">
                Save Entry
              </button>
            </form>

            {moodSummary.length > 0 && (
              <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 space-y-2.5">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Mood Trend Summary
                </h3>
                <div className="space-y-1.5">
                  {moodSummary.map(({ mood, count }) => {
                    const pct = Math.round((count / Math.max(1, journalEntries.length)) * 100);
                    return (
                      <div key={mood} className="flex items-center gap-3 text-xs">
                        <span className="w-20 capitalize text-slate-600 dark:text-slate-400">{mood}</span>
                        <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div className="h-full rounded-full bg-indigo-500" style={{ width: `${Math.max(6, pct)}%` }} />
                        </div>
                        <span className="font-mono-num text-slate-500 w-10 text-right">{count}</span>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            <div className="space-y-3">
              {journalEntries.length === 0 ? (
                <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                  No journal reflections yet. Write a quick gratitude note or daily check-in above.
                </div>
              ) : (
                journalEntries.map((j) => (
                  <article key={j.id} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs text-slate-500 capitalize">{j.entryType} · {j.mood} · <span className="font-mono-num">{j.date}</span></p>
                        <h4 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 mt-1">{j.title}</h4>
                      </div>
                      <button onClick={() => void deleteJournalEntry(j.id)} aria-label={`Delete ${j.title}`} className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-rose-500"><Trash2 className="w-4 h-4" /></button>
                    </div>
                    <p className="text-sm text-slate-700 dark:text-slate-300 mt-2 leading-relaxed whitespace-pre-wrap">{j.content}</p>
                  </article>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-6 space-y-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!evTitle.trim()) return;
                void addPersonalEvent({
                  title: evTitle.trim(),
                  person: evPerson.trim(),
                  eventType: evType,
                  date: evDate,
                });
                setEvTitle('');
                setEvPerson('');
              }}
              className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 space-y-3"
            >
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Birthdays & Important Dates
              </h3>
              <input
                value={evTitle}
                onChange={(e) => setEvTitle(e.target.value)}
                placeholder="e.g., Mom's birthday, Weekend hiking trip"
                className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-sm text-slate-900 dark:text-slate-100"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  value={evPerson}
                  onChange={(e) => setEvPerson(e.target.value)}
                  placeholder="Person"
                  className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2.5 text-xs text-slate-900 dark:text-slate-100"
                />
                <select
                  value={evType}
                  onChange={(e) => setEvType(e.target.value as typeof evType)}
                  className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="birthday">Birthday</option>
                  <option value="anniversary">Anniversary</option>
                  <option value="gathering">Gathering</option>
                  <option value="travel">Travel</option>
                  <option value="reminder">Reminder</option>
                </select>
                <input
                  type="date"
                  value={evDate}
                  onChange={(e) => setEvDate(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs font-mono-num text-slate-900 dark:text-slate-100"
                />
              </div>
              <button type="submit" className="w-full min-h-[42px] rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium">
                Save Date
              </button>
            </form>

            <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Upcoming Personal Events ({personalEvents.length})
              </h3>
              {personalEvents.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Keep track of family birthdays, anniversaries, hobbies, and trips.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {personalEvents.map((ev) => (
                    <div key={ev.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{ev.title}</p>
                        <p className="text-xs text-slate-500 capitalize">
                          {ev.eventType}
                          {ev.person ? ` · ${ev.person}` : ''} · <span className="font-mono-num">{ev.date}</span>
                        </p>
                      </div>
                      <button onClick={() => void deletePersonalEvent(ev.id)} aria-label={`Delete ${ev.title}`} className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-rose-500"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
