import React, { useEffect, useState } from 'react';
import {
  Download,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  Sun,
  Trash2,
} from 'lucide-react';
import { useLifeOS } from '../../context/LifeOSContext';
import { fetchWeeklyReview } from '../../lib/api';
import { PWAInstallButton } from '../PWAInstallButton';
import type { AiMemoryItem, WeeklyReview } from '../../types/lifeos';

export const ProfileView: React.FC = () => {
  const {
    user,
    profile,
    theme,
    toggleTheme,
    updateProfile,
    memories,
    addMemory,
    deleteMemory,
    exportAllData,
    clearDemoData,
    signOutUser,
    buildAiContext,
  } = useLifeOS();

  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [targetRole, setTargetRole] = useState(profile?.targetRole || '');
  const [currentSkills, setCurrentSkills] = useState(profile?.currentSkills || '');
  const [dietary, setDietary] = useState(profile?.dietaryPreferences || '');
  const [allergies, setAllergies] = useState(profile?.allergies || '');
  const [budget, setBudget] = useState(String(profile?.monthlyBudget ?? 2500));
  const [wakeTime, setWakeTime] = useState(profile?.wakeTime || '07:00');
  const [sleepTime, setSleepTime] = useState(profile?.sleepTime || '23:00');
  const [quietStart, setQuietStart] = useState(profile?.quietHoursStart || '22:30');
  const [quietEnd, setQuietEnd] = useState(profile?.quietHoursEnd || '07:00');
  const [notifFreq, setNotifFreq] = useState<'low' | 'balanced' | 'proactive'>(
    profile?.notificationFrequency || 'balanced',
  );
  const [savedNotice, setSavedNotice] = useState(false);

  const [memCat, setMemCat] = useState<AiMemoryItem['category']>('preference');
  const [memLabel, setMemLabel] = useState('');
  const [memValue, setMemValue] = useState('');

  const [review, setReview] = useState<WeeklyReview | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName || '');
    setTargetRole(profile.targetRole || '');
    setCurrentSkills(profile.currentSkills || '');
    setDietary(profile.dietaryPreferences || '');
    setAllergies(profile.allergies || '');
    setBudget(String(profile.monthlyBudget ?? 2500));
    setWakeTime(profile.wakeTime || '07:00');
    setSleepTime(profile.sleepTime || '23:00');
    setQuietStart(profile.quietHoursStart || '22:30');
    setQuietEnd(profile.quietHoursEnd || '07:00');
    setNotifFreq(profile.notificationFrequency || 'balanced');
  }, [profile]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateProfile({
      displayName: displayName.trim() || 'Friend',
      targetRole: targetRole.trim(),
      currentSkills: currentSkills.trim(),
      dietaryPreferences: dietary.trim(),
      allergies: allergies.trim(),
      monthlyBudget: Number(budget) || 0,
      wakeTime,
      sleepTime,
      quietHoursStart: quietStart,
      quietHoursEnd: quietEnd,
      notificationFrequency: notifFreq,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleWeeklyReview = async () => {
    setReviewLoading(true);
    setReviewError(null);
    try {
      const data = await fetchWeeklyReview(buildAiContext());
      setReview(data);
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Unable to generate weekly review.');
    } finally {
      setReviewLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Profile & Preferences
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {user?.email || 'Personal workspace'} · Manage AI memory, appearance, quiet hours, and privacy
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <PWAInstallButton compact />
          <button
            onClick={() => void toggleTheme()}
            className="min-h-[40px] inline-flex items-center gap-2 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#121826] text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-500" />}
            {theme === 'dark' ? 'Light mode' : 'Dark mode'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Profile Form */}
        <form
          onSubmit={(e) => void handleSaveProfile(e)}
          className="lg:col-span-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 sm:p-6 space-y-4"
        >
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Personalization & Schedule Defaults
          </h2>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-500">Display name</label>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="text-xs text-slate-500">Target career role</label>
              <input
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                placeholder="e.g., AI/ML Engineer"
                className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-slate-500">Current skills</label>
            <input
              value={currentSkills}
              onChange={(e) => setCurrentSkills(e.target.value)}
              placeholder="Python, SQL, TypeScript, Data Engineering..."
              className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-500">Dietary preferences</label>
              <input
                value={dietary}
                onChange={(e) => setDietary(e.target.value)}
                placeholder="High-protein, vegetarian, Mediterranean..."
                className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="text-xs text-slate-500">Allergies (strictly avoided)</label>
              <input
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
                placeholder="e.g., peanuts, shellfish"
                className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="text-xs text-slate-500">Wake time</label>
              <input type="time" value={wakeTime} onChange={(e) => setWakeTime(e.target.value)} className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs font-mono-num text-slate-900 dark:text-slate-100" />
            </div>
            <div>
              <label className="text-xs text-slate-500">Sleep time</label>
              <input type="time" value={sleepTime} onChange={(e) => setSleepTime(e.target.value)} className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs font-mono-num text-slate-900 dark:text-slate-100" />
            </div>
            <div>
              <label className="text-xs text-slate-500">Quiet start</label>
              <input type="time" value={quietStart} onChange={(e) => setQuietStart(e.target.value)} className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs font-mono-num text-slate-900 dark:text-slate-100" />
            </div>
            <div>
              <label className="text-xs text-slate-500">Quiet end</label>
              <input type="time" value={quietEnd} onChange={(e) => setQuietEnd(e.target.value)} className="mt-1 w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs font-mono-num text-slate-900 dark:text-slate-100" />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-500">Monthly budget ($)</label>
              <input type="number" min={0} value={budget} onChange={(e) => setBudget(e.target.value)} className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-sm font-mono-num text-slate-900 dark:text-slate-100" />
            </div>
            <div>
              <label className="text-xs text-slate-500">Reminder cadence</label>
              <select value={notifFreq} onChange={(e) => setNotifFreq(e.target.value as typeof notifFreq)} className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-3 text-sm text-slate-900 dark:text-slate-100">
                <option value="low">Minimal</option>
                <option value="balanced">Balanced</option>
                <option value="proactive">Proactive</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            <button type="submit" className="min-h-[44px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium">
              Save Preferences
            </button>
            {savedNotice && <span className="text-xs text-emerald-500 font-medium">Saved</span>}
          </div>
        </form>

        {/* Right Column: Weekly Review + AI Memory + Privacy */}
        <div className="lg:col-span-5 space-y-6">
          {/* Weekly Analytics Report */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Weekly Progress Report
              </h2>
              <button
                onClick={() => void handleWeeklyReview()}
                disabled={reviewLoading}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-white text-xs font-medium"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${reviewLoading ? 'animate-spin' : ''}`} />
                Generate
              </button>
            </div>
            {reviewError && <p className="text-xs text-rose-500">{reviewError}</p>}
            {review ? (
              <div className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                <p className="font-medium text-slate-900 dark:text-slate-100">{review.summary}</p>
                {review.wins.length > 0 && <p><strong>Wins:</strong> {review.wins.join(' · ')}</p>}
                {review.gaps.length > 0 && <p><strong>Focus gaps:</strong> {review.gaps.join(' · ')}</p>}
                {review.nextWeekFocus.length > 0 && <p><strong>Next week:</strong> {review.nextWeekFocus.join(' · ')}</p>}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Analyze your real logged progress across goals, tasks, workouts, and spending.
              </p>
            )}
          </section>

          {/* AI Memory Controls */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  AI Memory
                </h2>
                <p className="text-xs text-slate-500">Transparent & editable</p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={profile?.memoryEnabled !== false}
                  onChange={(e) => void updateProfile({ memoryEnabled: e.target.checked })}
                />
                Enabled
              </label>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!memLabel.trim() || !memValue.trim()) return;
                void addMemory({ category: memCat, label: memLabel.trim(), value: memValue.trim() });
                setMemLabel('');
                setMemValue('');
              }}
              className="space-y-2"
            >
              <div className="flex gap-2">
                <select value={memCat} onChange={(e) => setMemCat(e.target.value as typeof memCat)} className="min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2 text-xs text-slate-900 dark:text-slate-100">
                  <option value="preference">Preference</option>
                  <option value="goal">Goal</option>
                  <option value="routine">Routine</option>
                  <option value="career">Career</option>
                  <option value="diet">Diet</option>
                  <option value="profile">Profile</option>
                </select>
                <input value={memLabel} onChange={(e) => setMemLabel(e.target.value)} placeholder="Label" className="flex-1 min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2.5 text-xs text-slate-900 dark:text-slate-100" />
              </div>
              <div className="flex gap-2">
                <input value={memValue} onChange={(e) => setMemValue(e.target.value)} placeholder="e.g., Prefer deep study before 11 AM" className="flex-1 min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F1A] px-2.5 text-xs text-slate-900 dark:text-slate-100" />
                <button type="submit" className="min-h-[38px] px-3 rounded-xl bg-indigo-600 text-white text-xs font-medium inline-flex items-center gap-1">
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </div>
            </form>

            <div className="space-y-2 max-h-56 overflow-y-auto">
              {memories.length === 0 ? (
                <p className="text-xs text-slate-500">No saved AI memories yet.</p>
              ) : (
                memories.map((m) => (
                  <div key={m.id} className="flex items-start justify-between gap-2 py-2 border-b border-slate-100 dark:border-slate-800/70 last:border-0">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">{m.label} <span className="font-normal text-slate-500">· {m.category}</span></p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">{m.value}</p>
                    </div>
                    <button onClick={() => void deleteMemory(m.id)} className="text-slate-400 hover:text-rose-500 shrink-0">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Privacy & Data Controls */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] p-5 space-y-2.5">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 mb-2">
              Data & Account
            </h2>
            <button
              onClick={exportAllData}
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-4 h-4" />
              Export All Data (JSON)
            </button>
            <button
              onClick={() => void clearDemoData()}
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-amber-500/40 text-xs font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-500/10"
            >
              <Trash2 className="w-4 h-4" />
              Remove Sample Data
            </button>
            <button
              onClick={() => void signOutUser()}
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-rose-500/40 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-500/10"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </section>
        </div>
      </div>
    </div>
  );
};
