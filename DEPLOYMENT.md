# Deployment guide

AI Finance Tracker is deployment-ready but **not deployed**. This guide
covers two paths when you're ready:

1. **Docker Compose on a VPS** — full control, one command, works anywhere.
2. **A PaaS (Render / Railway / Fly.io style)** — less server admin,
   usually a free or cheap tier to start.

> Free tiers and pricing change often. Treat the options below as
> guidance and check current limits on each provider's site before
> committing. Nothing here needs a paid plan to try.

## How the production build works

- One container serves everything: Express serves the API **and** the
  built React frontend from the same origin, so there is no CORS setup
  and no separate frontend host.
- MySQL 8 runs as its own service/container with a persistent volume.
- The schema and default categories are created automatically on first
  boot; upgrades are additive, so redeploying over an existing database
  is safe.
- `GET /api/health` reports API + database status (use it as the
  platform health check).
- Auth endpoints are rate-limited per IP; security headers are set;
  the server shuts down gracefully on SIGTERM.

## Environment variables

| Variable | Required | Notes |
| --- | --- | --- |
| `PORT` | no | Default 5000. PaaS platforms inject their own — the app reads it. |
| `NODE_ENV` | yes (prod) | Set to `production`. The server refuses to boot in production without a real `JWT_SECRET`. |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | yes | MySQL connection. With Docker Compose these are wired for you. |
| `JWT_SECRET` | yes | Long random string, e.g. `openssl rand -hex 32`. Never reuse the example value. |
| `JWT_EXPIRES_IN` | no | Default `7d`. |
| `GEMINI_API_KEY` | no | Free key from [Google AI Studio](https://aistudio.google.com/apikey). Enables full AI chat + receipt scan; without it the assistant uses deterministic fallback answers. |
| `GEMINI_MODEL` | no | Default `gemini-2.0-flash`. |
| `CORS_ORIGIN` | no | Only needed if the frontend is hosted on a different origin. Comma-separated list. |
| `TRUST_PROXY` | no | Set `1` behind nginx/Caddy or a PaaS load balancer so rate limiting sees real IPs. |
| `SERVE_FRONTEND` | no | `0` disables serving the built frontend from Express. |
| `AUTH_RATE_LIMIT_MAX` | no | Sign-in attempts per IP per 15 min (default 30). |

## Path 1 — Docker Compose on a VPS

Works on any small Linux VPS (the cheapest 1–2 GB RAM plans from
providers like Hetzner, DigitalOcean, Linode, or an Indian cloud such
as E2E Networks / Hostinger VPS are plenty). Budget roughly
₹400–₹800/month at typical prices — verify current pricing yourself.

```bash
# On the server (Ubuntu/Debian):
sudo apt update && sudo apt install -y docker.io docker-compose-v2 git
sudo usermod -aG docker $USER   # log out/in once

git clone <your-repo-url> ai-finance-tracker
cd ai-finance-tracker
cp .env.example .env
nano .env        # set MYSQL_PASSWORD, MYSQL_ROOT_PASSWORD, JWT_SECRET
docker compose up -d --build
curl http://localhost:5000/api/health
```

Then put HTTPS in front. The simplest option is
[Caddy](https://caddyserver.com) with automatic certificates:

```text
# /etc/caddy/Caddyfile
finance.yourdomain.example {
    reverse_proxy 127.0.0.1:5000
}
```

Set `TRUST_PROXY=1` in `.env` and `docker compose up -d` again.
Point your domain's DNS A record at the VPS first so Caddy can issue
the certificate.

**Updating:** `git pull && docker compose up -d --build` — the
database volume (`db-data`) is preserved.

**Backups:** `docker compose exec db mysqldump -u root -p ai_finance_tracker > backup.sql`
(copy the file off the server regularly).

## Path 2 — PaaS (Render / Railway / Fly.io)

These platforms build the included `Dockerfile` directly. General
steps (exact screens differ per provider):

1. Push this repo to GitHub (private is fine).
2. Create a **MySQL database** on the platform (Railway and Fly.io
   offer MySQL; on Render, use an external MySQL such as a free-tier
   hosted MySQL — check current availability, as free MySQL tiers
   come and go).
3. Create a **web service from the Dockerfile** in this repo root.
4. Set environment variables: `NODE_ENV=production`, `JWT_SECRET`,
   the `DB_*` values from your MySQL instance, `TRUST_PROXY=1`, and
   optionally `GEMINI_API_KEY`. Do **not** set `PORT` unless the
   platform tells you to — most inject it.
5. Set the health-check path to `/api/health`.
6. Deploy, open the URL, and click **Try the demo account** to verify.

Notes and honest caveats:

- Free tiers usually sleep when idle (first request is slow) and may
  have small database/storage limits. Fine for a portfolio demo;
  upgrade or use the VPS path for daily personal use.
- A single instance is assumed: the auth rate limiter is in-memory.
  If you scale to multiple replicas, move rate limiting to a shared
  store first.
- The demo account is public by design (one click, sample data). For
  a personal deployment you can leave it — it only ever shows demo
  data — but never put real finances in the demo account.

## AWS option (for later)

Since you're learning AWS: the same Docker image runs on a single
EC2 instance with Docker Compose (Path 1), or on ECS Fargate + RDS
MySQL when you want the managed version. EC2 + Compose is the
cheapest way to practise; remember to stop the instance when not
using it to control cost.

## Pre-launch checklist

- [ ] Strong unique `JWT_SECRET`, MySQL passwords set (not the examples)
- [ ] HTTPS enabled (Caddy or platform TLS)
- [ ] `TRUST_PROXY=1` behind a proxy
- [ ] `GEMINI_API_KEY` added if you want full AI features
- [ ] `/api/health` returns `{"status":"ok","database":"ok"}`
- [ ] Demo account loads; register → add transaction → dashboard works
- [ ] Database backup taken after first real data entry
