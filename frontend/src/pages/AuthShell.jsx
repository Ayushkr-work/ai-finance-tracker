import { useTheme } from '../context/ThemeContext';
import { CheckIcon, MoonIcon, SunIcon } from '../components/Icons';

const POINTS = [
  'Track income and expenses in INR, category by category',
  'Monthly budgets with warnings before you overspend',
  'Savings goals with a clear amount to set aside each month',
];

export default function AuthShell({ title, subtitle, children }) {
  const { theme, toggleTheme } = useTheme();
  return (
    <div className="grid min-h-dvh bg-bg text-ink lg:grid-cols-2">
      <section className="relative hidden flex-col justify-between overflow-hidden p-12 lg:flex" style={{ background: '#0D47A1' }}>
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-white text-xl font-bold text-[#0D47A1]" aria-hidden="true">₹</span>
          <span className="text-lg font-bold tracking-tight text-white">AI Finance Tracker</span>
        </div>
        <div className="max-w-md">
          <h2 className="text-[40px] font-bold leading-[1.12] tracking-tight text-white">
            Know where your money goes, every month.
          </h2>
          <ul className="mt-8 space-y-4">
            {POINTS.map((point) => (
              <li key={point} className="flex items-start gap-3 text-[15px] leading-relaxed" style={{ color: '#BBDEFB' }}>
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-[#90CAF9]"><CheckIcon className="h-3 w-3" /></span>
                {point}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm" style={{ color: '#90CAF9' }}>Built for Indian budgets — UPI, rent, groceries and everything between.</p>
        <div className="pointer-events-none absolute -bottom-40 -right-40 h-[28rem] w-[28rem] rounded-full border border-white/10" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-24 -right-24 h-72 w-72 rounded-full border border-white/10" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-8 -right-8 h-40 w-40 rounded-full border border-white/10" aria-hidden="true" />
      </section>

      <section className="relative flex items-center justify-center px-4 py-10 sm:px-8">
        <button
          type="button"
          className="icon-btn absolute right-4 top-4"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {theme === 'dark' ? <SunIcon className="h-5 w-5" /> : <MoonIcon className="h-5 w-5" />}
        </button>
        <div className="animate-rise w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-ink text-xl font-bold text-bg" aria-hidden="true">₹</span>
            <span className="text-lg font-bold tracking-tight text-ink">AI Finance Tracker</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">{title}</h1>
          <p className="mt-1.5 text-sm text-muted">{subtitle}</p>
          <div className="mt-7">{children}</div>
          <p className="mt-10 text-center text-xs text-muted">
            © {new Date().getFullYear()} AI Finance Tracker · Spending, budgets and savings goals in one place.
          </p>
        </div>
      </section>
    </div>
  );
}
