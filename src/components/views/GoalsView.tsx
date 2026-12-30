import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Compass,
  MessageSquare,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useLifeOS } from '../../context/LifeOSContext';
import { decomposeGoalWithAi, type GoalDecomposition } from '../../lib/api';
import {
  offsetDateISO,
  todayISO,
  type GoalCategory,
  type GoalItem,
  type GoalMilestone,
  type Priority,
} from '../../types/lifeos';

const CATEGORIES: GoalCategory[] = [
  'Career',
  'Education',
  'Fitness',
  'Health',
  'Finance',
  'Personal development',
  'Relationships',
  'Lifestyle',
  'Hobbies',
];

function ProgressRing({ progress }: { progress: number }) {
  const r = 20;
  const circ = 2 * Math.PI * r;
  const offset = circ - (Math.max(0, Math.min(100, progress)) / 100) * circ;
  return (
    <svg width="50" height="50" viewBox="0 0 50 50" className="shrink-0">
      <circle cx="25" cy="25" r={r} fill="none" stroke="currentColor" strokeWidth="4" className="text-slate-200 dark:text-slate-800" />
      <circle
        cx="25"
        cy="25"
        r={r}
        fill="none"
        stroke="url(#goalRing)"
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray={circ}
        strokeDashoffset={offset}
        transform="rotate(-90 25 25)"
      />
      <defs>
        <linearGradient id="goalRing" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#6366F1" />
          <stop offset="100%" stopColor="#A855F7" />
        </linearGradient>
      </defs>
      <text
        x="25"
        y="29"
        textAnchor="middle"
        className="fill-slate-900 dark:fill-slate-100 text-[11px] font-semibold font-mono"
      >
        {progress}%
      </text>
    </svg>
  );
}

function computePacePercent(startDate?: string, targetDate?: string): number | null {
  if (!startDate || !targetDate || targetDate <= startDate) return null;
  const start = new Date(`${startDate}T12:00:00`).getTime();
  const end = new Date(`${targetDate}T12:00:00`).getTime();
  const now = new Date().getTime();
  if (now <= start) return 0;
  if (now >= end) return 100;
  return Math.round(((now - start) / (end - start)) * 100);
}

