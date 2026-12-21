import { refineColor } from '../utils/palette';

export default function CategoryChip({ name, icon, color }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-medium text-ink transition-colors duration-200">
      {icon ? (
        <span aria-hidden="true">{icon}</span>
      ) : (
        <span
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ background: refineColor(color) }}
          aria-hidden="true"
        />
      )}
      <span className="truncate">{name || 'Uncategorised'}</span>
    </span>
  );
}
