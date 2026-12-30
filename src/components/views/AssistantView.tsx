import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  History,
  MessageSquarePlus,
  Pencil,
  RotateCcw,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { useLifeOS } from '../../context/LifeOSContext';
import { db } from '../../lib/firebase';
import { sendAiChat, summarizeConversation } from '../../lib/api';
import { FormattedMessage } from '../FormattedMessage';
import { LIFE_ASSETS, type AiMessageItem } from '../../types/lifeos';

const SUGGESTED_COMMANDS = [
  'Plan my day.',
  'Create a six-month AI learning roadmap.',
  'Schedule workouts three days per week.',
  'What should I cook tonight?',
  'Show my unfinished tasks.',
  'How am I progressing toward my goals?',
];

interface AssistantViewProps {
  prefill?: string;
  onClearPrefill?: () => void;
  selectedConversationId?: string | null;
  onSelectConversationId?: (id: string | null) => void;
}

export const AssistantView: React.FC<AssistantViewProps> = ({
  prefill,
  onClearPrefill,
  selectedConversationId,
  onSelectConversationId,
}) => {
  const {
    user,
    conversations,
    createConversation,
    updateConversation,
    deleteConversation,
    addMessage,
    updateMessageActionStatus,
    applyProposedActions,
    buildAiContext,
  } = useLifeOS();

  const [activeConvId, setActiveConvId] = useState<string | null>(selectedConversationId ?? null);
  const [messages, setMessages] = useState<AiMessageItem[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [lastMeta, setLastMeta] = useState<{ intent?: string; provider?: string } | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [selectedActionIds, setSelectedActionIds] = useState<Record<string, Set<string>>>({});
  const [toast, setToast] = useState<string | null>(null);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [threadSearch, setThreadSearch] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const scrollEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (selectedConversationId && selectedConversationId !== activeConvId) {
      setActiveConvId(selectedConversationId);
    }
  }, [selectedConversationId, activeConvId]);

  useEffect(() => {
    if (prefill) {
      setInput(prefill);
      onClearPrefill?.();
    }
  }, [prefill, onClearPrefill]);

  const sortedConversations = useMemo(() => {
    const q = threadSearch.trim().toLowerCase();
    return [...conversations]
      .sort((a, b) => {
        const ta = (a.updatedAt as { seconds?: number } | undefined)?.seconds ?? 0;
        const tb = (b.updatedAt as { seconds?: number } | undefined)?.seconds ?? 0;
        return tb - ta;
      })
      .filter((c) => !q || `${c.title} ${c.summary || ''}`.toLowerCase().includes(q));
  }, [conversations, threadSearch]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConvId) ?? null,
    [conversations, activeConvId],
  );

  useEffect(() => {
    if (!activeConvId && conversations.length > 0) {
      const next = conversations[0].id;
      setActiveConvId(next);
      onSelectConversationId?.(next);
    }
  }, [activeConvId, conversations, onSelectConversationId]);

  useEffect(() => {
    if (!user || !activeConvId) {
      setMessages([]);
      return;
    }
    const path = `users/${user.uid}/conversations/${activeConvId}/messages`;
    const q = query(collection(db, path), where('ownerId', '==', user.uid), limit(60));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as AiMessageItem)
          .sort((a, b) => {
            const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            return ta - tb;
          });
        setMessages(list);
      },
      (err) => {
        console.error('Messages listener error:', err);
      },
    );
    return unsub;
  }, [activeConvId, user]);

  // Initialize checkbox selection sets for pending action proposals
  useEffect(() => {
    setSelectedActionIds((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const m of messages) {
        if (m.actionsStatus === 'pending' && m.proposedActions?.length && !next[m.id]) {
          next[m.id] = new Set(m.proposedActions.map((a, idx) => a.id || `idx_${idx}`));
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [messages]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const selectConversation = (id: string) => {
    setActiveConvId(id);
    onSelectConversationId?.(id);
    setHistoryOpen(false);
    setLastMeta(null);
    setError(null);
  };

  const handleSend = async (promptOverride?: string) => {
    const text = (promptOverride ?? input).trim();
    if (!text || sending) return;
    setError(null);
    setLastFailedPrompt(null);
    setSending(true);
    setInput('');

    try {
      let convId = activeConvId;
      let convSummary = activeConversation?.summary || '';
      if (!convId) {
        convId = await createConversation(text.slice(0, 60));
        setActiveConvId(convId);
        onSelectConversationId?.(convId);
        convSummary = '';
      }

      const history = messages.slice(-8).map((m) => ({
        role: m.role,
        content: (m.content || '').slice(0, 6000),
      }));

      await addMessage(convId, {
        role: 'user',
        content: text,
        agents: [],
        proposedActions: [],
        actionsStatus: 'none',
      });

      const response = await sendAiChat({
        message: text.slice(0, 4000),
        history,
        conversationSummary: convSummary ? convSummary.slice(0, 1000) : undefined,
        context: buildAiContext(),
      });

      setLastMeta({ intent: response.intent, provider: response.provider });

      await addMessage(convId, {
        role: 'assistant',
        content: response.reply,
        agents: response.agents,
        proposedActions: response.proposedActions,
        actionsStatus: response.proposedActions.length > 0 ? 'pending' : 'none',
      });

      // Rolling conversation summary every 6 messages to keep context compact & sharp
      const updatedCount = messages.length + 2;
      if (updatedCount >= 6 && updatedCount % 6 === 0) {
        const recent = [
          ...messages.slice(-6).map((m) => ({ role: m.role, content: (m.content || '').slice(0, 6000) })),
          { role: 'user' as const, content: text.slice(0, 4000) },
          { role: 'assistant' as const, content: (response.reply || '').slice(0, 6000) },
        ].slice(-10);
        void summarizeConversation({
          previousSummary: convSummary ? convSummary.slice(0, 1000) : undefined,
          messages: recent,
        })
          .then(({ summary }) => {
            if (summary && convId) {
              return updateConversation(convId, { summary });
            }
            return undefined;
          })
          .catch(() => {
            // Non-blocking background summary
          });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach the AI coordinator.');
      setLastFailedPrompt(text);
    } finally {
      setSending(false);
    }
  };

  const toggleActionSelection = (msgId: string, actionKey: string) => {
    setSelectedActionIds((prev) => {
      const current = new Set(prev[msgId] ?? []);
      if (current.has(actionKey)) current.delete(actionKey);
      else current.add(actionKey);
      return { ...prev, [msgId]: current };
    });
  };

  const handleApprove = async (msg: AiMessageItem) => {
    if (!activeConvId || !msg.proposedActions?.length) return;
    const selected = selectedActionIds[msg.id];
    const approvedActions = msg.proposedActions.filter((a, idx) =>
      selected ? selected.has(a.id || `idx_${idx}`) : true,
    );
    if (approvedActions.length === 0) {
      setError('Select at least one proposed action, or tap Dismiss.');
      return;
    }

    setActionBusyId(msg.id);
    setError(null);
    try {
      const count = await applyProposedActions(approvedActions);
      await updateMessageActionStatus(activeConvId, msg.id, 'approved');
      setToast(`Saved ${count} approved item${count === 1 ? '' : 's'} to your workspace.`);
      setTimeout(() => setToast(null), 3500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save proposed actions.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleDismiss = async (msg: AiMessageItem) => {
    if (!activeConvId) return;
    setActionBusyId(msg.id);
    try {
      await updateMessageActionStatus(activeConvId, msg.id, 'dismissed');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleNewChat = async () => {
    const id = await createConversation('Life Coordinator session');
    selectConversation(id);
    setMessages([]);
  };

  const handleSaveRename = async (id: string) => {
    if (!renameDraft.trim()) {
      setRenamingId(null);
      return;
    }
    await updateConversation(id, { title: renameDraft.trim() });
    setRenamingId(null);
    setRenameDraft('');
  };

  const handleDeleteThread = async (id: string) => {
    await deleteConversation(id);
    if (activeConvId === id) {
      const remaining = conversations.filter((c) => c.id !== id);
      const nextId = remaining[0]?.id ?? null;
      setActiveConvId(nextId);
      onSelectConversationId?.(nextId);
      if (!nextId) setMessages([]);
    }
  };

  const renderThreadList = () => (
    <div className="flex flex-col h-full">
      <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Conversations
          </span>
          <button
            type="button"
            onClick={() => setHistoryOpen(false)}
            aria-label="Close history"
            className="lg:hidden w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={threadSearch}
            onChange={(e) => setThreadSearch(e.target.value)}
            placeholder="Search chats..."
            className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {sortedConversations.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 p-3 text-center">
            {threadSearch.trim() ? 'No matching chats.' : 'No saved chats yet.'}
          </p>
        ) : (
          sortedConversations.map((conv) => {
            const active = conv.id === activeConvId;
            return (
              <div
                key={conv.id}
                className={`group rounded-xl p-2.5 transition-colors ${
                  active
                    ? 'bg-indigo-600/10 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-200'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                }`}
              >
                {renamingId === conv.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSaveRename(conv.id);
                    }}
                    className="flex items-center gap-1"
                  >
                    <input
                      autoFocus
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      className="flex-1 min-w-0 h-7 px-2 rounded-lg border border-indigo-400 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      aria-label="Save title"
                      className="w-7 h-7 flex items-center justify-center text-emerald-500"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </form>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => selectConversation(conv.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="text-xs font-medium truncate">{conv.title}</p>
                      {conv.summary && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5 leading-snug">
                          {conv.summary}
                        </p>
                      )}
                    </button>
                    <div className="flex items-center gap-0.5 opacity-80 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity shrink-0">
                      <button
                        type="button"
                        aria-label={`Rename ${conv.title}`}
                        onClick={() => {
                          setRenamingId(conv.id);
                          setRenameDraft(conv.title);
                        }}
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-indigo-500"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${conv.title}`}
                        onClick={() => void handleDeleteThread(conv.id)}
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div className="relative flex h-[calc(100vh-148px)] md:h-[calc(100vh-96px)] rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] overflow-hidden">
      {/* Desktop Conversation Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 border-r border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0E1422] shrink-0">
        {renderThreadList()}
      </aside>

      {/* Mobile History Drawer */}
      {historyOpen && (
        <div
          className="lg:hidden absolute inset-0 z-30 flex bg-slate-950/50"
          onClick={() => setHistoryOpen(false)}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-72 max-w-[85%] h-full bg-white dark:bg-[#0E1422] border-r border-slate-200 dark:border-slate-800 shadow-2xl"
          >
            {renderThreadList()}
          </aside>
        </div>
      )}

      {/* Main Chat Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              aria-label="Open chat history"
              className="lg:hidden min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 shrink-0"
            >
              <History className="w-4 h-4" />
            </button>
            <img
              src={LIFE_ASSETS.appIcon}
              alt="Life Coordinator"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-cover shrink-0 hidden sm:block"
            />
            <div className="min-w-0">
              <h1 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                {activeConversation?.title || 'Life Coordinator'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Context-aware planning · Approval-first actions
              </p>
            </div>
          </div>

          <button
            onClick={() => void handleNewChat()}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 whitespace-nowrap"
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span className="hidden sm:inline">New chat</span>
          </button>
        </div>

        {/* Rolling Memory Summary Strip */}
        {activeConversation?.summary && (
          <div className="px-4 sm:px-5 py-2 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#0D1320] text-[11px] text-slate-600 dark:text-slate-400 truncate">
            <span className="font-medium text-slate-700 dark:text-slate-300">Thread summary: </span>
            {activeConversation.summary}
          </div>
        )}

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
          {messages.length === 0 && !sending && (
            <div className="max-w-xl mx-auto py-6 text-center">
              <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                How can I help organize your life today?
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
                I connect your goals, tasks, habits, career, nutrition, journal, events, and memories. Any action I suggest waits for your selection and approval.
              </p>
              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
                {SUGGESTED_COMMANDS.map((cmd) => (
                  <button
                    key={cmd}
                    onClick={() => void handleSend(cmd)}
                    className="min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F1A] hover:border-indigo-500/50 px-4 py-3 text-xs sm:text-sm text-slate-800 dark:text-slate-200 transition-colors"
                  >
                    {cmd}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg, msgIndex) => {
            const isUser = msg.role === 'user';
            const isLastAssistant = !isUser && msgIndex === messages.length - 1;
            const selectedSet = selectedActionIds[msg.id];
            const selectedCount = msg.proposedActions
              ? msg.proposedActions.filter((a, i) => (selectedSet ? selectedSet.has(a.id || `idx_${i}`) : true)).length
              : 0;

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                {!isUser && (msg.agents?.length || (isLastAssistant && lastMeta?.provider)) && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-1 px-1">
                    {msg.agents && msg.agents.length > 0 ? msg.agents.join(' · ') : 'Life Coordinator'}
                    {isLastAssistant && lastMeta?.provider === 'deterministic' ? ' · Instant lookup' : ''}
                  </p>
                )}

                <div
                  className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    isUser
                      ? 'bg-indigo-600 text-white whitespace-pre-wrap'
                      : 'bg-slate-100 dark:bg-[#1A2235] text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {isUser ? msg.content : <FormattedMessage content={msg.content} />}
                </div>

                {/* Proposed Actions Selective Approval Panel */}
                {!isUser && msg.proposedActions && msg.proposedActions.length > 0 && (
                  <div className="mt-2.5 max-w-[95%] sm:max-w-[82%] w-full rounded-2xl border border-indigo-500/35 bg-indigo-500/5 dark:bg-indigo-950/25 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                        Proposed actions ({msg.proposedActions.length})
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                        {msg.actionsStatus === 'pending'
                          ? `${selectedCount} selected`
                          : msg.actionsStatus}
                      </span>
                    </div>

                    <ul className="space-y-2 text-xs text-slate-800 dark:text-slate-200">
                      {msg.proposedActions.map((act, idx) => {
                        const key = act.id || `idx_${idx}`;
                        const checked = selectedSet ? selectedSet.has(key) : true;
                        const editable = msg.actionsStatus === 'pending';
                        return (
                          <li key={key}>
                            {editable ? (
                              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleActionSelection(msg.id, key)}
                                  className="mt-0.5 rounded border-slate-400 text-indigo-600 focus:ring-indigo-500"
                                />
                                <span>
                                  {act.label}
                                  <span className="text-slate-500 dark:text-slate-400">
                                    {' '}· {act.type.replace(/_/g, ' ')}
                                  </span>
                                </span>
                              </label>
                            ) : (
                              <div className="flex items-start gap-2">
                                <span className="text-slate-500 dark:text-slate-400 font-mono-num shrink-0">
                                  {idx + 1}.
                                </span>
                                <span>{act.label}</span>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>

                    {msg.actionsStatus === 'pending' && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          onClick={() => void handleApprove(msg)}
                          disabled={actionBusyId === msg.id || selectedCount === 0}
                          className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-medium transition-colors"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Approve selected ({selectedCount})
                        </button>
                        <button
                          onClick={() => void handleDismiss(msg)}
                          disabled={actionBusyId === msg.id}
                          className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <X className="w-3.5 h-3.5" />
                          Dismiss
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {sending && (
            <div className="flex items-start">
              <div className="rounded-2xl bg-slate-100 dark:bg-[#1A2235] px-4 py-3 text-sm text-slate-500 dark:text-slate-400">
                Coordinating across your workspace...
              </div>
            </div>
          )}

          {toast && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 text-center">
              {toast}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3"
            >
              <span>{error}</span>
              {lastFailedPrompt && (
                <button
                  type="button"
                  onClick={() => void handleSend(lastFailedPrompt)}
                  className="inline-flex items-center gap-1 font-medium underline whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  Retry
                </button>
              )}
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0 bg-slate-50/70 dark:bg-[#0E1422]"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask to plan your day, cook with pantry items, or build a roadmap..."
            className="flex-1 min-h-[44px] rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#121826] px-4 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            aria-label="Send message"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white transition-colors shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
