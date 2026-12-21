import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { DashboardIcon, ListIcon, LogoutIcon, MoonIcon, RepeatIcon, SunIcon, TargetIcon, WalletIcon } from './Icons';
import AssistantChat from './AssistantChat';

const NAV = [
  { to: '/', label: 'Dashboard', Icon: DashboardIcon, end: true },
  { to: '/transactions', label: 'Transactions', Icon: ListIcon },
  { to: '/goals', label: 'Goals', Icon: TargetIcon },
  { to: '/budgets', label: 'Budgets', Icon: WalletIcon },
  { to: '/money', label: 'Money', Icon: RepeatIcon },
];

function Logo() {
  return (
    <div className="flex items-center gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] bg-ink text-lg font-bold text-bg shadow-card transition-transform duration-300 hover:-rotate-6" aria-hidden="true">
        ₹
      </span>
      <span className="leading-tight">
        <span className="block text-base font-bold tracking-tight text-ink">AI Finance Tracker</span>
        <span className="block text-xs text-muted">Spending, budgets &amp; goals</span>
      </span>
    </div>
  );
}

function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      type="button"
      className="icon-btn"
      onClick={toggleTheme}
      aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
      title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
    >
      {theme === 'dark' ? (
        <SunIcon key="sun" className="animate-icon-swap h-5 w-5" />
      ) : (
        <MoonIcon key="moon" className="animate-icon-swap h-5 w-5" />
      )}
    </button>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const initials = (user?.name || 'U')
    .split(' ')
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="min-h-dvh bg-bg text-ink">
      {/* Sidebar (desktop) */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-border bg-surface px-5 py-6 transition-colors duration-300 md:flex">
        <Logo />
        <p className="mb-2 mt-10 px-3.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
          Overview
        </p>
        <nav className="flex flex-col gap-1" aria-label="Main">
          {NAV.map(({ to, label, Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `group relative flex items-center gap-3 rounded-[10px] px-3.5 py-2.5 text-sm font-medium transition-all duration-200 ${
                  isActive
                    ? 'bg-accent-soft text-accent'
                    : 'text-muted hover:translate-x-0.5 hover:bg-surface-2 hover:text-ink'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    aria-hidden="true"
                    className={`absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-accent transition-all duration-300 ease-out-soft ${
                      isActive ? 'scale-y-100 opacity-100' : 'scale-y-0 opacity-0'
                    }`}
                  />
                  <Icon
                    className={`h-5 w-5 shrink-0 transition-transform duration-200 ${
                      isActive ? 'scale-110' : 'group-hover:scale-110'
                    }`}
                  />
                  {label}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto border-t border-border pt-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-bold text-accent" aria-hidden="true">
              {initials}
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-sm font-semibold text-ink">{user?.name || 'Account'}</span>
              <span className="block truncate text-xs text-muted">{user?.email || ''}</span>
            </span>
            <ThemeToggle />
          </div>
          {user?.is_demo ? (
            <p className="mt-3 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-xs font-medium text-warning">
              Demo account — sample data
            </p>
          ) : null}
          <button type="button" className="btn-secondary mt-4 w-full" onClick={handleLogout}>
            <LogoutIcon className="h-4 w-4" /> Log out
          </button>
        </div>
      </aside>

      {/* Top bar (mobile) */}
      <header className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-border bg-surface px-4 py-3 md:hidden">
        <Logo />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <button type="button" className="icon-btn" onClick={handleLogout} aria-label="Log out" title="Log out">
            <LogoutIcon className="h-5 w-5" />
          </button>
        </div>
      </header>
      {user?.is_demo ? (
        <p className="border-b border-warning/30 bg-warning-soft px-4 py-2 text-center text-xs font-medium text-warning md:hidden">
          Demo account — sample data
        </p>
      ) : null}

      <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-7 sm:px-6 md:pb-12 md:pl-[17.5rem] lg:pr-8">
        <div key={location.pathname} className="animate-rise">
          <Outlet />
        </div>
      </main>

      {/* Bottom nav (mobile) */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-surface md:hidden" aria-label="Main">
        {NAV.map(({ to, label, Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex flex-col items-center gap-1 px-1 py-2.5 text-[11px] font-medium transition-colors duration-200 ${
                isActive ? 'text-accent' : 'text-muted'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  className={`h-5 w-5 transition-transform duration-200 ${
                    isActive ? '-translate-y-0.5 scale-110' : ''
                  }`}
                />
                {label}
                <span
                  aria-hidden="true"
                  className={`h-1 w-1 rounded-full bg-accent transition-all duration-300 ${
                    isActive ? 'scale-100 opacity-100' : 'scale-0 opacity-0'
                  }`}
                />
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <AssistantChat />
    </div>
  );
}

export function PageHeader({ title, subtitle, action }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-[26px] font-bold leading-tight tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
