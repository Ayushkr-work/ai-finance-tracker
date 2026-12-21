import AnimatedNumber from './AnimatedNumber';
import { ArrowDownRightIcon, ArrowUpRightIcon } from './Icons';

/**
 * delta: { percent: number, goodWhenDown?: boolean, label?: string }
 * Renders an animated trend arrow chip (e.g. "↗ 12% vs last month").
 */
function DeltaChip({ delta }) {
  if (!delta || delta.percent == null || !Number.isFinite(delta.percent)) return null;
  const up = delta.percent >= 0;
  const good = delta.goodWhenDown ? !up : up;
  const Arrow = up ? ArrowUpRightIcon : ArrowDownRightIcon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
        good ? 'bg-positive-soft text-positive' : 'bg-negative-soft text-negative'
      }`}
    >
      <Arrow className="animate-arrow-in h-3.5 w-3.5" />
      <span className="tnum">{Math.abs(Math.round(delta.percent))}%</span>
      {delta.label && <span className="font-medium opacity-80">{delta.label}</span>}
    </span>
  );
}

export default function StatCard({ label, value, amount, sub, tone = 'default', delta }) {
  const valueTone =
    tone === 'positive' ? 'text-positive' : tone === 'negative' ? 'text-negative' : 'text-ink';
  return (
    <div className="card card-hover p-5">
      <p className="text-[13px] font-medium text-muted">{label}</p>
      <p
        className={`tnum mt-2 truncate text-[26px] font-bold leading-tight tracking-tight ${valueTone}`}
        title={value}
      >
        {amount != null ? <AnimatedNumber value={amount} /> : value}
      </p>
      {(sub || delta) && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <DeltaChip delta={delta} />
          {sub && <p className="text-[13px] text-muted">{sub}</p>}
        </div>
      )}
    </div>
  );
}
