import { useCallback, useEffect, useState } from 'react';
import client from '../api/client';
import { useToast } from '../context/ToastContext';
import { errorMessage, formatINR, monthLabel } from '../utils/format';
import {
  AlertIcon, AwardIcon, BookIcon, CalendarIcon, CheckIcon, FlameIcon,
  ScaleIcon, SparklesIcon, TargetIcon, WalletIcon, XIcon,
} from './Icons';

/* ---------- Anomaly alerts (dashboard) ---------- */

export function AnomalyAlerts() {
  const [alerts, setAlerts] = useState([]);
  const load = useCallback(() => {
    client.get('/ai/anomalies')
      .then(({ data }) => setAlerts(data.anomalies || []))
      .catch(() => setAlerts([]));
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    window.addEventListener('aft:transaction-added', load);
    return () => window.removeEventListener('aft:transaction-added', load);
  }, [load]);

  if (!alerts.length) return null;

  const dismiss = async (key) => {
    setAlerts((prev) => prev.filter((a) => a.key !== key));
    try { await client.post('/ai/anomalies/dismiss', { key }); } catch { load(); }
  };

  return (
    <section className="animate-rise mt-4 rounded-2xl border border-accent/30 bg-accent-soft p-5" aria-label="Spending alerts">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
        <SparklesIcon className="h-4 w-4 text-accent" /> Spending alerts
        <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-accent-ink">{alerts.length}</span>
      </h2>
      <ul className="mt-3 space-y-2.5">
        {alerts.map((a) => (
          <li key={a.key} className="animate-msg-in flex items-start gap-3 rounded-xl border border-border bg-surface px-4 py-3">
            <AlertIcon className={`mt-0.5 h-4 w-4 shrink-0 ${a.severity === 'high' ? 'text-negative' : 'text-warning'}`} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink">{a.title}</p>
              <p className="mt-0.5 text-sm text-muted">{a.message}</p>
            </div>
            <button type="button" className="icon-btn h-7 w-7 shrink-0" onClick={() => dismiss(a.key)} aria-label={`Dismiss alert: ${a.title}`}>
              <XIcon className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- "Can I afford this?" card ---------- */

const VERDICT_STYLE = {
  comfortable: { label: 'Comfortable', cls: 'border-positive/30 bg-positive-soft text-positive' },
  tight: { label: 'Tight', cls: 'border-warning/30 bg-warning-soft text-warning' },
  not_advisable: { label: 'Not advisable', cls: 'border-negative/30 bg-negative-soft text-negative' },
};

export function AffordabilityCard() {
  const { toastError } = useToast();
  const [amount, setAmount] = useState('');
  const [item, setItem] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [advice, setAdvice] = useState('');

  const check = async (e) => {
    e.preventDefault();
    const amt = Number(amount);
    if (!amt || amt <= 0 || busy) return;
    setBusy(true);
    try {
      const { data } = await client.post('/ai/affordability', {
        amount: amt, item_name: item.trim() || null,
      });
      setResult(data.affordability);
      setAdvice(data.advice || '');
    } catch (err) {
      toastError(errorMessage(err, 'Could not run that check.'));
    } finally {
      setBusy(false);
    }
  };

  const verdict = result ? VERDICT_STYLE[result.verdict] : null;

  return (
    <div className="card p-5">
      <h2 className="mb-1 flex items-center gap-2 text-base font-semibold text-ink">
        <ScaleIcon className="h-5 w-5 text-accent" /> Can I afford this?
      </h2>
      <p className="mb-4 text-sm text-muted">Checked against this month&apos;s savings, budget left, wallet balance and your goals.</p>
      <form onSubmit={check} className="flex flex-wrap items-end gap-2">
        <div className="min-w-[130px] flex-1">
          <label className="label" htmlFor="afford-amount">Price (₹)</label>
          <input id="afford-amount" className="input" type="number" min="1" step="any"
            placeholder="e.g. 5000" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div className="min-w-[130px] flex-1">
          <label className="label" htmlFor="afford-item">Item <span className="font-normal text-muted">(optional)</span></label>
          <input id="afford-item" className="input" type="text" placeholder="e.g. headphones"
            value={item} onChange={(e) => setItem(e.target.value)} maxLength={80} />
        </div>
        <button type="submit" className="btn-primary" disabled={busy || !amount}>
          {busy ? 'Checking…' : 'Check'}
        </button>
      </form>
      {result && verdict && (
        <div className="animate-msg-in mt-4">
          <span className={`inline-block rounded-full border px-3 py-1 text-xs font-bold ${verdict.cls}`}>
            {verdict.label}
          </span>
          <p className="mt-2.5 text-sm font-semibold text-ink">{result.headline}</p>
          <p className="mt-1 text-sm text-muted">{result.detail}</p>
          {result.goal_impact?.length > 0 && (
            <ul className="mt-2.5 space-y-1 text-sm text-muted">
              {result.goal_impact.map((g) => (
                <li key={g.title}>
                  Goal impact: <span className="font-medium text-ink">{g.title}</span> could slip by {g.delay_label}.
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            {[
              ['Savings', result.savings],
              ['Budget left', result.budget_left],
              ['Wallets', result.wallet_total],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-surface-2 px-2 py-2.5">
                <p className="tnum text-sm font-bold text-ink">{formatINR(value)}</p>
                <p className="text-[11px] text-muted">{label}</p>
              </div>
            ))}
          </div>
          {advice && <p className="mt-3 text-sm text-muted">{advice}</p>}
        </div>
      )}
    </div>
  );
}

/* ---------- Monthly money story ---------- */

export function MoneyStoryCard({ month }) {
  const [story, setStory] = useState(null);
  const [mode, setMode] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    client.get('/ai/money-story', { params: { month } })
      .then(({ data }) => {
        if (!cancelled) { setStory(data.story); setMode(data.mode); }
      })
      .catch(() => { if (!cancelled) setStory(null); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [month]);

  return (
    <div className="card overflow-hidden">
      <div className="bg-accent-soft px-5 py-4">
        <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
          <BookIcon className="h-5 w-5 text-accent" /> Your {monthLabel(month)} money story
          {mode === 'gemini' && (
            <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-accent-ink">AI</span>
          )}
        </h2>
      </div>
      <div className="px-5 py-4">
        {loading && !story ? (
          <p className="text-sm text-muted">Writing your story…</p>
        ) : story ? (
          <div className="animate-msg-in">
            <p className="text-[15px] font-semibold leading-snug text-ink">{story.headline}</p>
            {story.paragraphs.map((p, i) => (
              // eslint-disable-next-line react/no-array-index-key
              <p key={i} className="mt-2 text-sm leading-relaxed text-muted">{p}</p>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">Could not load your money story right now.</p>
        )}
      </div>
    </div>
  );
}

/* ---------- Challenges & badges (Money page) ---------- */

const CHALLENGE_ICONS = {
  target: TargetIcon, flame: FlameIcon, calendar: CalendarIcon,
  check: CheckIcon, wallet: WalletIcon,
};

export function ChallengesBadges() {
  const [data, setData] = useState(null);
  useEffect(() => {
    client.get('/ai/challenges')
      .then(({ data: d }) => setData(d))
      .catch(() => setData(null));
  }, []);
  if (!data) return null;
  const earned = data.badges.filter((b) => b.earned).length;

  return (
    <div className="space-y-6">
      <div className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data.challenges.map((c) => {
          const Icon = CHALLENGE_ICONS[c.icon] || TargetIcon;
          return (
            <div key={c.id} className="card card-hover p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-accent-soft text-accent">
                  <Icon className="h-5 w-5" />
                </span>
                {c.done && (
                  <span className="rounded-full border border-positive/30 bg-positive-soft px-2.5 py-0.5 text-[11px] font-bold text-positive">
                    Done ✓
                  </span>
                )}
              </div>
              <p className="mt-3 text-sm font-semibold text-ink">{c.title}</p>
              <p className="mt-0.5 text-xs text-muted">{c.description}</p>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2">
                <div
                  className={`progress-fill h-full rounded-full ${c.done ? 'bg-positive' : 'bg-accent'}`}
                  style={{ width: `${Math.min(100, c.progress)}%` }}
                />
              </div>
              <p className="tnum mt-1.5 text-xs text-muted">{c.detail} · {c.progress}%</p>
            </div>
          );
        })}
      </div>
      <div className="card p-5">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
          <AwardIcon className="h-4 w-4 text-accent" /> Badges
          <span className="text-muted">({earned} of {data.badges.length} earned)</span>
        </h3>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {data.badges.map((b) => (
            <div
              key={b.id}
              className={`rounded-xl border px-4 py-3.5 transition ${
                b.earned
                  ? 'border-accent/40 bg-accent-soft'
                  : 'border-border bg-surface-2 opacity-55'
              }`}
            >
              <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                <AwardIcon className={`h-4 w-4 ${b.earned ? 'text-accent' : 'text-muted'}`} />
                {b.title}
              </p>
              <p className="mt-1 text-xs text-muted">{b.description}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
