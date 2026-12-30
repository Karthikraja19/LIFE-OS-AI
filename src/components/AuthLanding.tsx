import React, { useState } from 'react';
import { ArrowRight, CalendarDays, Compass, ShieldCheck, Target } from 'lucide-react';
import { LIFE_ASSETS } from '../types/lifeos';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthLandingProps {
  onSignIn: () => Promise<void>;
  error: string | null;
}

export const AuthLanding: React.FC<AuthLandingProps> = ({ onSignIn, error }) => {
  const [busy, setBusy] = useState(false);

  const handleClick = async () => {
    setBusy(true);
    try {
      await onSignIn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B0F1A] text-slate-900 dark:text-slate-100 flex flex-col lg:grid lg:grid-cols-12">
      {/* Left Hero Visual */}
      <div className="relative lg:col-span-7 min-h-[280px] sm:min-h-[340px] lg:min-h-screen overflow-hidden bg-[#0B1020]">
        <img
          src={LIFE_ASSETS.heroBanner}
          alt="Calm architectural dusk sanctuary representing focus and clarity"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F1A] via-[#0B0F1A]/55 to-[#0B0F1A]/35 lg:bg-gradient-to-r lg:from-[#0B0F1A]/35 lg:via-[#0B0F1A]/45 lg:to-[#0B0F1A]" />
        <div className="relative z-10 h-full flex flex-col justify-between p-6 sm:p-10 lg:p-14">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src={LIFE_ASSETS.appIcon}
                alt="LIFE OS AI mark"
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-xl object-cover"
              />
              <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
                LIFE OS AI
              </span>
            </div>
            <PWAInstallButton compact />
          </div>

          <div className="max-w-xl pt-10 lg:pt-0">
            <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white leading-[1.1] [text-wrap:balance]">
              Your personal AI chief of staff for every domain of life.
            </h1>
            <p className="mt-4 text-sm sm:text-base text-slate-200/90 leading-relaxed max-w-lg">
              Unify daily planning, long-term goals, career growth, workouts, nutrition, personal care, finance, and reflection inside one calm, private mobile operating system.
            </p>
          </div>
        </div>
      </div>

      {/* Right Sign-In Column */}
      <div className="lg:col-span-5 flex flex-col justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md mx-auto">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Enter your command center
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Sign in with Google to keep your goals, schedules, routines, and AI memory privately synced across Android and desktop.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-sm text-rose-700 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          <button
            onClick={() => void handleClick()}
            disabled={busy}
            className="mt-6 w-full min-h-[48px] inline-flex items-center justify-center gap-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-medium text-sm transition-colors shadow-lg shadow-indigo-950/20"
          >
            {busy ? (
              <span>Connecting your workspace...</span>
            ) : (
              <>
                <span>Continue with Google</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          <div className="mt-10 pt-8 border-t border-slate-200 dark:border-slate-800/80 space-y-5">
            <div className="flex items-start gap-3.5">
              <CalendarDays className="w-5 h-5 text-indigo-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Adaptive daily planning</p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Time-blocked schedule with conflict awareness and approval-first AI adjustments.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5">
              <Target className="w-5 h-5 text-purple-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Connected goals & life modules</p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Career roadmap, fitness, pantry-based cooking, personal care, finance, and journal.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5">
              <Compass className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Gemini Life Coordinator</p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Grounded in your actual records — transparent, editable memory and zero hidden changes.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5">
              <ShieldCheck className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Private by default</p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Every record is isolated to your account with full JSON export and memory deletion.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
