# ToolNest Deployment & Operations Guide

ToolNest runs two coordinated Node.js services behind a reverse proxy or Next.js rewrite proxy:

1. **Frontend (`frontend/`)** — Next.js 16 App Router (`next start` on port `3000`). Processes all PDF, image, and text files locally in the browser and proxies `/api/*` to the backend via `BACKEND_INTERNAL_URL`.
2. **Backend (`backend/`)** — Express 5 API server (`server.js` on port `4000`) backed by SQLite (`node:sqlite`, WAL mode) for authentication sessions, user-owned saved presets, and minimal metadata history.

---

## 1. Environment Variables & Security

Copy the example files (never commit populated `.env` files):

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```

### Mandatory Production Backend Variables

- `NODE_ENV=production`
- `SESSION_SECRET`: 32+ random bytes (startup fails fast if missing or under 32 chars).
- `CSRF_SECRET`: 32+ random bytes (startup fails fast if missing or under 32 chars).
- `DATABASE_PATH`: Absolute path inside a mounted persistent volume (e.g. `/var/data/toolnest/toolnest.db`). Never place in `/tmp` or ephemeral container filesystems.
- `CORS_ORIGIN`: Exact production HTTPS origin(s), comma-separated (e.g. `https://toolnest.example.com`).
- `COOKIE_SECURE=true` and `TRUST_PROXY=1` when TLS terminates at an upstream reverse proxy (Nginx, Caddy, Cloudflare, AWS ALB).
- `COOKIE_SAME_SITE=lax` (recommended when frontend serves `/api/*` via same-origin proxy or Next.js `rewrites()`).

### Mandatory Production Frontend Variables

- `NEXT_PUBLIC_SITE_URL=https://toolnest.example.com` (used for canonical URLs, Open Graph, `sitemap.xml`, and `robots.txt`).
- `BACKEND_INTERNAL_URL=http://127.0.0.1:4000` (internal URL for Next.js `/api/*` proxy rewrites).

---

## 2. Database Migrations & Persistent Storage

SQLite schema migrations live under `backend/db/migrations/` and are tracked in the `schema_migrations` table.

Run migrations explicitly before starting a new release:

```bash
npm --prefix backend run migrate
```

`backend/server.js` also executes `runMigrations(db)` safely during boot inside `BEGIN IMMEDIATE` transactions. Mount persistent storage at the directory configured in `DATABASE_PATH` so `*.db`, `*-wal`, and `*-shm` files remain on durable disk across restarts and redeploys.

---

## 3. Build & Start Commands

Install dependencies:

```bash
npm --prefix backend ci --omit=dev
npm --prefix frontend ci
```

Build frontend production bundle:

```bash
npm --prefix frontend run build
```

Start services cleanly (e.g. systemd / Docker Compose / supervisor):

```bash
# Service 1: Backend API
PORT=4000 npm --prefix backend run start

# Service 2: Next.js Frontend
PORT=3000 npm --prefix frontend run start
```

### Reverse Proxy / HTTPS Notes

- Terminate TLS 1.2+ at Nginx/Caddy and forward `X-Forwarded-Proto: https` and `X-Forwarded-For` to both apps, or route `/api/*` directly to Express on `:4000` and all other paths to Next.js on `:3000`.
- Keep frontend and API on the same public origin (`https://toolnest.example.com`) so `HttpOnly; SameSite=Lax; Secure` cookies work cleanly without third-party cookie blocking.

---

## 4. Health Checks & Graceful Shutdown

- **Liveness**: `GET /api/health` -> `200 { "status": "ok" }`
- **Readiness**: `GET /api/ready` -> `200 { "status": "ready", "database": "connected", "migrationsCount": ... }` (`503` if DB probe or migrations fail)
- **Graceful Shutdown**: `backend/server.js` traps `SIGINT` and `SIGTERM`, stops accepting new connections via `server.close()`, closes the SQLite handle cleanly (flushing WAL), and exits cleanly within 10s.

---

## 5. SQLite Backup & Restore

Never copy a live WAL-mode SQLite file with plain `cp` while writes are occurring. Use SQLite's online `.backup` API:

### Online Backup