export const GoalsView: React.FC<{ onAskAi?: (prefill: string) => void }> = ({ onAskAi }) => {
  const { goals, tasks, addGoal, updateGoal, deleteGoal, addTask, buildAiContext } = useLifeOS();
  const [catFilter, setCatFilter] = useState<'All' | GoalCategory>('All');
  const [showModal, setShowModal] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [category, setCategory] = useState<GoalCategory>('Career');
  const [priority, setPriority] = useState<Priority>('high');
  const [status, setStatus] = useState<GoalItem['status']>('active');
  const [targetDate, setTargetDate] = useState(offsetDateISO(90));
  const [reviewFreq, setReviewFreq] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [milestones, setMilestones] = useState<GoalMilestone[]>([]);
  const [draftMilestone, setDraftMilestone] = useState('');

  const [aiPlan, setAiPlan] = useState<GoalDecomposition | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [saveTasksToo, setSaveTasksToo] = useState(true);

  const filtered = useMemo(
    () => (catFilter === 'All' ? goals : goals.filter((g) => g.category === catFilter)),
    [catFilter, goals],
  );

  const handleToggleMilestone = async (goal: GoalItem, idx: number) => {
    const nextMs = goal.milestones.map((m, i) => (i === idx ? { ...m, done: !m.done } : m));
    const doneCount = nextMs.filter((m) => m.done).length;
    const progress = nextMs.length > 0 ? Math.round((doneCount / nextMs.length) * 100) : goal.progress;
    await updateGoal(goal.id, {
      milestones: nextMs,
      progress,
      status: progress === 100 ? 'completed' : 'active',
    });
  };

  const handleDecompose = async () => {
    if (!title.trim()) {
      setAiError('Enter a goal title first so the AI can build milestones.');
      return;
    }
    setAiLoading(true);
    setAiError(null);
    try {
      const plan = await decomposeGoalWithAi({
        title: title.trim(),
        description: desc.trim(),
        category,
        targetDate,
        context: buildAiContext(),
      });
      setAiPlan(plan);
      setMilestones(plan.milestones.slice(0, 12));
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate goal roadmap.');
    } finally {
      setAiLoading(false);
    }
  };

  const resetModal = () => {
    setEditingGoalId(null);
    setTitle('');
    setDesc('');
    setCategory('Career');
    setPriority('high');
    setStatus('active');
    setTargetDate(offsetDateISO(90));
    setReviewFreq('weekly');
    setMilestones([]);
    setDraftMilestone('');
    setAiPlan(null);
    setAiError(null);
  };

  const openEditGoal = (g: GoalItem) => {
    setEditingGoalId(g.id);
    setTitle(g.title);
    setDesc(g.description || '');
    setCategory(g.category);
    setPriority(g.priority);
    setStatus(g.status);
    setTargetDate(g.targetDate || offsetDateISO(90));
    setReviewFreq(g.reviewFrequency || 'weekly');
    setMilestones(g.milestones ? g.milestones.map((m) => ({ ...m })) : []);
    setDraftMilestone('');
    setAiPlan(null);
    setAiError(null);
    setShowModal(true);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setAiError('Please enter a goal title.');
      return;
    }

    const doneCount = milestones.filter((m) => m.done).length;
    const computedProgress = milestones.length > 0 ? Math.round((doneCount / milestones.length) * 100) : 0;

    if (editingGoalId) {
      await updateGoal(editingGoalId, {
        title: title.trim(),
        description: desc.trim(),
        category,
        targetDate,
        priority,
        status: computedProgress === 100 ? 'completed' : status,
        progress: computedProgress,
        reviewFrequency: reviewFreq,
        milestones,
      });
    } else {
      const goalId = await addGoal({
        title: title.trim(),
        description: desc.trim(),
        category,
        startDate: todayISO(),
        targetDate,
        priority,
        status,
        progress: computedProgress,
        reviewFrequency: reviewFreq,
        milestones,
      });

      if (saveTasksToo && aiPlan && aiPlan.dailyTasks.length > 0) {
        for (const dt of aiPlan.dailyTasks.slice(0, 3)) {
          await addTask({
            title: dt.title,
            description: `Daily action for goal: ${title.trim()}`,
            category,
            priority: dt.priority,
            status: 'pending',
            dueDate: todayISO(),
            startTime: dt.startTime || '',
            endTime: dt.endTime || '',
            goalId,
          });
        }
      }
    }

    resetModal();
    setShowModal(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Goals & Roadmaps
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Turn long-term ambitions into editable milestones, weekly objectives, and daily actions
          </p>
        </div>

        <button
          onClick={() => {
            resetModal();
            setShowModal(true);
          }}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          New Goal
        </button>
      </div>

      {/* Category Filter Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(['All', ...CATEGORIES] as const).map((c) => (
          <button
            key={c}
            onClick={() => setCatFilter(c)}
            className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              catFilter === c
                ? 'bg-indigo-600 text-white'
                : 'bg-white dark:bg-[#121826] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {/* Goal Cards */}
      {filtered.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-10 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            No goals found in this category yet.
          </p>
          <button
            onClick={() => setShowModal(true)}
            className="mt-4 min-h-[44px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium"
          >
            Create Goal with AI Plan
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((g) => {
            const linkedTasks = tasks.filter((t) => t.goalId === g.id);
            const linkedDone = linkedTasks.filter((t) => t.status === 'completed').length;
            const pacePct = computePacePercent(g.startDate, g.targetDate);
            const behindPace = pacePct !== null && g.progress + 15 < pacePct && g.status === 'active';
            return (
            <article
              key={g.id}
              className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 sm:p-6 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {g.category}
                      <span aria-hidden="true"> · </span>
                      <span className="capitalize">{g.priority} priority</span>
                      {g.targetDate ? ` · Due ${g.targetDate}` : ''}
                      {g.isDemo ? ' · Sample' : ''}
                    </p>
                    <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 mt-1 leading-snug">
                      {g.title}
                    </h2>
                    {g.description && (
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                        {g.description}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2 tabular-nums">
                      {linkedTasks.length > 0 ? `${linkedDone}/${linkedTasks.length} linked tasks done` : 'No linked tasks yet'}
                      {pacePct !== null && ` · Planned pace ${pacePct}%`}
                      {behindPace && (
                        <span className="text-amber-600 dark:text-amber-400"> · Slightly behind pace</span>
                      )}
                    </p>
                  </div>
                  <ProgressRing progress={g.progress} />
                </div>

                {g.milestones.length > 0 && (
                  <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Milestones</p>
                    {g.milestones.map((m, idx) => (
                      <button
                        key={idx}
                        onClick={() => void handleToggleMilestone(g, idx)}
                        className="w-full min-h-[38px] flex items-center gap-2.5 text-left rounded-xl px-2 -mx-2 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                      >
                        {m.done ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        ) : (
                          <Circle className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span className={`text-xs sm:text-sm flex-1 min-w-0 truncate ${m.done ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200'}`}>
                          {m.title}
                        </span>
                        {m.dueDate && (
                          <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                            {m.dueDate}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800/70">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 capitalize">
                  {g.status} · Review {g.reviewFrequency || 'weekly'}
                </span>
                <div className="flex items-center gap-1">
                  {onAskAi && (
                    <button
                      onClick={() =>
                        onAskAi(
                          `Review my goal "${g.title}" (${g.progress}% complete, target ${g.targetDate || 'open'}) and suggest the best next steps and daily tasks.`,
                        )
                      }
                      aria-label={`Ask AI about ${g.title}`}
                      className="min-h-[36px] px-2.5 inline-flex items-center gap-1 rounded-xl text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      AI
                    </button>
                  )}
                  <button
                    onClick={() => openEditGoal(g)}
                    aria-label={`Edit goal ${g.title}`}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:text-indigo-500"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => void deleteGoal(g.id)}
                    aria-label={`Delete goal ${g.title}`}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-500"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </article>
            );
          })}
        </div>
      )}

      {/* New Goal Modal with AI Goal Engine */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
          <form
            onSubmit={(e) => void handleSaveGoal(e)}
            className="w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-6 space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                {editingGoalId ? 'Edit Goal & Milestones' : 'Create Goal & Action Plan'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {aiError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                {aiError}
              </div>
            )}

            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Become a production AI/ML Engineer"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />

            <textarea
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="Context, motivation, or constraints"
              rows={2}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] p-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as GoalCategory)}
                className="min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-sm text-slate-900 dark:text-slate-100"
              >
                {CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
                className="min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="high">High priority</option>
                <option value="medium">Medium priority</option>
                <option value="low">Low priority</option>
              </select>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2.5 text-xs font-mono-num text-slate-900 dark:text-slate-100 col-span-2 sm:col-span-1"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <select
                  value={reviewFreq}
                  onChange={(e) => setReviewFreq(e.target.value as 'daily' | 'weekly' | 'monthly')}
                  className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="daily">Daily review</option>
                  <option value="weekly">Weekly review</option>
                  <option value="monthly">Monthly review</option>
                </select>
                {editingGoalId && (
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as GoalItem['status'])}
                    className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="active">Active</option>
                    <option value="paused">Paused</option>
                    <option value="completed">Completed</option>
                  </select>
                )}
              </div>

              <button
                type="button"
                onClick={() => void handleDecompose()}
                disabled={aiLoading}
                className="min-h-[42px] inline-flex items-center gap-2 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-white text-xs font-medium transition-colors whitespace-nowrap"
              >
                <Compass className="w-4 h-4" />
                {aiLoading ? 'Generating plan...' : 'Generate AI Roadmap'}
              </button>
            </div>

            {aiPlan && (
              <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/5 p-4 space-y-2.5 text-xs">
                <p className="text-slate-800 dark:text-slate-200 leading-relaxed">{aiPlan.rationale}</p>
                {aiPlan.weeklyObjectives.length > 0 && (
                  <div>
                    <p className="font-semibold text-slate-600 dark:text-slate-300 mb-1">Weekly objectives</p>
                    <ul className="space-y-1 text-slate-600 dark:text-slate-400">
                      {aiPlan.weeklyObjectives.map((o, i) => (
                        <li key={i}>• {o}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {aiPlan.dailyTasks.length > 0 && (
                  <label className="inline-flex items-center gap-2 text-slate-800 dark:text-slate-200 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={saveTasksToo}
                      onChange={(e) => setSaveTasksToo(e.target.checked)}
                    />
                    Also add {aiPlan.dailyTasks.length} starter daily tasks to Planner
                  </label>
                )}
              </div>
            )}

            {/* Editable Milestones */}
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Milestones ({milestones.length})
              </p>
              {milestones.map((m, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={m.title}
                    onChange={(e) =>
                      setMilestones((prev) =>
                        prev.map((item, idx) => (idx === i ? { ...item, title: e.target.value } : item)),
                      )
                    }
                    className="flex-1 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-xs text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setMilestones((prev) => prev.filter((_, idx) => idx !== i))}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={draftMilestone}
                  onChange={(e) => setDraftMilestone(e.target.value)}
                  placeholder="Add milestone manually"
                  className="flex-1 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!draftMilestone.trim()) return;
                    setMilestones((prev) => [
                      ...prev,
                      { title: draftMilestone.trim(), dueDate: targetDate, done: false },
                    ]);
                    setDraftMilestone('');
                  }}
                  className="min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Add
                </button>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium"
              >
                {editingGoalId ? 'Save Changes' : 'Save Goal'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
