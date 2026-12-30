import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Circle,
  Dumbbell,
  MessageSquare,
  Plus,
  RefreshCw,
  Target,
  UtensilsCrossed,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLifeOS } from '../../context/LifeOSContext';
import { fetchDailyBriefing } from '../../lib/api';
import {
  LIFE_ASSETS,
  offsetDateISO,
  todayISO,
  type DailyBriefing,
  type LifeModule,
  type NavTab,
  type TaskItem,
} from '../../types/lifeos';

interface HomeViewProps {
  onNavigate: (tab: NavTab, module?: LifeModule) => void;
  onAskAi: (prefill?: string) => void;
}

function detectConflicts(tasks: TaskItem[]): Array<[TaskItem, TaskItem]> {
  const timed = tasks
    .filter((t) => t.startTime && t.endTime && t.status !== 'completed')
    .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
  const pairs: Array<[TaskItem, TaskItem]> = [];
  for (let i = 0; i < timed.length - 1; i += 1) {
    const cur = timed[i];
    const next = timed[i + 1];
    if ((cur.endTime || '') > (next.startTime || '')) {
      pairs.push([cur, next]);
    }
  }
  return pairs;
}

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

export const HomeView: React.FC<HomeViewProps> = ({ onNavigate, onAskAi }) => {
  const {
    profile,
    goals,
    tasks,
    habits,
    careerItems,
    workouts,
    meals,
    careRoutines,
    expenses,
    journalEntries,
    personalEvents,
    theme,
    updateTask,
    toggleTaskCompletion,
    toggleHabitDate,
    loadSampleData,
    buildAiContext,
  } = useLifeOS();

  const today = todayISO();
  const [briefing, setBriefing] = useState<DailyBriefing | null>(null);
  const [briefingLoading, setBriefingLoading] = useState(false);
  const [briefingError, setBriefingError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const todayTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.dueDate === today)
        .sort((a, b) => (a.startTime || '99:99').localeCompare(b.startTime || '99:99')),
    [tasks, today],
  );

  const pendingTop3 = useMemo(() => {
    const rank = { high: 0, medium: 1, low: 2 };
    return [...tasks]
      .filter((t) => t.status !== 'completed')
      .sort((a, b) => rank[a.priority] - rank[b.priority] || a.dueDate.localeCompare(b.dueDate))
      .slice(0, 3);
  }, [tasks]);

  const conflicts = useMemo(() => detectConflicts(todayTasks), [todayTasks]);

  const isWorkspaceEmpty =
    goals.length === 0 && tasks.length === 0 && habits.length === 0 && careerItems.length === 0;

  const balanceData = useMemo(() => {
    const careerScore = Math.min(100, careerItems.length * 25 + goals.filter((g) => g.category === 'Career').length * 20);
    const fitnessScore = Math.min(100, workouts.length * 25 + habits.filter((h) => h.category === 'Fitness' || h.category === 'Health').length * 20);
    const nutritionScore = Math.min(100, meals.length * 25);
    const careScore = Math.min(
      100,
      careRoutines.reduce((acc, r) => acc + (r.completedDates.includes(today) ? 50 : 25), 0),
    );
    const financeScore = Math.min(100, expenses.length * 20);
    const personalScore = Math.min(100, (journalEntries.length + personalEvents.length) * 25);
    const learningScore = Math.min(
      100,
      Math.round(
        goals.filter((g) => g.category === 'Education' || g.category === 'Career').reduce((s, g) => s + g.progress, 0) /
          Math.max(1, goals.filter((g) => g.category === 'Education' || g.category === 'Career').length),
      ),
    );

    return [
      { domain: 'Career', score: careerScore },
      { domain: 'Fitness', score: fitnessScore },
      { domain: 'Nutrition', score: nutritionScore },
      { domain: 'Care', score: careScore },
      { domain: 'Finance', score: financeScore },
      { domain: 'Life', score: personalScore },
      { domain: 'Learning', score: learningScore },
    ];
  }, [careRoutines, careerItems, expenses, goals, habits, journalEntries, meals, personalEvents, today, workouts]);

  const completedTodayCount = todayTasks.filter((t) => t.status === 'completed').length;
  const overdueCount = tasks.filter((t) => t.status !== 'completed' && t.dueDate < today).length;
  const habitsDoneToday = habits.filter((h) => h.completedDates.includes(today)).length;
  const upcomingEvents = useMemo(() => {
    const soon = offsetDateISO(7);
    return personalEvents
      .filter((e) => e.date >= today && e.date <= soon)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 2);
  }, [personalEvents, today]);
  const latestMood = useMemo(() => {
    const sorted = [...journalEntries]
      .filter((j) => j.mood)
      .sort((a, b) => b.date.localeCompare(a.date));
    return sorted[0]?.mood || null;
  }, [journalEntries]);
  const avgGoalProgress =
    goals.length > 0
      ? Math.round(goals.reduce((sum, g) => sum + g.progress, 0) / goals.length)
      : 0;

  const formattedDate = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(new Date());

  const handleGenerateBriefing = async () => {
    setBriefingLoading(true);
    setBriefingError(null);
    try {
      const data = await fetchDailyBriefing(buildAiContext());
      setBriefing(data);
    } catch (err) {
      setBriefingError(err instanceof Error ? err.message : 'Unable to generate daily briefing.');
    } finally {
      setBriefingLoading(false);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await loadSampleData();
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Atmospheric Hero Greeting Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-[#0B1020] text-white border border-slate-800/60">
        <img
          src={LIFE_ASSETS.heroBanner}
          alt="Calm twilight horizon"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-80"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F1A]/95 via-[#0B0F1A]/65 to-[#0B0F1A]/40" />
        <div className="relative z-10 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div>
            <p className="text-xs text-slate-300 font-medium">{formattedDate}</p>
            <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight mt-1.5 [text-wrap:balance]">
              {getGreeting()}, {profile?.displayName?.split(' ')[0] || 'there'}
            </h1>
            <p className="mt-2 text-sm text-slate-200/90 max-w-xl">
              {pendingTop3.length > 0
                ? `${pendingTop3.length} high-leverage priorities ready today. Stay focused on steady progress over perfection.`
                : 'Your day is open. Define a priority, decompose a goal, or ask your AI coordinator to draft a plan.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm">
            <div>
              <div className="font-mono-num text-xl font-semibold text-white">
                {completedTodayCount}/{todayTasks.length}
              </div>
              <div className="text-slate-300 text-xs">Tasks today</div>
            </div>
            <div className="h-8 w-px bg-white/15" aria-hidden="true" />
            <div>
              <div className="font-mono-num text-xl font-semibold text-white">
                {habitsDoneToday}/{habits.length}
              </div>
              <div className="text-slate-300 text-xs">Habits done</div>
            </div>
            <div className="h-8 w-px bg-white/15" aria-hidden="true" />
            <div>
              <div className="font-mono-num text-xl font-semibold text-white">{avgGoalProgress}%</div>
              <div className="text-slate-300 text-xs">Goal pace</div>
            </div>
            {(overdueCount > 0 || upcomingEvents.length > 0 || latestMood) && (
              <>
                <div className="h-8 w-px bg-white/15 hidden sm:block" aria-hidden="true" />
                <div className="text-xs text-slate-200/90 space-y-0.5">
                  {overdueCount > 0 && (
                    <button
                      type="button"
                      onClick={() => onAskAi(`Help me triage my ${overdueCount} overdue tasks and reschedule them realistically.`)}
                      className="block text-amber-300 hover:underline font-medium"
                    >
                      {overdueCount} overdue · ask AI to reschedule
                    </button>
                  )}
                  {upcomingEvents.length > 0 && (
                    <p className="text-slate-300">
                      Soon: {upcomingEvents[0].title} ({upcomingEvents[0].date.slice(5)})
                    </p>
                  )}
                  {latestMood && (
                    <p className="text-slate-300 capitalize">Latest mood: {latestMood}</p>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Optional Demo Data Onboarding */}
      {isWorkspaceEmpty && (
        <section className="rounded-2xl border border-indigo-500/30 bg-indigo-500/5 dark:bg-indigo-950/25 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Start with a clean slate or explore sample data
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
              You can load clearly labeled sample goals, tasks, habits, and pantry items to test every module, then remove them anytime in Profile.
            </p>
          </div>
          <button
            onClick={() => void handleSeed()}
            disabled={seeding}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-sm font-medium whitespace-nowrap shrink-0 transition-colors"
          >
            {seeding ? 'Loading...' : 'Load Sample Workspace'}
          </button>
        </section>
      )}

      {/* Quick Actions Row */}
      <section className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
        <button
          onClick={() => onNavigate('planner')}
          className="min-h-[48px] flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] hover:border-indigo-500/50 p-3 transition-colors"
        >
          <Plus className="w-4 h-4 text-indigo-500" />
          <span className="text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">Add task</span>
        </button>
        <button
          onClick={() => onNavigate('goals')}
          className="min-h-[48px] flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] hover:border-indigo-500/50 p-3 transition-colors"
        >
          <Target className="w-4 h-4 text-purple-500" />
          <span className="text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">Add goal</span>
        </button>
        <button
          onClick={() => onAskAi('Plan my day based on my current tasks, habits, and energy.')}
          className="min-h-[48px] flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] hover:border-indigo-500/50 p-3 transition-colors"
        >
          <CalendarClock className="w-4 h-4 text-indigo-400" />
          <span className="text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">Plan day</span>
        </button>
        <button
          onClick={() => onNavigate('mylife', 'fitness')}
          className="min-h-[48px] flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] hover:border-indigo-500/50 p-3 transition-colors"
        >
          <Dumbbell className="w-4 h-4 text-emerald-500" />
          <span className="text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">Workout</span>
        </button>
        <button
          onClick={() => onNavigate('mylife', 'nutrition')}
          className="min-h-[48px] flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] hover:border-indigo-500/50 p-3 transition-colors"
        >
          <UtensilsCrossed className="w-4 h-4 text-amber-500" />
          <span className="text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">Plan meal</span>
        </button>
        <button
          onClick={() => onAskAi('')}
          className="min-h-[48px] flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] hover:border-indigo-500/50 p-3 transition-colors"
        >
          <MessageSquare className="w-4 h-4 text-purple-400" />
          <span className="text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">Talk to AI</span>
        </button>
      </section>

      {/* Main 2-Column Command Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column */}
        <div className="lg:col-span-7 space-y-6">
          {/* AI Daily Briefing */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  AI Daily Briefing
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Synthesized from your live tasks, goals, and routines
                </p>
              </div>
              <button
                onClick={() => void handleGenerateBriefing()}
                disabled={briefingLoading}
                className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${briefingLoading ? 'animate-spin' : ''}`} />
                {briefing ? 'Refresh' : 'Generate Briefing'}
              </button>
            </div>

            {briefingError && (
              <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                {briefingError}
              </div>
            )}

            {briefing ? (
              <div className="mt-5 space-y-4">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                  {briefing.headline}
                </p>
                {briefing.conflicts.length > 0 && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-1">
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Schedule conflicts noticed
                    </div>
                    {briefing.conflicts.map((c, i) => (
                      <p key={i} className="text-xs text-amber-800 dark:text-amber-200">{c}</p>
                    ))}
                  </div>
                )}
                <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                  <div>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">Focus priorities</p>
                    <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                      {briefing.priorities.map((p, i) => (
                        <li key={i} className="leading-relaxed">• {p}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">Recommendations</p>
                    <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                      {briefing.suggestions.map((s, i) => (
                        <li key={i} className="leading-relaxed">• {s}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                Tap Generate Briefing to receive today&apos;s conflict check, top priorities, and personalized pacing recommendations.
              </p>
            )}
          </section>

          {/* Top 3 Priorities */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Top Priorities
              </h2>
              <button
                onClick={() => onNavigate('planner')}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
              >
                Open planner <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {pendingTop3.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                No pending priorities right now. Add a task in the Planner or ask AI to organize your day.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {pendingTop3.map((task) => (
                  <div key={task.id} className="py-3.5 flex items-start justify-between gap-3">
                    <button
                      onClick={() => void toggleTaskCompletion(task)}
                      aria-label={`Complete ${task.title}`}
                      className="min-h-[40px] min-w-[40px] -ml-2 flex items-center justify-center rounded-xl text-slate-400 hover:text-emerald-500 transition-colors shrink-0"
                    >
                      <Circle className="w-5 h-5" />
                    </button>
                    <div className="flex-1 min-w-0 pt-1">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {task.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        <span>{task.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{task.priority} priority</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">{task.dueDate}</span>
                        {task.isDemo && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-600 dark:text-amber-400">Sample</span>
                          </>
                        )}
                      </div>
                    </div>
                    <button
                      onClick={() => void updateTask(task.id, { dueDate: offsetDateISO(1) })}
                      className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 mt-1"
                    >
                      Tomorrow
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Today's Timeline Schedule */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Today&apos;s Schedule
              </h2>
              {conflicts.length > 0 && (
                <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                  {conflicts.length} overlap{conflicts.length > 1 ? 's' : ''}
                </span>
              )}
            </div>

            {todayTasks.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                No activities scheduled for today yet.
              </p>
            ) : (
              <div className="space-y-3">
                {todayTasks.map((t) => {
                  const done = t.status === 'completed';
                  return (
                    <div
                      key={t.id}
                      className="flex items-center gap-4 py-2.5 border-b border-slate-100 dark:border-slate-800/70 last:border-0"
                    >
                      <div className="w-16 shrink-0 text-right font-mono-num text-xs text-slate-500 dark:text-slate-400">
                        {t.startTime || 'Anytime'}
                      </div>
                      <button
                        onClick={() => void toggleTaskCompletion(t)}
                        className="shrink-0 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        aria-label={`Toggle ${t.title}`}
                      >
                        {done ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                        ) : (
                          <Circle className="w-5 h-5 text-indigo-400" />
                        )}
                      </button>
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-medium truncate ${done ? 'line-through text-slate-400 dark:text-slate-500' : 'text-slate-900 dark:text-slate-100'}`}>
                          {t.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {t.category}
                          {t.endTime ? ` · until ${t.endTime}` : ''}
                          {t.isConfirmedAppointment ? ' · Confirmed' : ''}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Column */}
        <div className="lg:col-span-5 space-y-6">
          {/* Life Balance Overview */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 sm:p-6">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Life Balance Overview
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-4">
              Activity coverage across your 7 core domains based on logged entries
            </p>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={balanceData} layout="vertical" margin={{ top: 0, right: 12, left: 4, bottom: 0 }}>
                  <XAxis type="number" domain={[0, 100]} hide />
                  <YAxis
                    type="category"
                    dataKey="domain"
                    width={64}
                    tick={{ fill: '#94A3B8', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(99, 102, 241, 0.08)' }}
                    contentStyle={{
                      backgroundColor: theme === 'dark' ? '#0F172A' : '#FFFFFF',
                      borderColor: theme === 'dark' ? '#334155' : '#E2E8F0',
                      borderRadius: '12px',
                      color: theme === 'dark' ? '#F8FAFC' : '#0F172A',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="score" fill="#6366F1" radius={[0, 8, 8, 0]} barSize={14} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Daily Habits Check-In */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Daily Habits
              </h2>
              <button
                onClick={() => onNavigate('planner')}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
              >
                Manage
              </button>
            </div>
            {habits.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No habits tracked yet. Add your first recurring routine in Planner.
              </p>
            ) : (
              <div className="space-y-2.5">
                {habits.slice(0, 5).map((h) => {
                  const done = h.completedDates.includes(today);
                  return (
                    <button
                      key={h.id}
                      onClick={() => void toggleHabitDate(h, today)}
                      className={`w-full min-h-[48px] flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 border transition-colors text-left ${
                        done
                          ? 'border-emerald-500/40 bg-emerald-500/10'
                          : 'border-slate-200 dark:border-slate-800 hover:border-indigo-500/40'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {done ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                        ) : (
                          <Circle className="w-5 h-5 text-slate-400 shrink-0" />
                        )}
                        <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {h.title}
                        </span>
                      </div>
                      <span className="font-mono-num text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                        {h.streak}d streak
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Active Goals Snapshot */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Active Goals
              </h2>
              <button
                onClick={() => onNavigate('goals')}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
              >
                View all
              </button>
            </div>
            {goals.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Create a goal to let the AI Goal Engine break it into weekly milestones.
              </p>
            ) : (
              <div className="space-y-4">
                {goals.slice(0, 3).map((g) => (
                  <div key={g.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {g.title}
                      </span>
                      <span className="font-mono-num text-xs text-slate-500 dark:text-slate-400 shrink-0">
                        {g.progress}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-purple-500 transition-all duration-300"
                        style={{ width: `${Math.max(4, g.progress)}%` }}
                      />
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {g.category}
                      {g.targetDate ? ` · Target ${g.targetDate}` : ''}
                      {g.isDemo ? ' · Sample' : ''}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
