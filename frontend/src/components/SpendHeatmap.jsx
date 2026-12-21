import { formatDate, formatINR } from '../utils/format';
import { FlameIcon } from './Icons';

/**
 * GitHub-style spending heatmap: 17 weeks x 7 days, blue intensity.
 * days: [{date, amount}] oldest first, ending today.
 */
export default function SpendHeatmap({ days = [], streak = 0 }) {
  const max = Math.max(1, ...days.map((d) => Number(d.amount) || 0));
  const level = (amount) => {
    if (!amount) return 0;
    const ratio = amount / max;
    if (ratio <= 0.25) return 1;
    if (ratio <= 0.5) return 2;
    if (ratio <= 0.75) return 3;
    return 4;
  };
  const colors = [
    'var(--surface-2)',
    'rgb(var(--accent-rgb) / 0.25)',
    'rgb(var(--accent-rgb) / 0.45)',
    'rgb(var(--accent-rgb) / 0.7)',
    'rgb(var(--accent-rgb) / 1)',
  ];

  // Pad the front so columns align to weeks ending today.
  const cells = [...days];
  while (cells.length % 7 !== 0) cells.unshift(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-sm font-semibold text-accent">
          <FlameIcon className="h-4 w-4" />
          {streak} no-spend day{streak === 1 ? '' : 's'} streak
        </span>
        <span className="text-xs text-muted">Last {days.length} days</span>
      </div>
      <div className="mt-4 overflow-x-auto pb-1">
        <div className="flex gap-[3px]" role="img" aria-label={`Spending heatmap, current no-spend streak ${streak} days`}>
          {weeks.map((week, wi) => (
            <div key={wi} className="flex flex-col gap-[3px]">
              {week.map((day, di) => (day ? (
                <span
                  key={day.date}
                  title={`${formatDate(day.date)} — ${day.amount ? formatINR(day.amount) : 'no spending'}`}
                  className="heat-cell block h-[11px] w-[11px] rounded-[3px]"
                  style={{ background: colors[level(Number(day.amount) || 0)] }}
                />
              ) : (
                <span key={`pad-${di}`} className="block h-[11px] w-[11px]" />
              )))}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-2 flex items-center gap-1.5 text-[11px] text-muted">
        <span>Less</span>
        {colors.map((c, i) => (
          <span key={i} className="block h-[11px] w-[11px] rounded-[3px]" style={{ background: c }} />
        ))}
        <span>More</span>
      </div>
    </div>
  );
}
