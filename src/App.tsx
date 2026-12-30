/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  Bell,
  CalendarDays,
  Home,
  LayoutGrid,
  MessageSquare,
  Moon,
  Search,
  Sun,
  Target,
  User,
} from 'lucide-react';
import { AuthLanding } from './components/AuthLanding';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { NotificationsDrawer, useWorkspaceAlerts } from './components/NotificationsDrawer';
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

const WORKSPACE_TABS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Dashboard', icon: Home },
  { id: 'planner', label: 'Planner & Habits', icon: CalendarDays },
  { id: 'goals', label: 'Goals & Roadmaps', icon: Target },
];

const LIFE_TABS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'assistant', label: 'AI Assistant', icon: MessageSquare },
  { id: 'mylife', label: 'Life Modules', icon: LayoutGrid },
];

function WorkspaceSkeleton() {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B0F1A] flex">
      <div className="hidden md:flex md:flex-col md:w-64 border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0D1220] p-5 gap-6">
        <div className="flex items-center gap-3 px-1">
          <img
            src={LIFE_ASSETS.appIcon}
            alt="LIFE OS AI"
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-xl object-cover"
          />
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
            LIFE OS AI
          </span>
        </div>
        <div className="space-y-2.5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-10 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
          ))}
        </div>
      </div>
      <div className="flex-1 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 w-full">
        <div className="h-36 rounded-2xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="h-64 rounded-2xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
          <div className="h-64 rounded-2xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
        </div>
      </div>
    </div>
  );
}

function AppShell() {
  const { user, authReady, authError, dataLoading, signInWithGoogle, theme, toggleTheme, profile } =
    useLifeOS();
  const alerts = useWorkspaceAlerts();
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [activeModule, setActiveModule] = useState<LifeModule>('career');
  const [aiPrefill, setAiPrefill] = useState<string>('');
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleNavigate = (
    tab: NavTab,
    mod?: LifeModule,
    opts?: { conversationId?: string },
  ) => {
    setActiveTab(tab);
    if (mod) setActiveModule(mod);
    if (opts?.conversationId) setSelectedConvId(opts.conversationId);
  };

  const handleAskAi = (prefill = '') => {
    setAiPrefill(prefill);
    setActiveTab('assistant');
  };

  if (!authReady || (user && dataLoading)) {
    return <WorkspaceSkeleton />;
  }

  if (!user) {
    return (
      <>
        <OfflineIndicator />
        <AuthLanding onSignIn={signInWithGoogle} error={authError} />
      </>
    );
  }

  const renderSidebarItem = ({
    id,
    label,
    icon: Icon,
  }: {
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }) => {
    const active = activeTab === id;
    return (
      <button
        key={id}
        onClick={() => setActiveTab(id)}
        className={`w-full min-h-[42px] flex items-center gap-3 px-3.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
          active
            ? 'bg-indigo-600 text-white'
            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
        }`}
      >
        <Icon className="w-4 h-4 shrink-0" />
        <span>{label}</span>
      </button>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B0F1A] text-slate-900 dark:text-slate-100 flex">
      <OfflineIndicator />

      {/* Desktop Sidebar Navigation */}
      <aside className="hidden md:flex md:flex-col md:w-64 lg:w-68 border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0D1220] p-5 sticky top-0 h-screen shrink-0 justify-between overflow-y-auto">
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-2">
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

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="w-full min-h-[40px] flex items-center justify-between px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 text-xs text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
          >
            <span className="flex items-center gap-2">
              <Search className="w-3.5 h-3.5" />
              Quick search
            </span>
            <span className="text-[10px] text-slate-400">⌘K</span>
          </button>

          <nav className="space-y-5" aria-label="Primary navigation">
            <div>
              <p className="px-3.5 mb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Workspace
              </p>
              <div className="space-y-1">{WORKSPACE_TABS.map(renderSidebarItem)}</div>
            </div>

            <div>
              <p className="px-3.5 mb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Intelligence & Life
              </p>
              <div className="space-y-1">{LIFE_TABS.map(renderSidebarItem)}</div>
            </div>

            <div>
              <p className="px-3.5 mb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
                System
              </p>
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => setAlertsOpen(true)}
                  className="w-full min-h-[42px] flex items-center justify-between px-3.5 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                >
                  <span className="flex items-center gap-3">
                    <Bell className="w-4 h-4 shrink-0" />
                    <span>Reminders</span>
                  </span>
                  {alerts.length > 0 && (
                    <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">
                      {alerts.length}
                    </span>
                  )}
                </button>
                {renderSidebarItem({ id: 'profile', label: 'Profile & Memory', icon: User })}
              </div>
            </div>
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

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              onClick={() => setSearchOpen(true)}
              aria-label="Search workspace"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              onClick={() => setAlertsOpen(true)}
              aria-label="Reminders"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center gap-0.5 rounded-xl text-slate-600 dark:text-slate-300"
            >
              <Bell className="w-4 h-4" />
              {alerts.length > 0 && (
                <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {alerts.length}
                </span>
              )}
            </button>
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
          {activeTab === 'goals' && <GoalsView onAskAi={handleAskAi} />}
          {activeTab === 'assistant' && (
            <AssistantView
              prefill={aiPrefill}
              onClearPrefill={() => setAiPrefill('')}
              selectedConversationId={selectedConvId}
              onSelectConversationId={setSelectedConvId}
            />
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

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={handleNavigate}
      />
      <NotificationsDrawer
        open={alertsOpen}
        onClose={() => setAlertsOpen(false)}
        onNavigate={handleNavigate}
      />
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
