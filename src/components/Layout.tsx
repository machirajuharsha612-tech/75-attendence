import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  BellRing,
  BookOpenText,
  CalendarDays,
  Compass,
  FolderArchive,
  GraduationCap,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/timetable', label: 'AI Timetable', icon: CalendarDays },
  { to: '/bunk-planner', label: 'Bunk Optimizer', icon: Compass },
  { to: '/notes', label: 'Subject Notes', icon: BookOpenText },
  { to: '/reminders', label: 'Exam Tracker', icon: BellRing },
  { to: '/vault', label: 'Exam PDF Vault', icon: FolderArchive },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    user,
    profile,
    authReady,
    signingIn,
    authError,
    theme,
    toggleTheme,
    signInWithGoogle,
    signOut,
  } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();

  const currentNav =
    NAV_ITEMS.find((item) => item.to === location.pathname) || NAV_ITEMS[0];
  const targetAttendance = profile?.targetAttendance ?? 75;

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex flex-col items-center gap-3">
          <GraduationCap className="w-8 h-8 text-indigo-600 dark:text-indigo-400 animate-pulse" />
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Loading AttendEase AI...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        <header className="flex items-center justify-between gap-8 px-6 lg:px-10 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <div className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-indigo-600 text-white flex items-center justify-center">
              <GraduationCap className="w-4 h-4" />
            </div>
            <span className="text-lg font-bold tracking-tight font-display">
              AttendEase AI
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
            <button
              onClick={signInWithGoogle}
              disabled={signingIn}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LogIn className="w-4 h-4" />
              {signingIn ? 'Signing in...' : 'Sign in with Google'}
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-6 lg:p-10">
          <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 tracking-wide">
                  Academic Attendance Workspace
                </p>
                <h1 className="text-3xl font-bold tracking-tight font-display text-balance">
                  Stay ahead of semester attendance thresholds.
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Track subject-wise margins, extract weekly schedules from
                  timetable screenshots, simulate monthly bunk impact, and keep
                  notes, exam deadlines, and PYQs organized in one private
                  workspace.
                </p>
              </div>

              <div className="space-y-3">
                {authError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg px-3 py-2">
                    {authError}
                  </p>
                )}
                <button
                  onClick={signInWithGoogle}
                  disabled={signingIn}
                  className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 disabled:opacity-60 rounded-lg transition-colors"
                >
                  <LogIn className="w-4 h-4" />
                  {signingIn
                    ? 'Connecting Google Account...'
                    : 'Continue with Google Sign-In'}
                </button>
                <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  Private per-account workspace · No public student data
                </p>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 flex flex-col justify-between space-y-5">
              <h2 className="text-base font-semibold font-display">
                Core Workspace Capabilities
              </h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                <div className="py-3.5 flex items-baseline justify-between gap-4">
                  <span className="font-medium">Smart Bunk Calculator</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    65% – 95% Target
                  </span>
                </div>
                <div className="py-3.5 flex items-baseline justify-between gap-4">
                  <span className="font-medium">AI Timetable Scanner</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    Mon–Sat Matrix
                  </span>
                </div>
                <div className="py-3.5 flex items-baseline justify-between gap-4">
                  <span className="font-medium">Monthly Bunk Optimizer</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    0.75% Loss Tracker
                  </span>
                </div>
                <div className="py-3.5 flex items-baseline justify-between gap-4">
                  <span className="font-medium">Notes, Deadlines & Vault</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    PDFs & Markdown
                  </span>
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const SidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex items-center gap-2.5 whitespace-nowrap">
          <div className="w-7 h-7 rounded-lg bg-slate-900 dark:bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <GraduationCap className="w-4 h-4" />
          </div>
          <span className="text-base font-bold tracking-tight font-display">
            AttendEase AI
          </span>
        </div>
        <button
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 font-semibold'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
        <button
          onClick={toggleTheme}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <span>Appearance</span>
          <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
            {theme === 'dark' ? (
              <>
                <Moon className="w-3.5 h-3.5" /> Dark
              </>
            ) : (
              <>
                <Sun className="w-3.5 h-3.5" /> Light
              </>
            )}
          </span>
        </button>

        <div className="flex items-center gap-3 px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800">
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'Student'}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-200 flex items-center justify-center text-xs font-semibold shrink-0">
              {(user.displayName || 'S').charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold truncate">
              {user.displayName || 'Student'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {user.email}
            </p>
          </div>
          <button
            onClick={signOut}
            title="Sign out"
            aria-label="Sign out"
            className="p-1.5 rounded-md text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-200/60 dark:hover:bg-slate-700 transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-64 max-w-[80vw] h-full z-10">
            {SidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline">
                AttendEase AI
              </span>
              <span
                className="text-slate-300 dark:text-slate-700 hidden sm:inline"
                aria-hidden="true"
              >
                /
              </span>
              <span className="font-semibold font-display truncate">
                {currentNav.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap">
              Target Threshold:{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {targetAttendance}%
              </strong>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
