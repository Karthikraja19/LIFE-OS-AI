import React, { useMemo } from 'react';
import {
  AlertTriangle,
  Bell,
  Calendar,
  Clock,
  Flame,
  Target,
  X,
} from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { offsetDateISO, todayISO, type LifeModule, type NavTab } from '../types/lifeos';

export interface NotificationAlert {
  id: string;
  severity: 'high' | 'medium' | 'info';
  title: string;
  detail: string;
  tab: NavTab;
  module?: LifeModule;
}

export function useWorkspaceAlerts(): NotificationAlert[] {
  const { goals, tasks, habits, personalEvents, profile } = useLifeOS();

  return useMemo(() => {
    if (profile?.notificationsEnabled === false) return [];
    const today = todayISO();
    const soon = offsetDateISO(7);
    const items: NotificationAlert[] = [];

    const overdue = tasks.filter((t) => t.status !== 'completed' && t.dueDate < today);
    if (overdue.length > 0) {
      items.push({
        id: 'overdue_tasks',
        severity: 'high',
        title: `${overdue.length} overdue ${overdue.length === 1 ? 'task' : 'tasks'}`,
        detail: overdue
          .slice(0, 2)
          .map((t) => t.title)
          .join(', ') + (overdue.length > 2 ? ` +${overdue.length - 2} more` : ''),
        tab: 'planner',
      });
    }

    // Time-block overlaps today
    const timedToday = tasks
      .filter((t) => t.status !== 'completed' && t.dueDate === today && t.startTime && t.endTime)
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
    for (let i = 0; i < timedToday.length - 1; i += 1) {
      const a = timedToday[i];
      const b = timedToday[i + 1];
      if ((a.endTime || '') > (b.startTime || '')) {
        items.push({
          id: `overlap_${a.id}_${b.id}`,
          severity: 'high',
          title: 'Schedule overlap today',
          detail: `${a.title} (${a.startTime}–${a.endTime}) overlaps ${b.title} (${b.startTime}–${b.endTime})`,
          tab: 'planner',
        });
      }
    }

    // Goals past targetDate and not completed
    for (const g of goals) {
      if (g.status === 'active' && g.targetDate && g.targetDate < today && g.progress < 100) {
        items.push({
          id: `goal_due_${g.id}`,
          severity: 'medium',
          title: `Goal past target date`,
          detail: `${g.title} · target ${g.targetDate} · ${g.progress}% complete`,
          tab: 'goals',
        });
      }
    }

    // Upcoming personal events in next 7 days
    const upcomingEvents = personalEvents
      .filter((e) => e.date >= today && e.date <= soon)
      .sort((a, b) => a.date.localeCompare(b.date));
    for (const ev of upcomingEvents) {
      items.push({
        id: `event_${ev.id}`,
        severity: 'info',
        title: ev.date === today ? `Today: ${ev.title}` : `Upcoming: ${ev.title}`,
        detail: `${ev.date}${ev.person ? ` · ${ev.person}` : ''} · ${ev.eventType}`,
        tab: 'mylife',
        module: 'personal',
      });
    }

    // Unfinished daily habits
    const openDailyHabits = habits.filter(
      (h) => h.frequency === 'daily' && !h.completedDates.includes(today),
    );
    if (openDailyHabits.length > 0) {
      items.push({
        id: 'habits_open',
        severity: 'info',
        title: `${openDailyHabits.length} daily ${openDailyHabits.length === 1 ? 'habit' : 'habits'} remaining`,
        detail: openDailyHabits
          .slice(0, 3)
          .map((h) => h.title)
          .join(', '),
        tab: 'planner',
      });
    }

    return items;
  }, [goals, tasks, habits, personalEvents, profile?.notificationsEnabled]);
}

interface NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (tab: NavTab, module?: LifeModule) => void;
}

export const NotificationsDrawer: React.FC<NotificationsDrawerProps> = ({
  open,
  onClose,
  onNavigate,
}) => {
  const { profile } = useLifeOS();
  const alerts = useWorkspaceAlerts();

  if (!open) return null;

  const iconFor = (id: string, severity: NotificationAlert['severity']) => {
    if (id.startsWith('overlap')) return <Clock className="w-4 h-4 text-rose-500" />;
    if (id.startsWith('goal_')) return <Target className="w-4 h-4 text-amber-500" />;
    if (id.startsWith('event_')) return <Calendar className="w-4 h-4 text-sky-500" />;
    if (id === 'habits_open') return <Flame className="w-4 h-4 text-emerald-500" />;
    return (
      <AlertTriangle
        className={`w-4 h-4 ${severity === 'high' ? 'text-rose-500' : 'text-amber-500'}`}
      />
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Notifications and reminders"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Bell className="w-4 h-4 text-sky-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Reminders & Alerts
            </h2>
            {alerts.length > 0 && (
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                · {alerts.length}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {profile?.notificationsEnabled === false ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-sm text-slate-500 dark:text-slate-400">
              Reminders are muted in Profile settings. Re-enable notifications to see overdue tasks, overlaps, and upcoming dates.
            </div>
          ) : alerts.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-6 text-center">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                All clear for now
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                No overdue tasks, schedule overlaps, or upcoming event alerts.
              </p>
            </div>
          ) : (
            alerts.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  onNavigate(a.tab, a.module);
                  onClose();
                }}
                className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-800 hover:border-sky-500/40 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 transition-colors flex items-start gap-3"
              >
                <div className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/70 flex items-center justify-center shrink-0 mt-0.5">
                  {iconFor(a.id, a.severity)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {a.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {a.detail}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      </aside>
    </div>
  );
};
