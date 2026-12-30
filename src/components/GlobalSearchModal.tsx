import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  Calendar,
  CheckSquare,
  Flame,
  Heart,
  MessageSquare,
  Search,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import type { LifeModule, NavTab } from '../types/lifeos';

interface SearchResult {
  id: string;
  kind: 'goal' | 'task' | 'habit' | 'career' | 'journal' | 'event' | 'memory' | 'conversation';
  title: string;
  subtitle: string;
  tab: NavTab;
  module?: LifeModule;
  conversationId?: string;
}

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (tab: NavTab, module?: LifeModule, opts?: { conversationId?: string }) => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({ open, onClose, onNavigate }) => {
  const {
    goals,
    tasks,
    habits,
    careerItems,
    journalEntries,
    personalEvents,
    memories,
    conversations,
  } = useLifeOS();

  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      const timer = setTimeout(() => inputRef.current?.focus(), 40);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const results = useMemo<SearchResult[]>(() => {
    const q = query.trim().toLowerCase();
    const all: SearchResult[] = [];

    for (const g of goals) {
      if (!q || `${g.title} ${g.category} ${g.description || ''}`.toLowerCase().includes(q)) {
        all.push({
          id: `g_${g.id}`,
          kind: 'goal',
          title: g.title,
          subtitle: `Goal · ${g.category} · ${g.progress}%`,
          tab: 'goals',
        });
      }
    }
    for (const t of tasks) {
      if (!q || `${t.title} ${t.category} ${t.description || ''} ${t.dueDate}`.toLowerCase().includes(q)) {
        all.push({
          id: `t_${t.id}`,
          kind: 'task',
          title: t.title,
          subtitle: `Task · ${t.dueDate}${t.startTime ? ` ${t.startTime}` : ''} · ${t.status}`,
          tab: 'planner',
        });
      }
    }
    for (const h of habits) {
      if (!q || `${h.title} ${h.category}`.toLowerCase().includes(q)) {
        all.push({
          id: `h_${h.id}`,
          kind: 'habit',
          title: h.title,
          subtitle: `Habit · ${h.frequency} · ${h.streak}d streak`,
          tab: 'planner',
        });
      }
    }
    for (const c of careerItems) {
      if (!q || `${c.title} ${c.itemType} ${c.notes || ''}`.toLowerCase().includes(q)) {
        all.push({
          id: `c_${c.id}`,
          kind: 'career',
          title: c.title,
          subtitle: `Career · ${c.itemType} · ${c.status}`,
          tab: 'mylife',
          module: 'career',
        });
      }
    }
    for (const j of journalEntries) {
      if (!q || `${j.title} ${j.content} ${j.mood || ''}`.toLowerCase().includes(q)) {
        all.push({
          id: `j_${j.id}`,
          kind: 'journal',
          title: j.title,
          subtitle: `Journal · ${j.date}${j.mood ? ` · ${j.mood}` : ''}`,
          tab: 'mylife',
          module: 'personal',
        });
      }
    }
    for (const ev of personalEvents) {
      if (!q || `${ev.title} ${ev.person || ''} ${ev.date}`.toLowerCase().includes(q)) {
        all.push({
          id: `e_${ev.id}`,
          kind: 'event',
          title: ev.title,
          subtitle: `Event · ${ev.date}${ev.person ? ` · ${ev.person}` : ''}`,
          tab: 'mylife',
          module: 'personal',
        });
      }
    }
    for (const m of memories) {
      if (!q || `${m.label} ${m.value} ${m.category}`.toLowerCase().includes(q)) {
        all.push({
          id: `m_${m.id}`,
          kind: 'memory',
          title: m.label,
          subtitle: `Memory · ${m.category} · ${m.value}`,
          tab: 'profile',
        });
      }
    }
    for (const conv of conversations) {
      if (!q || `${conv.title} ${conv.summary || ''}`.toLowerCase().includes(q)) {
        all.push({
          id: `conv_${conv.id}`,
          kind: 'conversation',
          title: conv.title,
          subtitle: conv.summary ? `Chat · ${conv.summary}` : 'AI Conversation',
          tab: 'assistant',
          conversationId: conv.id,
        });
      }
    }

    return all.slice(0, q ? 24 : 10);
  }, [query, goals, tasks, habits, careerItems, journalEntries, personalEvents, memories, conversations]);

  if (!open) return null;

  const iconFor = (kind: SearchResult['kind']) => {
    switch (kind) {
      case 'goal':
        return <Target className="w-4 h-4 text-sky-500" />;
      case 'task':
        return <CheckSquare className="w-4 h-4 text-emerald-500" />;
      case 'habit':
        return <Flame className="w-4 h-4 text-amber-500" />;
      case 'career':
        return <Briefcase className="w-4 h-4 text-indigo-500" />;
      case 'journal':
        return <Heart className="w-4 h-4 text-rose-500" />;
      case 'event':
        return <Calendar className="w-4 h-4 text-violet-500" />;
      case 'memory':
        return <Sparkles className="w-4 h-4 text-cyan-500" />;
      case 'conversation':
        return <MessageSquare className="w-4 h-4 text-slate-400" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 backdrop-blur-sm px-4 pt-16 sm:pt-24"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global search"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search goals, tasks, habits, career, notes, memories, chats..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
          {results.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No matching records found for “{query}”.
            </div>
          ) : (
            results.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.tab, item.module, item.conversationId ? { conversationId: item.conversationId } : undefined);
                  onClose();
                }}
                className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
              >
                <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                  {iconFor(item.kind)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {item.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {item.subtitle}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>

        <div className="px-4 py-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
          <span>{query.trim() ? `${results.length} matches` : 'Recent workspace items'}</span>
          <span>Esc to close · ⌘K / Ctrl+K</span>
        </div>
      </div>
    </div>
  );
};
