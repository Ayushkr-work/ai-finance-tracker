# Architecture

## Overview

AI Finance Tracker is a monorepo with a React single-page app and an
Express REST API backed by MySQL.

```text
ai-finance-tracker/
├── frontend/   React + Vite + Tailwind CSS + Recharts
├── backend/    Node.js + Express + mysql2 + pdfkit
├── Dockerfile / docker-compose.yml   single-container app + MySQL
├── DEPLOYMENT.md
└── docs/
```

## Backend layers

- `config/db.js` — MySQL connection pool; creates the database, tables and
  default categories on startup (`CREATE TABLE IF NOT EXISTS`), so a fresh
  clone runs with only `.env` configured.
- `middleware/auth.js` — verifies the Bearer JWT and attaches the user.
- `middleware/validate.js` + `express-validator` — request validation with
  a consistent error format: `{ "error": { "message": "...", "details": [...] } }`.
- `controllers/` — one per resource; every query is scoped by `user_id`
  so users can only read or modify their own data.
- `utils/finance.js` — pure, unit-tested finance logic: required monthly
  saving, goal pace status (on track / behind / completed), budget state
  (ok / warning ≥ 80% / overspent), savings rate, trend and breakdown
  aggregation.
- `utils/demoSeed.js` — idempotent demo account with sample data generated
  relative to the current date, so the dashboard always looks current.
- `utils/quickAdd.js` / `utils/assistant.js` — pure quick-add parser and
  deterministic assistant fallback answers (unit-tested).
- `utils/insights.js` — pure Phase 3 logic (unit-tested): learned/keyword
  categorisation, affordability verdicts + goal impact, anomaly rules
  (large transaction vs category median, category spike vs recent-month
  average, duplicates within 3 days, budget pace), money-story narrative,
  challenges/badges, receipt image validation (type/size/magic bytes),
  receipt JSON parsing and CSV generation.
- `utils/csvImport.js` — pure Phase 4 CSV import parser (bank
  statements + own-export round-trip): delimiter/quote handling,
  Indian date formats, ₹/Dr-Cr amounts, Debit/Credit columns,
  duplicate keys. Preview/confirm live in
  `controllers/importController.js`; confirm inserts in one DB
  transaction and re-checks duplicates.
- `utils/pdfReport.js` — real PDF monthly report via pdfkit
  (pure JS). Helvetica has no ₹ glyph, so PDF amounts use "Rs.".
- `middleware/rateLimit.js` — in-memory fixed-window limiter on auth
  endpoints (single-instance assumption; see DEPLOYMENT.md).
- `app.js` — security headers, trust-proxy, DB-aware `/api/health`,
  and optional single-origin serving of the built frontend
  (`frontend/dist` or `backend/public`) with SPA fallback.
- `utils/gemini.js` — minimal Gemini `generateContent` client (text +
  vision). Deterministic math always runs first; Gemini only classifies
  ambiguous notes, reads receipt images and rephrases narratives.
- `controllers/aiController.js` — builds a compact aggregate summary from
  real data and sends only that + the question to Gemini
  (`GEMINI_API_KEY`, server-side); falls back to deterministic answers
  when no key is configured or the API is unreachable.
- `controllers/recurringController.js` — materialises due auto-add
  recurring expenses into transactions on dashboard load; idempotent via
  `next_due_date` advancement + `last_generated_date`.
- Schema upgrades are additive: `runMigrations()` in `config/db.js` checks
  `information_schema` before adding Phase 2 columns, so a Phase 1
  database upgrades in place with data untouched.

## Data model

| Table | Purpose |
| --- | --- |
| `users` | Accounts; `is_demo` flags the demo user |
| `categories` | Default categories (`user_id` null) + user custom categories |
| `transactions` | Income/expense entries, `DECIMAL(12,2)` amounts |
| `goals` | Savings goals with target amount/date and current amount |
| `goal_contributions` | Individual contributions toward a goal |
| `budgets` | Monthly limit per category, unique per user + category |
| `wallets` | Bank/UPI/cash/card wallets, opening balance, default flag |
| `recurring_expenses` | Weekly/monthly bills with next due date + auto-add |
| `splits` / `split_participants` | Split bills and per-person shares/settlement |
| `anomaly_dismissals` | Permanently dismissed spending-alert keys per user |

`transactions` also carries `wallet_id` and `recurring_id` (both nullable,
`ON DELETE SET NULL`) added by the Phase 2 migration.

Money is stored as `DECIMAL`, never float. Foreign keys cascade from
`users`, and common filters (user + date, user + category) are indexed.

## Frontend

- React Router with protected routes; auth state in context, token in
  `localStorage`, 401 responses clear the session and return to login.
- Design system via CSS variables, calm blue palette: `#E3F2FD` tints,
  `#90CAF9` secondary, `#2196F3` primary accent, `#0D47A1` deep elements,
  ink `#0D2137`; light-first with a deep-navy dark mode, persisted.
- Pages are code-split with `React.lazy` so chart code (Recharts) does not
  weigh down the login page.
- Amounts are formatted with `Intl.NumberFormat('en-IN', …)` for Indian
  digit grouping (₹1,64,300).

## Security notes

- Passwords hashed with bcrypt; JWT secret and DB credentials come from
  environment variables only.
- The demo account has a random unusable password and is reachable only
  through the demo endpoint.
- The Gemini API key lives server-side only; the AI receives aggregated
  summaries, not raw transaction history. Receipt images are sent once
  for extraction, processed in memory and never stored.