```bash
mkdir -p /var/backups/toolnest
sqlite3 /var/data/toolnest/toolnest.db ".backup '/var/backups/toolnest/toolnest-$(date +%F-%H%M).db'"
```

Verify backup integrity:

```bash
sqlite3 /var/backups/toolnest/toolnest-latest.db "PRAGMA integrity_check;"
```

### Restore Procedure

1. Stop the backend cleanly (`SIGTERM`) so all connections flush:
   ```bash
   systemctl stop toolnest-backend
   ```
2. Remove stale `-wal` and `-shm` sidecar files alongside the target DB, then copy the verified backup:
   ```bash
   rm -f /var/data/toolnest/toolnest.db-wal /var/data/toolnest/toolnest.db-shm
   cp /var/backups/toolnest/toolnest-latest.db /var/data/toolnest/toolnest.db
   ```
3. Run migrations (no-op if schema matches) and restart:
   ```bash
   npm --prefix backend run migrate
   systemctl start toolnest-backend
   curl -fsS http://127.0.0.1:4000/api/ready
   ```

---

## 6. Billing Status & Vercel + Render Split Deployment

Pro Workspace billing uses **Razorpay** (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_PLAN_ID`, `RAZORPAY_WEBHOOK_SECRET`). Use a matching key pair and plan from the same Razorpay mode. Check `/api/pro/plan` for `enabled: true`, a nonempty plan, the expected amount in minor units, and the correct `plan.testMode` flag. The pricing and workspace pages disable checkout when the plan cannot be read. Keep test payments on a separate database because a simulated payment can grant Pro.

### Deploying Frontend on Vercel + Backend on Render

1. **Backend on Render** (using `render.yaml` or a Web Service with Root Directory `backend`):
   - Requires **Node >= 22.13** (`backend/package.json` specifies `engines.node >= 22.13.0` for built-in `node:sqlite`).
   - Requires a **Render Paid Plan + Persistent Disk** mounted at `/var/data` (`DATABASE_PATH=/var/data/toolnest.db`). Render's Free tier uses an ephemeral disk and wipes SQLite on restarts/redeploys.
   - Set `CORS_ORIGIN` to your exact frontend origin(s), e.g. `https://yourdomain.com,https://www.yourdomain.com`, and `TRUST_PROXY=2`.
   - Check the mounted disk and take a verified backup before changing a running SQLite service. A blueprint in Git does not confirm the deployed disk exists.
   - Set `PUBLIC_APP_URL` to the public frontend origin. Configure `INVITE_FROM_EMAIL` and `RESEND_API_KEY` on the backend for email invitations.
   - Configure one webhook per environment at `https://<your-public-host>/api/billing/razorpay/webhook` using either the frontend proxy or the Render endpoint. See [Pro setup](PRO_SETUP.md) for events and checks.
2. **Frontend on Vercel**:
   - Set **Root Directory** to `frontend` in Vercel Project Settings.
   - Set `BACKEND_INTERNAL_URL` to your Render backend URL (`https://<your-render-service>.onrender.com`) and `NEXT_PUBLIC_SITE_URL` to your public domain (`https://yourdomain.com`).
   - **Important Vercel Proxy Limit**: Vercel Serverless Functions cap request/response bodies at **4.5 MB** by default (or 20 MiB opt-in via `VERCEL_SUPPORT_LARGE_REQUEST_BODY=1` on 4 GB memory). All browser tools (PDF Merge/Compress, Image Compress/Resize, Image Pack, Word Counter) run locally in the browser and are unaffected, while signed-in `/api/files` cloud saves above 4.5 MB through the Vercel proxy will return `413` unless routed to object storage or a non-serverless host.

## 7. Google Search Console

1. Add the exact HTTPS origin from `NEXT_PUBLIC_SITE_URL` as a URL-prefix property in [Search Console](https://search.google.com/search-console). Choose HTML tag verification.
2. Set `GOOGLE_SITE_VERIFICATION` in the Vercel production environment to the tag’s public `content` value only. Redeploy the frontend. The homepage includes the tag at build time.
3. Confirm the tag in the public homepage source, then select Verify. Keep the tag in place after verification.
4. Submit `/sitemap.xml` under Sitemaps. Check that its entries and the sitemap link in `/robots.txt` use the public origin. Repeat for a new origin if changing domains.
