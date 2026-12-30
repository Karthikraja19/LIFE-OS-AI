import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  MessageSquarePlus,
  Send,
  X,
} from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { useLifeOS } from '../../context/LifeOSContext';
import { db } from '../../lib/firebase';
import { sendAiChat } from '../../lib/api';
import { LIFE_ASSETS, type AiMessageItem } from '../../types/lifeos';

const SUGGESTED_COMMANDS = [
  'Plan my day.',
  'Create a six-month AI learning roadmap.',
  'Schedule workouts three days per week.',
  'What should I cook tonight?',
  'Show my unfinished tasks.',
  'How am I progressing toward my goals?',
];

export const AssistantView: React.FC<{ prefill?: string; onClearPrefill?: () => void }> = ({
  prefill,
  onClearPrefill,
}) => {
  const {
    user,
    conversations,
    createConversation,
    addMessage,
    updateMessageActionStatus,
    applyProposedActions,
    buildAiContext,
  } = useLifeOS();

  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiMessageItem[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (prefill) {
      setInput(prefill);
      onClearPrefill?.();
    }
  }, [prefill, onClearPrefill]);

  useEffect(() => {
    if (!activeConvId && conversations.length > 0) {
      setActiveConvId(conversations[0].id);
    }
  }, [activeConvId, conversations]);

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

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const handleSend = async (promptOverride?: string) => {
    const text = (promptOverride ?? input).trim();
    if (!text || sending) return;
    setError(null);
    setSending(true);
    setInput('');

    try {
      let convId = activeConvId;
      if (!convId) {
        convId = await createConversation(text.slice(0, 60));
        setActiveConvId(convId);
      }

      const history = messages.slice(-8).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      await addMessage(convId, {
        role: 'user',
        content: text,
        agents: [],
        proposedActions: [],
        actionsStatus: 'none',
      });

      const response = await sendAiChat({
        message: text,
        history,
        context: buildAiContext(),
      });

      await addMessage(convId, {
        role: 'assistant',
        content: response.reply,
        agents: response.agents,
        proposedActions: response.proposedActions,
        actionsStatus: response.proposedActions.length > 0 ? 'pending' : 'none',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach the AI coordinator.');
    } finally {
      setSending(false);
    }
  };

  const handleApprove = async (msg: AiMessageItem) => {
    if (!activeConvId || !msg.proposedActions?.length) return;
    setActionBusyId(msg.id);
    try {
      const count = await applyProposedActions(msg.proposedActions);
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
    setActiveConvId(id);
    setMessages([]);
  };

  return (
    <div className="flex flex-col h-[calc(100vh-148px)] md:h-[calc(100vh-96px)] rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={LIFE_ASSETS.appIcon}
            alt="Life Coordinator"
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-xl object-cover shrink-0"
          />
          <div className="min-w-0">
            <h1 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              Life Coordinator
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
          New chat
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
        {messages.length === 0 && !sending && (
          <div className="max-w-xl mx-auto py-6 text-center">
            <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
              How can I help organize your life today?
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
              I read your real goals, schedule, habits, career profile, pantry, and memories. Any changes I suggest require your explicit approval.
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

        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
            >
              {!isUser && msg.agents && msg.agents.length > 0 && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-1 px-1">
                  {msg.agents.join(' · ')}
                </p>
              )}

              <div
                className={`max-w-[90%] sm:max-w-[78%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  isUser
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-[#1A2235] text-slate-900 dark:text-slate-100'
                }`}
              >
                {msg.content}
              </div>

              {/* Proposed Actions Approval Panel */}
              {!isUser && msg.proposedActions && msg.proposedActions.length > 0 && (
                <div className="mt-2.5 max-w-[95%] sm:max-w-[78%] w-full rounded-2xl border border-indigo-500/35 bg-indigo-500/5 dark:bg-indigo-950/25 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                      Proposed actions ({msg.proposedActions.length})
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                      {msg.actionsStatus === 'pending' ? 'Awaiting approval' : msg.actionsStatus}
                    </span>
                  </div>

                  <ul className="space-y-1.5 text-xs text-slate-800 dark:text-slate-200">
                    {msg.proposedActions.map((act, idx) => (
                      <li key={act.id || idx} className="flex items-start gap-2">
                        <span className="text-slate-500 dark:text-slate-400 font-mono-num shrink-0">
                          {idx + 1}.
                        </span>
                        <span>{act.label}</span>
                      </li>
                    ))}
                  </ul>

                  {msg.actionsStatus === 'pending' && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        onClick={() => void handleApprove(msg)}
                        disabled={actionBusyId === msg.id}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-medium transition-colors"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Approve & Save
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
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300"
          >
            {error}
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
  );
};
