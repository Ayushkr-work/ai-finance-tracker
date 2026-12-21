import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatINR, monthLabel } from '../utils/format';
import { useTheme } from '../context/ThemeContext';
import { EmptyState } from './States';
import { CATEGORY_COLORS, refineColor } from '../utils/palette';

const FALLBACK_COLORS = CATEGORY_COLORS;

function useChartTheme() {
  const { theme } = useTheme();
  return theme === 'dark'
    ? { grid: '#1E3E63', tick: '#9DBBD6', tooltipBg: '#16304F', tooltipBorder: '#1E3E63', tooltipText: '#E3F2FD', income: '#4ADE80', expense: '#90CAF9' }
    : { grid: '#C7E0F5', tick: '#546E85', tooltipBg: '#FFFFFF', tooltipBorder: '#C7E0F5', tooltipText: '#0D2137', income: '#15803D', expense: '#2196F3' };
}

function tooltipStyle(t) {
  return {
    backgroundColor: t.tooltipBg,
    border: `1px solid ${t.tooltipBorder}`,
    borderRadius: 12,
    boxShadow: '0 8px 24px rgba(13,33,55,0.14)',
    color: t.tooltipText,
    fontSize: 13,
  };
}

const compactINR = (v) => {
  const n = Number(v) || 0;
  if (Math.abs(n) >= 100000) return `₹${(n / 100000).toFixed(n % 100000 === 0 ? 0 : 1)}L`;
  if (Math.abs(n) >= 1000) return `₹${Math.round(n / 1000)}k`;
  return `₹${n}`;
};

export function TrendChart({ data }) {
  const t = useChartTheme();
  const rows = (data || []).map((d) => ({
    month: monthLabel(d.month),
    Income: Number(d.income) || 0,
    Expense: Number(d.expense) || 0,
  }));

  if (!rows.length || rows.every((r) => r.Income === 0 && r.Expense === 0)) {
    return <EmptyState title="No trend data yet" message="Add income and expenses to see your monthly trend here." />;
  }

  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 8, left: 4, bottom: 0 }} barGap={4}>
          <CartesianGrid stroke={t.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="month" tick={{ fill: t.tick, fontSize: 12 }} axisLine={{ stroke: t.grid }} tickLine={false} />
          <YAxis tickFormatter={compactINR} tick={{ fill: t.tick, fontSize: 12 }} axisLine={false} tickLine={false} width={56} />
          <Tooltip
            formatter={(value, name) => [formatINR(value), name]}
            contentStyle={tooltipStyle(t)}
            cursor={{ fill: t.grid, opacity: 0.35 }}
          />
          <Legend wrapperStyle={{ fontSize: 13, color: t.tick }} />
          <Bar dataKey="Income" fill={t.income} radius={[6, 6, 0, 0]} maxBarSize={26} animationDuration={900} animationEasing="ease-out" />
          <Bar dataKey="Expense" fill={t.expense} radius={[6, 6, 0, 0]} maxBarSize={26} animationDuration={900} animationEasing="ease-out" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CategoryDonut({ data }) {
  const t = useChartTheme();
  const rows = (data || [])
    .map((d, i) => ({
      name: d.category || d.category_name || 'Other',
      value: Number(d.amount) || 0,
      percent: Number(d.percent) || 0,
      color: refineColor(d.color, i),
    }))
    .filter((d) => d.value > 0);

  if (!rows.length) {
    return <EmptyState title="No spending this month" message="Expenses you add will be broken down by category here." />;
  }

  return (
    <div>
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={rows} dataKey="value" nameKey="name" innerRadius="64%" outerRadius="90%" paddingAngle={2} cornerRadius={4} strokeWidth={0} animationDuration={1000} animationEasing="ease-out">
              {rows.map((row) => (
                <Cell key={row.name} fill={row.color} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value, name, entry) => [
                `${formatINR(value)}${entry?.payload?.percent ? ` (${entry.payload.percent}%)` : ''}`,
                name,
              ]}
              contentStyle={tooltipStyle(t)}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-2 space-y-2">
        {rows.map((row) => (
          <li key={row.name} className="group flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm transition-colors duration-200 hover:bg-surface-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: row.color }} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-ink">{row.name}</span>
            <span className="tnum text-muted">{row.percent ? `${row.percent}%` : ''}</span>
            <span className="tnum font-medium text-ink">{formatINR(row.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
