/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  CalendarDays,
  Home,
  LayoutGrid,
  MessageSquare,
  Moon,
  Sun,
  Target,
  User,
} from 'lucide-react';
import { AuthLanding } from './components/AuthLanding';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { AssistantView } from './components/views/AssistantView';
import { GoalsView } from './components/views/GoalsView';
import { HomeView } from './components/views/HomeView';
import { MyLifeView } from './components/views/MyLifeView';
import { PlannerView } from './components/views/PlannerView';
import { ProfileView } from './components/views/ProfileView';
import { LifeOSProvider, useLifeOS } from './context/LifeOSContext';
import { LIFE_ASSETS, type LifeModule, type NavTab } from './types/lifeos';

const PRIMARY_TABS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'planner', label: 'Planner', icon: CalendarDays },
  { id: 'goals', label: 'Goals', icon: Target },
  { id: 'assistant', label: 'AI', icon: MessageSquare },
  { id: 'mylife', label: 'My Life', icon: LayoutGrid },
];

function AppShell() {
  const { user, authReady, authError, dataLoading, signInWithGoogle, theme, toggleTheme, profile } =
    useLifeOS();
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [activeModule, setActiveModule] = useState<LifeModule>('career');
  const [aiPrefill, setAiPrefill] = useState<string>('');

  const handleNavigate = (tab: NavTab, mod?: LifeModule) => {
    setActiveTab(tab);
    if (mod) setActiveModule(mod);
  };

  const handleAskAi = (prefill = '') => {
    setAiPrefill(prefill);
    setActiveTab('assistant');
  };

  if (!authReady || (user && dataLoading)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-[#0B0F1A] text-slate-900 dark:text-slate-100 gap-4">
        <img
          src={LIFE_ASSETS.appIcon}
          alt="LIFE OS AI"
          referrerPolicy="no-referrer"
          className="w-12 h-12 rounded-2xl object-cover"
        />
        <p className="text-sm text-slate-500 dark:text-slate-400">Opening your workspace...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <OfflineIndicator />
        <AuthLanding onSignIn={signInWithGoogle} error={authError} />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B0F1A] text-slate-900 dark:text-slate-100 flex">
      <OfflineIndicator />

      {/* Desktop Sidebar Navigation */}
      <aside className="hidden md:flex md:flex-col md:w-64 lg:w-68 border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0D1220] p-5 sticky top-0 h-screen shrink-0 justify-between">
        <div>
          <div className="flex items-center gap-3 px-2 mb-8">
            <img
              src={LIFE_ASSETS.appIcon}
              alt="LIFE OS AI"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-cover"
            />
            <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
              LIFE OS AI
            </span>
          </div>

          <nav className="space-y-1.5" aria-label="Primary navigation">
            {PRIMARY_TABS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  onClick={() => setActiveTab(id)}
                  className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label === 'AI' ? 'AI Assistant' : label}</span>
                </button>
              );
            })}
            <button
              onClick={() => setActiveTab('profile')}
              className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === 'profile'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <User className="w-4 h-4 shrink-0" />
              <span>Profile & Memory</span>
            </button>
          </nav>
        </div>

        <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800/80">
          <PWAInstallButton compact />
          <div className="flex items-center justify-between gap-2 px-1">
            <button
              onClick={() => setActiveTab('profile')}
              className="text-left min-w-0 flex-1"
            >
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {profile?.displayName || user.displayName || 'User'}
              </p>
              <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
            </button>
            <button
              onClick={() => void toggleTheme()}
              aria-label="Toggle theme"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-500" />}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Mobile Top Header */}
        <header className="md:hidden sticky top-0 z-30 h-13 px-4 flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-[#0B0F1A]/90 backdrop-blur-md">
          <button
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <img
              src={LIFE_ASSETS.appIcon}
              alt="LIFE OS AI"
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-lg object-cover"
            />
            <span className="font-display text-sm font-bold tracking-tight">LIFE OS AI</span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => void toggleTheme()}
              aria-label="Toggle color theme"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-500" />}
            </button>
            <button
              onClick={() => setActiveTab('profile')}
              aria-label="Profile settings"
              className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl ${
                activeTab === 'profile' ? 'text-indigo-500' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <User className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-24 md:py-8 overflow-x-hidden">
          {activeTab === 'home' && <HomeView onNavigate={handleNavigate} onAskAi={handleAskAi} />}
          {activeTab === 'planner' && <PlannerView />}
          {activeTab === 'goals' && <GoalsView />}
          {activeTab === 'assistant' && (
            <AssistantView prefill={aiPrefill} onClearPrefill={() => setAiPrefill('')} />
          )}
          {activeTab === 'mylife' && (
            <MyLifeView
              activeModule={activeModule}
              onSelectModule={setActiveModule}
              onAskAi={handleAskAi}
            />
          )}
          {activeTab === 'profile' && <ProfileView />}
        </main>
      </div>

      {/* Floating AI Assistant Action Button */}
      {activeTab !== 'assistant' && (
        <button
          onClick={() => handleAskAi('')}
          aria-label="Open AI Assistant"
          className="fixed right-4 bottom-20 md:right-7 md:bottom-7 z-30 h-13 w-13 rounded-2xl bg-gradient-to-br from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white shadow-xl shadow-indigo-950/40 flex items-center justify-center transition-transform active:scale-95"
        >
          <MessageSquare className="w-5 h-5" />
        </button>
      )}

      {/* Fixed 5-Tab Bottom Navigation Bar (Android mobile) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 dark:border-slate-800/90 bg-white/95 dark:bg-[#0D1220]/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-5 h-15 items-center">
          {PRIMARY_TABS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium whitespace-nowrap">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LifeOSProvider>
        <AppShell />
      </LifeOSProvider>
    </ErrorBoundary>
  );
}
