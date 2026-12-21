# AI Finance Tracker

A full-stack personal finance tracker with an AI money assistant, a
dashboard for monthly and yearly spending, category breakdowns, savings
goals, budgets, wallets, recurring expenses, split bills and a one-click
demo account. Built with React, Node.js, Express and MySQL.

> Phase 4 is complete: CSV import (bank statements + own-export
> round-trip, duplicate detection, category suggestions), a real PDF
> monthly report, and deployment-ready packaging (Dockerfile +
> docker-compose with MySQL, production hardening, DEPLOYMENT.md) —
> on top of Phase 3 (AI auto-categorisation, receipt scan,
> affordability check, money story, anomaly alerts, challenges &
> badges, CSV export), Phase 2 (AI assistant chat, quick-add,
> recurring, wallets, splits, streaks) and Phase 1 (auth,
> transactions, categories, dashboard, goals, budgets, demo mode).

## Screenshots

_TODO (manual, ~2 minutes): run the app, click **Try the demo
account**, then capture these four screens and save them under
`docs/screenshots/`, then replace this note with image links:_

1. `dashboard.png` — Dashboard (stat cards, charts, money story)
2. `assistant.png` — Dashboard with the AI assistant chat open
3. `transactions.png` — Transactions page (quick-add + list)
4. `money.png` — Money page (wallets, recurring, splits, challenges)

_Tips: use a 1440×900 browser window, light theme, hide bookmarks
bar; on Windows use Win+Shift+S. Then reference them like
`![Dashboard](docs/screenshots/dashboard.png)`._

## Features

