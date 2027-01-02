import { useState } from 'react';
import { LogIn, LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import type { ActiveView, ThemeMode } from '../types/linecheck';
import { useAuth } from '../context/AuthContext';

interface TopNavProps {
  activeView: ActiveView;
  onNavigate: (view: ActiveView) => void;
  onBookTriage: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

const NAV_ITEMS: { id: ActiveView; label: string; hint: string }[] = [
  { id: 'overview', label: 'Overview', hint: 'Services, how it works & free 30-min call' },
  { id: 'checklists', label: 'Checklists', hint: 'Your private Sunday readiness checklists' },
  { id: 'portfolio', label: 'Portfolio', hint: 'Privacy-first church outcomes & case studies' },
  { id: 'workspace', label: 'Workspace', hint: 'Google Workspace & Microsoft 365 suites' },
  { id: 'operations', label: 'Operations', hint: 'Founder client workspace (Founder sign-in)' },
];

export function TopNav({
  activeView,
  onNavigate,
  onBookTriage,
  theme,
  onToggleTheme,
}: TopNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, effectiveRole, signingIn, signInWithGoogle, signOutUser } = useAuth();

  const roleTooltipLabel =
    effectiveRole === 'system_admin'
      ? 'System Admin'
      : effectiveRole === 'user_admin'
        ? 'User Admin'
        : 'Normal User';

  const handleNavClick = (view: ActiveView) => {
    onNavigate(view);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1]/95 dark:bg-[#0F0F11]/95 backdrop-blur-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={() => handleNavClick('overview')}
          className="font-display text-xl font-bold tracking-tight text-[#141416] dark:text-[#F5F3EE] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B46E15] dark:focus-visible:ring-[#D99B38] rounded-sm cursor-pointer"
        >
          LineCheck
        </button>

        {/* Zone 2: 5 concise single-line text navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.hint}
                onClick={() => handleNavClick(item.id)}
                className={`relative py-1 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B46E15] dark:focus-visible:ring-[#D99B38] rounded-sm ${
                  isActive
                    ? 'text-[#141416] dark:text-[#F5F3EE] font-semibold'
                    : 'text-stone-600 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[21px] h-0.5 bg-[#B46E15] dark:bg-[#D99B38]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Theme toggle, auth action, and primary CTA */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to Limestone Light' : 'Switch to Nashville Carbon'}
            className="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B46E15] dark:focus-visible:ring-[#D99B38] cursor-pointer shrink-0"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-[#E5AE52]" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4" aria-hidden="true" />
            )}
          </button>

          {user ? (
            <button
              type="button"
              onClick={() => void signOutUser()}
              title={`Signed in as ${user.email ?? 'Google User'} (${roleTooltipLabel})`}
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#141416] dark:text-[#F5F3EE] bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] hover:bg-[#EFECE6] dark:hover:bg-[#222228] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void signInWithGoogle()}
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#141416] dark:text-[#F5F3EE] bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] hover:bg-[#EFECE6] dark:hover:bg-[#222228] rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              {signingIn ? 'Signing In...' : 'Sign In'}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onBookTriage();
            }}
            className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#B46E15] dark:focus-visible:ring-[#D99B38] dark:focus-visible:ring-offset-[#0F0F11] cursor-pointer"
          >
            Book Triage
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#17171B] px-4 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full text-left px-3 py-2.5 rounded-lg cursor-pointer ${
                  isActive
                    ? 'bg-[#EFECE6] dark:bg-[#222228] text-[#93560D] dark:text-[#E5AE52]'
                    : 'text-stone-700 dark:text-[#D4D0C8] hover:bg-[#F6F5F1] dark:hover:bg-[#1F1F24]'
                }`}
              >
                <span className={`block text-sm ${isActive ? 'font-semibold' : 'font-medium'}`}>
                  {item.label}
                </span>
                <span className="block text-xs text-stone-500 dark:text-[#A6A29A] mt-0.5">
                  {item.hint}
                </span>
              </button>
            );
          })}
          <div className="pt-3 border-t border-[#E2DFD7] dark:border-[#2B2B33] space-y-2">
            {user ? (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  void signOutUser();
                }}
                className="w-full py-2.5 px-4 text-sm font-medium text-[#141416] dark:text-[#F5F3EE] border border-[#D1CCC1] dark:border-[#2B2B33] rounded-lg cursor-pointer"
              >
                Sign Out ({user.email})
              </button>
            ) : (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => {
                  setMobileOpen(false);
                  void signInWithGoogle();
                }}
                className="w-full py-2.5 px-4 text-sm font-medium text-[#141416] dark:text-[#F5F3EE] border border-[#D1CCC1] dark:border-[#2B2B33] rounded-lg cursor-pointer"
              >
                {signingIn ? 'Signing In...' : 'Sign In with Google'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onBookTriage();
              }}
              className="w-full py-2.5 px-4 text-sm font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg cursor-pointer"
            >
              Book 30-Min Call
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
