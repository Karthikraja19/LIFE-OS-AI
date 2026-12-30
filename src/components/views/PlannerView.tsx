import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Circle,
  Lock,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useLifeOS } from '../../context/LifeOSContext';
import { offsetDateISO, todayISO, type Priority, type TaskItem } from '../../types/lifeos';

export const PlannerView: React.FC = () => {
  const {
    tasks,
    habits,
    goals,
    addTask,
    updateTask,
    deleteTask,
    addHabit,
    toggleHabitDate,
    deleteHabit,
  } = useLifeOS();

  const today = todayISO();
  const [selectedDate, setSelectedDate] = useState(today);
  const [viewMode, setViewMode] = useState<'day' | 'week' | 'month'>('day');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'completed'>('all');

  const [showTaskForm, setShowTaskForm] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskCategory, setTaskCategory] = useState('Career');
  const [taskPriority, setTaskPriority] = useState<Priority>('medium');
  const [taskDate, setTaskDate] = useState(today);
  const [taskStart, setTaskStart] = useState('');
  const [taskEnd, setTaskEnd] = useState('');
  const [taskRecurring, setTaskRecurring] = useState(false);
  const [taskConfirmed, setTaskConfirmed] = useState(false);
  const [taskGoalId, setTaskGoalId] = useState('');

  const [showHabitForm, setShowHabitForm] = useState(false);
  const [habitTitle, setHabitTitle] = useState('');
  const [habitCategory, setHabitCategory] = useState('Health');
  const [habitFreq, setHabitFreq] = useState<'daily' | 'weekdays' | 'weekly'>('daily');
  const [habitTime, setHabitTime] = useState('08:00');
  const [formError, setFormError] = useState<string | null>(null);

  const weekDates = useMemo(() => {
    const arr: Array<{ iso: string; day: string; num: string }> = [];
    for (let i = -2; i <= 4; i += 1) {
      const iso = offsetDateISO(i);
      const d = new Date(`${iso}T12:00:00`);
      arr.push({
        iso,
        day: d.toLocaleDateString('en-US', { weekday: 'short' }),
        num: String(d.getDate()),
      });
    }
    return arr;
  }, []);

  const filteredTasks = useMemo(() => {
    return tasks
      .filter((t) => {
        if (viewMode === 'day' && t.dueDate !== selectedDate) return false;
        if (viewMode === 'week') {
          const start = offsetDateISO(-1);
          const end = offsetDateISO(6);
          if (t.dueDate < start || t.dueDate > end) return false;
        }
        if (viewMode === 'month') {
          if (t.dueDate.slice(0, 7) !== selectedDate.slice(0, 7)) return false;
        }
        if (statusFilter === 'pending' && t.status === 'completed') return false;
        if (statusFilter === 'completed' && t.status !== 'completed') return false;
        return true;
      })
      .sort((a, b) => {
        const dateCmp = a.dueDate.localeCompare(b.dueDate);
        if (dateCmp !== 0) return dateCmp;
        return (a.startTime || '99:99').localeCompare(b.startTime || '99:99');
      });
  }, [selectedDate, statusFilter, tasks, viewMode]);

  const conflictIds = useMemo(() => {
    const set = new Set<string>();
    const byDate = new Map<string, TaskItem[]>();
    for (const t of filteredTasks) {
      if (!t.startTime || !t.endTime || t.status === 'completed') continue;
      const list = byDate.get(t.dueDate) || [];
      list.push(t);
      byDate.set(t.dueDate, list);
    }
    byDate.forEach((list) => {
      const sorted = [...list].sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
      for (let i = 0; i < sorted.length - 1; i += 1) {
        if ((sorted[i].endTime || '') > (sorted[i + 1].startTime || '')) {
          set.add(sorted[i].id);
          set.add(sorted[i + 1].id);
        }
      }
    });
    return set;
  }, [filteredTasks]);

  const resetTaskForm = () => {
    setEditingTaskId(null);
    setTaskTitle('');
    setTaskDesc('');
    setTaskCategory('Career');
    setTaskPriority('medium');
    setTaskDate(selectedDate);
    setTaskStart('');
    setTaskEnd('');
    setTaskRecurring(false);
    setTaskConfirmed(false);
    setTaskGoalId('');
    setFormError(null);
  };

  const openEditTask = (t: TaskItem) => {
    setEditingTaskId(t.id);
    setTaskTitle(t.title);
    setTaskDesc(t.description || '');
    setTaskCategory(t.category);
    setTaskPriority(t.priority);
    setTaskDate(t.dueDate);
    setTaskStart(t.startTime || '');
    setTaskEnd(t.endTime || '');
    setTaskRecurring(Boolean(t.isRecurring));
    setTaskConfirmed(Boolean(t.isConfirmedAppointment));
    setTaskGoalId(t.goalId || '');
    setFormError(null);
    setShowTaskForm(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) {
      setFormError('Please enter a task title.');
      return;
    }
    if (taskStart && taskEnd && taskEnd <= taskStart) {
      setFormError('End time must be after start time.');
      return;
    }
    if (editingTaskId) {
      await updateTask(editingTaskId, {
        title: taskTitle.trim(),
        description: taskDesc.trim(),
        category: taskCategory,
        priority: taskPriority,
        dueDate: taskDate,
        startTime: taskStart,
        endTime: taskEnd,
        isRecurring: taskRecurring,
        isConfirmedAppointment: taskConfirmed,
        goalId: taskGoalId,
      });
    } else {
      await addTask({
        title: taskTitle.trim(),
        description: taskDesc.trim(),
        category: taskCategory,
        priority: taskPriority,
        status: 'pending',
        dueDate: taskDate,
        startTime: taskStart,
        endTime: taskEnd,
        isRecurring: taskRecurring,
        recurrenceRule: taskRecurring ? 'Daily' : '',
        isConfirmedAppointment: taskConfirmed,
        goalId: taskGoalId,
      });
    }
    resetTaskForm();
    setShowTaskForm(false);
  };

  const handleAddHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!habitTitle.trim()) return;
    await addHabit({
      title: habitTitle.trim(),
      category: habitCategory,
      frequency: habitFreq,
      targetTime: habitTime,
    });
    setHabitTitle('');
    setShowHabitForm(false);
  };

  const last7Days = useMemo(
    () => Array.from({ length: 7 }, (_, i) => offsetDateISO(i - 6)),
    [],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Smart Planner
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Time-blocked schedules, recurring tasks, reminders, and daily habits
          </p>
        </div>

        <button
          onClick={() => {
            resetTaskForm();
            setShowTaskForm(true);
          }}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          New Task
        </button>
      </div>

      {/* View Mode & Status Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#161D2F]">
          {(['day', 'week', 'month'] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => setViewMode(mode)}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                viewMode === mode
                  ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#161D2F]">
          {(['all', 'pending', 'completed'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-white dark:bg-[#232D45] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Horizontal Date Scroller */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {weekDates.map((d) => {
          const active = d.iso === selectedDate;
          return (
            <button
              key={d.iso}
              onClick={() => {
                setSelectedDate(d.iso);
                setViewMode('day');
              }}
              className={`min-h-[60px] min-w-[54px] flex flex-col items-center justify-center rounded-2xl border transition-colors shrink-0 ${
                active
                  ? 'border-indigo-500 bg-indigo-600 text-white'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] text-slate-700 dark:text-slate-300 hover:border-indigo-500/40'
              }`}
            >
              <span className={`text-[11px] font-medium ${active ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'}`}>
                {d.day}
              </span>
              <span className="font-mono-num text-base font-semibold mt-0.5">{d.num}</span>
            </button>
          );
        })}
        <label className="min-h-[60px] flex items-center gap-2 px-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] text-xs text-slate-500 dark:text-slate-400 shrink-0 cursor-pointer">
          <CalendarDays className="w-4 h-4" />
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="bg-transparent text-xs font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none"
          />
        </label>
      </div>

      {/* Main Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Tasks List */}
        <section className="lg:col-span-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Schedule & Tasks
            </h2>
            <span className="font-mono-num text-xs text-slate-500 dark:text-slate-400">
              {filteredTasks.length} item{filteredTasks.length !== 1 ? 's' : ''}
            </span>
          </div>

          {filteredTasks.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No tasks scheduled for this view yet.
              </p>
              <button
                onClick={() => {
                  resetTaskForm();
                  setShowTaskForm(true);
                }}
                className="mt-4 min-h-[40px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                Add first task
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredTasks.map((t) => {
                const done = t.status === 'completed';
                const hasConflict = conflictIds.has(t.id);
                return (
                  <div key={t.id} className="py-3.5 flex items-start gap-3">
                    <button
                      onClick={() => void updateTask(t.id, { status: done ? 'pending' : 'completed' })}
                      className="min-h-[44px] min-w-[40px] -ml-1 flex items-center justify-center rounded-xl text-slate-400 hover:text-emerald-500 shrink-0"
                      aria-label={`Mark ${t.title} ${done ? 'pending' : 'complete'}`}
                    >
                      {done ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                      ) : (
                        <Circle className="w-5 h-5" />
                      )}
                    </button>

                    <button
                      onClick={() => openEditTask(t)}
                      className="flex-1 min-w-0 text-left pt-1.5"
                    >
                      <div className="flex items-center gap-2">
                        <p className={`text-sm font-medium truncate ${done ? 'line-through text-slate-400 dark:text-slate-500' : 'text-slate-900 dark:text-slate-100'}`}>
                          {t.title}
                        </p>
                        {t.isConfirmedAppointment && (
                          <Lock className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {t.startTime && (
                          <>
                            <span className="font-mono-num">
                              {t.startTime}
                              {t.endTime ? `–${t.endTime}` : ''}
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span className="font-mono-num">{t.dueDate}</span>
                        <span aria-hidden="true">·</span>
                        <span>{t.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{t.priority}</span>
                        {t.isRecurring && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Recurring</span>
                          </>
                        )}
                        {t.isDemo && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-600 dark:text-amber-400">Sample</span>
                          </>
                        )}
                      </div>
                      {hasConflict && (
                        <p className="mt-1 inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Time block overlaps another scheduled task
                        </p>
                      )}
                    </button>

                    <button
                      onClick={() => void deleteTask(t.id)}
                      aria-label={`Delete ${t.title}`}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-500 shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Habits Tracker */}
        <section className="lg:col-span-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                Recurring Habits
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Last 7 days consistency</p>
            </div>
            <button
              onClick={() => setShowHabitForm((v) => !v)}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Plus className="w-3.5 h-3.5" />
              Habit
            </button>
          </div>

          {showHabitForm && (
            <form onSubmit={(e) => void handleAddHabit(e)} className="mb-5 space-y-3 pb-5 border-b border-slate-100 dark:border-slate-800">
              <input
                type="text"
                value={habitTitle}
                onChange={(e) => setHabitTitle(e.target.value)}
                placeholder="e.g., 20 min mobility stretch"
                className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={habitCategory}
                  onChange={(e) => setHabitCategory(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option>Health</option>
                  <option>Fitness</option>
                  <option>Career</option>
                  <option>Nutrition</option>
                  <option>Personal care</option>
                  <option>Finance</option>
                </select>
                <select
                  value={habitFreq}
                  onChange={(e) => setHabitFreq(e.target.value as 'daily' | 'weekdays' | 'weekly')}
                  className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="daily">Daily</option>
                  <option value="weekdays">Weekdays</option>
                  <option value="weekly">Weekly</option>
                </select>
                <input
                  type="time"
                  value={habitTime}
                  onChange={(e) => setHabitTime(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs font-mono-num text-slate-900 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[40px] rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
              >
                Save Habit
              </button>
            </form>
          )}

          {habits.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No habits added yet. Start small with one daily anchor routine.
            </p>
          ) : (
            <div className="space-y-4">
              {habits.map((h) => (
                <div key={h.id} className="pb-4 border-b border-slate-100 dark:border-slate-800/70 last:border-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{h.title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {h.category} · {h.frequency} · <span className="font-mono-num">{h.streak}d streak</span>
                      </p>
                    </div>
                    <button
                      onClick={() => void deleteHabit(h.id)}
                      aria-label={`Delete habit ${h.title}`}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-7 gap-1.5">
                    {last7Days.map((iso) => {
                      const done = h.completedDates.includes(iso);
                      const label = new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { weekday: 'narrow' });
                      return (
                        <button
                          key={iso}
                          onClick={() => void toggleHabitDate(h, iso)}
                          className={`min-h-[38px] rounded-xl text-[11px] font-medium transition-colors ${
                            done
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                          title={iso}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Add / Edit Task Modal */}
      {showTaskForm && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
          <form
            onSubmit={(e) => void handleSaveTask(e)}
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                {editingTaskId ? 'Edit Task' : 'New Task or Time Block'}
              </h3>
              <button
                type="button"
                onClick={() => setShowTaskForm(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                {formError}
              </div>
            )}

            <input
              type="text"
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Task or appointment title"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <textarea
              value={taskDesc}
              onChange={(e) => setTaskDesc(e.target.value)}
              placeholder="Optional notes or details"
              rows={2}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] p-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-500 dark:text-slate-400">Category</label>
                <select
                  value={taskCategory}
                  onChange={(e) => setTaskCategory(e.target.value)}
                  className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option>Career</option>
                  <option>Education</option>
                  <option>Fitness</option>
                  <option>Health</option>
                  <option>Nutrition</option>
                  <option>Personal care</option>
                  <option>Finance</option>
                  <option>Relationships</option>
                  <option>Personal</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-500 dark:text-slate-400">Priority</label>
                <select
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value as Priority)}
                  className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-xs text-slate-500 dark:text-slate-400">Date</label>
                <input
                  type="date"
                  value={taskDate}
                  onChange={(e) => setTaskDate(e.target.value)}
                  className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs font-mono-num text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500 dark:text-slate-400">Start</label>
                <input
                  type="time"
                  value={taskStart}
                  onChange={(e) => setTaskStart(e.target.value)}
                  className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs font-mono-num text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500 dark:text-slate-400">End</label>
                <input
                  type="time"
                  value={taskEnd}
                  onChange={(e) => setTaskEnd(e.target.value)}
                  className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs font-mono-num text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {goals.length > 0 && (
              <div>
                <label className="text-xs text-slate-500 dark:text-slate-400">Link to Goal (optional)</label>
                <select
                  value={taskGoalId}
                  onChange={(e) => setTaskGoalId(e.target.value)}
                  className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="">None</option>
                  {goals.map((g) => (
                    <option key={g.id} value={g.id}>{g.title}</option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex flex-wrap gap-4 text-xs text-slate-700 dark:text-slate-300">
              <label className="inline-flex items-center gap-2 cursor-pointer min-h-[36px]">
                <input
                  type="checkbox"
                  checked={taskRecurring}
                  onChange={(e) => setTaskRecurring(e.target.checked)}
                  className="rounded border-slate-400"
                />
                Recurring task
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer min-h-[36px]">
                <input
                  type="checkbox"
                  checked={taskConfirmed}
                  onChange={(e) => setTaskConfirmed(e.target.checked)}
                  className="rounded border-slate-400"
                />
                Confirmed appointment (protected)
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowTaskForm(false)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium"
              >
                {editingTaskId ? 'Save Changes' : 'Create Task'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
