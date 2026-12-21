/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)',
        surface: 'var(--surface)',
        'surface-2': 'var(--surface-2)',
        border: 'var(--border)',
        ink: 'var(--text)',
        muted: 'var(--muted)',
        accent: 'rgb(var(--accent-rgb) / <alpha-value>)',
        'accent-hover': 'var(--accent-hover)',
        'accent-ink': 'var(--accent-ink)',
        'accent-soft': 'var(--accent-soft)',
        positive: 'rgb(var(--positive-rgb) / <alpha-value>)',
        'positive-soft': 'var(--positive-soft)',
        negative: 'rgb(var(--negative-rgb) / <alpha-value>)',
        'negative-soft': 'var(--negative-soft)',
        warning: 'rgb(var(--warning-rgb) / <alpha-value>)',
        'warning-soft': 'var(--warning-soft)',
      },
      fontFamily: {
        sans: [
          'Inter',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          '"Helvetica Neue"',
          'Arial',
          'sans-serif',
        ],
      },
      boxShadow: {
        card: '0 1px 2px rgba(13, 33, 55, 0.05), 0 1px 3px rgba(13, 33, 55, 0.04)',
        'card-hover':
          '0 4px 12px rgba(13, 33, 55, 0.07), 0 2px 4px rgba(13, 33, 55, 0.05)',
        pop: '0 16px 40px rgba(8, 20, 38, 0.16), 0 4px 12px rgba(8, 20, 38, 0.08)',
      },
      transitionTimingFunction: {
        'out-soft': 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [],
};
