/**
 * Categorical palette harmonised with the blue design system
 * (#2196F3 primary, #0D47A1 deep, #90CAF9 secondary) plus complementary
 * earthy tones. Colours already stored in the database use older hex
 * values, so map them to this palette at render time.
 */
export const CATEGORY_COLORS = [
  '#2196F3', // primary blue
  '#0D47A1', // deep blue
  '#C47F42', // ochre
  '#90CAF9', // light blue
  '#5B8C5A', // moss green
  '#8A6BAE', // muted violet
  '#B5544A', // brick
  '#4E7E86', // deep teal
];

const LEGACY_MAP = {
  '#22d3ee': '#2196F3',
  '#818cf8': '#8A6BAE',
  '#34d399': '#5B8C5A',
  '#fbbf24': '#C47F42',
  '#f87171': '#B5544A',
  '#a78bfa': '#8A6BAE',
  '#38bdf8': '#90CAF9',
  '#fb923c': '#C47F42',
  '#16a34a': '#5B8C5A',
  '#059669': '#4E7E86',
  '#0ea5e9': '#2196F3',
  '#ec4899': '#B5544A',
  '#6366f1': '#0D47A1',
  '#8b5cf6': '#8A6BAE',
  '#eab308': '#C47F42',
  '#ef4444': '#B5544A',
  '#14b8a6': '#4E7E86',
  '#06b6d4': '#90CAF9',
  '#f97316': '#C47F42',
  '#84cc16': '#5B8C5A',
  // Previous pine-green theme
  '#0c5b45': '#2196F3',
  '#5b7db1': '#0D47A1',
  '#7a9b57': '#5B8C5A',
  '#c2a14d': '#C47F42',
};

export function refineColor(color, fallbackIndex = 0) {
  if (!color) return CATEGORY_COLORS[fallbackIndex % CATEGORY_COLORS.length];
  return LEGACY_MAP[String(color).toLowerCase()] || color;
}