- **AI money assistant** — floating chat that answers from your real
  numbers ("Where did I spend most?", "How are my budgets?", "Can I
  afford a ₹5,000 phone?"). With a `GEMINI_API_KEY` it uses Gemini over a
  compact summary the backend computes (the AI never guesses figures);
  without a key it still answers common questions deterministically.
  Type "250 swiggy" in chat to add an expense with one confirmation tap.
- **Quick add** — one-line entry on the dashboard and transactions page:
  "paid 500 for groceries yesterday" is parsed into amount, category,
  payment method and date, then confirmed before saving.
- **Wallets** — bank / UPI / cash / card wallets with opening balances,
  live computed balances and a default wallet for new transactions.
- **Recurring expenses** — rent, subscriptions and bills (weekly or
  monthly) that auto-add as transactions when due, idempotently, with
  upcoming dues on the dashboard.
- **Split expenses** — split a bill equally with friends and track who
  still owes you, with settle-up marking.
- **No-spend streaks** — GitHub-style spending heatmap (last 119 days)
  and a current no-spend streak counter.
- **Auto-categorisation** — as you type a note, the form suggests a
  category learned from your own history first ("you used this 6×
  before"), then keyword rules, then Gemini for ambiguous notes.
  Quick-add uses the same learned mapping.
- **Receipt scan** — photograph a bill (drag/drop or file picker) and
  Gemini vision extracts amount, date, merchant and category into a
  confirmation form. Images are processed in memory and never stored.
  Needs a `GEMINI_API_KEY`; without one you get a clear message and
  manual entry.
- **"Can I afford this?"** — dashboard card that checks a price against
  this month's savings, remaining budget, wallet balance and goal delay
  (comfortable / tight / not advisable), with deterministic math.
- **Monthly money story** — a narrative card for any month: kept vs
  spent, top categories, biggest change vs last month, budget wins,
  no-spend days and closest goal. Gemini rephrases it when a key is set.
- **Anomaly alerts** — unusually large transactions, category spending
  spikes, possible duplicates and fast-burning budgets, dismissible
  (dismissals persist in the database).
- **Savings challenges & badges** — save-20%, no-spend streaks and more
  on the Money page, tracked automatically.
- **Export** — filtered transactions as CSV, a real PDF monthly
  report (summary, category table with share bars, budgets, goals,
  largest transactions), plus a print-friendly HTML report.
- **CSV import** — upload a bank-statement CSV (Debit/Credit columns,
  DD/MM/YYYY dates, ₹ amounts, preamble lines tolerated) or this
  app's own export; preview parsed rows with duplicate flags and
  learned category suggestions, tick what to add, confirm. Sample
  template downloadable from the import dialog.
- **Deployment-ready** — single Docker image serves API + frontend
  from one origin; `docker-compose.yml` adds MySQL 8 with a
  persistent volume and healthchecks. Production hardening: security
  headers, auth rate limiting, graceful shutdown, DB-aware
  `/api/health`. See [DEPLOYMENT.md](DEPLOYMENT.md).
- **Payment methods** — Cash / UPI / Card / Bank Transfer on every
  transaction, with filters and a "How you paid" dashboard breakdown.

- **Dashboard** — spent this month and this year, income, savings and
  savings rate, budget left, 6-month income-vs-spending trend, category
  breakdown, recent transactions, goal progress and budget warnings.
  Month picker to review any month.
- **Transactions** — add, edit and delete income/expenses; search and
  filter by type, category and month; pagination.
- **Categories** — sensible defaults (Food, Travel, Shopping, Education,
  Bills, Entertainment, Health, Groceries, Salary and more) plus your own
  custom categories.
- **Goals** — target amount and date, contributions, progress percentage,
  required monthly saving, and on-track / behind / completed status.
- **Budgets** — monthly limit per category with spent-vs-limit bars,
  warning at 80% and an overspent state.
- **Demo account** — one click on the login page loads realistic sample
  data across the last six months. Clearly labelled as demo data.
- **Design** — calm blue palette (`#E3F2FD` tints, `#90CAF9` secondary,
  `#2196F3` primary, `#0D47A1` deep) with white cards and deep navy-ink
  text in light mode, deep-navy dark mode, animated stat count-ups, trend
  arrows, staggered card entrances, progress bars and a typing-indicator
  chat drawer, responsive layout (sidebar on desktop, bottom navigation
  on mobile), Indian number formatting (₹1,64,300), empty/loading/error
  states.

## Architecture

```mermaid
flowchart LR
    subgraph Frontend["Frontend — React + Vite + Tailwind"]
        UI[Pages: Dashboard, Transactions, Goals, Budgets, Money]
        API[Axios API layer + JWT]
    end
    subgraph Backend["Backend — Node + Express"]
        MW[Auth middleware]
        CTRL[Controllers]
        UTIL[Finance helpers]
    end
    DB[(MySQL)]
    UI --> API --> MW --> CTRL --> DB
    CTRL --> UTIL
```

See [docs/architecture.md](docs/architecture.md) for the data model and
design decisions.

## Getting started

### Prerequisites

- Node.js 18+
- MySQL 8 (or MariaDB) running locally

### Backend

```bash
cd backend
cp .env.example .env   # fill in your MySQL credentials and a JWT secret
npm install
npm run dev            # http://localhost:5000
```

The schema and default categories are created automatically on first boot.
Upgrading from Phase 1 or 2 is safe: new tables/columns are added additively
and existing data is untouched.

### AI assistant setup (optional)

The assistant works out of the box in fallback mode. For full Gemini chat,
get a free API key from [Google AI Studio](https://aistudio.google.com/apikey)
and add it to `backend/.env`:

```bash
GEMINI_API_KEY=your-key-here
# GEMINI_MODEL=gemini-2.0-flash   # optional override
```

Restart the backend. The key stays server-side; the browser never sees it,
and only computed aggregates (totals, category/budget/goal summaries) are
sent to Gemini — never your raw transaction list.

### Frontend

```bash
cd frontend
cp .env.example .env   # VITE_API_URL=http://localhost:5000/api
npm install
npm run dev            # http://localhost:5173
```

Open the app and click **Try the demo account**, or register your own
account.

## Environment variables

Backend (`backend/.env`):

| Variable | Purpose |
| --- | --- |
| `PORT` | API port (default 5000) |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | MySQL connection |
| `JWT_SECRET` | Secret used to sign auth tokens |
| `JWT_EXPIRES_IN` | Token lifetime (optional) |
| `CORS_ORIGIN` | Allowed frontend origin(s), comma-separated |
| `GEMINI_API_KEY` | Optional — enables full AI chat, receipt scan, AI phrasing |
| `GEMINI_MODEL` | Optional Gemini model override (default `gemini-2.0-flash`) |
| `NODE_ENV` | `production` enables security headers + JWT secret check |
| `TRUST_PROXY` | `1` behind nginx/Caddy/PaaS load balancer |
| `SERVE_FRONTEND` | `0` disables serving the built frontend from Express |

Frontend (`frontend/.env`):

| Variable | Purpose |
| --- | --- |
| `VITE_API_URL` | Backend API base URL |

Never commit real `.env` files — only `.env.example` with placeholders.

## API

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/api/health` | Health check |
| POST | `/api/auth/register` | Create account |
| POST | `/api/auth/login` | Log in |
| POST | `/api/auth/demo` | Demo account login with sample data |
| GET | `/api/auth/me` | Current user |
| GET/POST | `/api/transactions` | List (search/filter/paginate) / create |
| PUT/DELETE | `/api/transactions/:id` | Update / delete |
| GET/POST | `/api/categories` | List / create custom category |
| PUT/DELETE | `/api/categories/:id` | Update / delete own category |
| GET/POST | `/api/goals` | List / create goal |
| PUT/DELETE | `/api/goals/:id` | Update / delete goal |
| POST | `/api/goals/:id/contributions` | Add a contribution |
| GET/POST | `/api/budgets` | List / create budget |
| GET | `/api/budgets/status?month=YYYY-MM` | Spent vs limit per category |
| PUT/DELETE | `/api/budgets/:id` | Update / delete budget |
| GET | `/api/dashboard/summary?month=YYYY-MM` | Dashboard aggregates (incl. wallets, recurring, streak, heatmap) |
| GET/POST | `/api/wallets` | List with balances / create wallet |
| PUT/DELETE | `/api/wallets/:id` | Update / delete wallet |
| GET/POST | `/api/recurring` | List / create recurring expense |
| PUT/DELETE | `/api/recurring/:id` | Update / delete recurring expense |
| POST | `/api/recurring/:id/run` | Add this occurrence now and advance |
| GET/POST | `/api/splits` | List splits + balances / create split |
| PUT | `/api/splits/:id/participants/:participantId` | Mark settled / unsettled |
| DELETE | `/api/splits/:id` | Delete split |
| POST | `/api/ai/chat` | AI assistant (Gemini or fallback; quick-add aware) |
| POST | `/api/ai/parse-quick-add` | Parse "250 swiggy" into a transaction draft |
| POST | `/api/ai/suggest-category` | Category suggestion (history → keywords → Gemini) |
| POST | `/api/ai/receipt-scan` | Extract amount/date/merchant/category from a receipt image |
| POST | `/api/ai/affordability` | "Can I afford this?" verdict with goal impact |
| GET | `/api/ai/money-story?month=YYYY-MM` | Monthly narrative summary |
| GET | `/api/ai/anomalies` | Unusual-spending alerts |
| POST | `/api/ai/anomalies/dismiss` | Dismiss an alert permanently |
| GET | `/api/ai/challenges` | Savings challenges + badges |
| GET | `/api/ai/export/transactions.csv` | Filtered CSV export |
| GET | `/api/ai/export/monthly-report?month=YYYY-MM` | Print-friendly monthly report (Save as PDF) |
| GET | `/api/ai/export/monthly-report.pdf?month=YYYY-MM` | Real PDF monthly report download |
| POST | `/api/transactions/import` | CSV import preview (parse, duplicates, category suggestions) |
| POST | `/api/transactions/import/confirm` | Insert selected import rows (one DB transaction) |
| GET | `/api/transactions/import/template` | Sample import CSV download |

All endpoints except health and auth require a `Bearer` JWT. Every user's
data is scoped to their account.

## Deployment

Docker (app + MySQL, one command):

```bash
cp .env.example .env   # set MYSQL_PASSWORD, MYSQL_ROOT_PASSWORD, JWT_SECRET
docker compose up -d --build
# open http://localhost:5000
```

Full guide — VPS with HTTPS, PaaS options, env vars, backups,
pre-launch checklist: [DEPLOYMENT.md](DEPLOYMENT.md).

## Tests

```bash
cd backend
npm test   # 46 unit tests: finance logic, quick-add parser, assistant
           # fallback, recurring dates, split math, streaks,
           # categorisation, affordability, anomalies, money story,
           # challenges, receipt validation, CSV export + import
           # parsing/dedupe, PDF generation, rate limiting
```

## Roadmap

- ~~Phase 2 — Smart money + AI assistant~~ ✅ done (quick-add, recurring,
  payment methods, multi-wallet, splits, no-spend streaks, Gemini chat
  with affordability checks).
- ~~Phase 3 — AI depth~~ ✅ done (auto-categorisation, receipt scan,
  affordability check, money story, anomaly alerts, challenges & badges,
  CSV / monthly-report export).
- ~~Phase 4 — Polish~~ ✅ done (CSV import with duplicate detection,
  real PDF report, Docker + docker-compose packaging, production
  hardening, DEPLOYMENT.md). Remaining manual steps: screenshots,
  GitHub push, and choosing a host — see DEPLOYMENT.md.

## Author

**Ayush Kumar** — [github.com/Ayushkr-work](https://github.com/Ayushkr-work)
· work.ayushkr@gmail.com
