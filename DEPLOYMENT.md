# ToolNest Deployment & Operations Guide

ToolNest runs two coordinated Node.js services behind a reverse proxy or Next.js rewrite proxy:

1. **Frontend (`frontend/`)** — Next.js 16 App Router (`next start` on port `3000`). Processes all PDF, image, and text files locally in the browser and proxies `/api/*` to the backend via `BACKEND_INTERNAL_URL`.
2. **Backend (`backend/`)** — Express 5 API server (`server.js` on port `4000`) backed by SQLite (`node:sqlite`, WAL mode) for authentication sessions, user-owned saved presets, and minimal metadata history.

---

## Vercel API with Turso and Razorpay Test Mode

The Express function in `backend/api/index.js` uses remote libSQL. Its database
lives outside the deployment. The local server and automated tests still use
SQLite. Keep the API and frontend in separate Vercel projects. Deploy only the
`backend` directory to the API project and keep data, backups, and secrets out
of the build context.

1. Connect the Turso integration to the API project in production only. Set
   `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` there. Configure separate strong
   `SESSION_SECRET` and `CSRF_SECRET` values and the exact HTTPS frontend origin
   in `CORS_ORIGIN` and `PUBLIC_APP_URL`.
2. Supply the API project with the Razorpay Test Mode key ID, key secret,
   plan ID, and webhook secret listed below. This function rejects live keys.
   Subscribe to `payment.captured`, `order.paid` and subscription lifecycle
   events at the API origin plus `/api/billing/razorpay/webhook`. Leave all
   provider secrets off the frontend and out of Git.
3. With the intended Turso environment loaded securely, run
   `npm --prefix backend run migrate:remote`. Before a migration, stop writes
   and retain a consistent SQLite backup obtained using the SQLite backup API.
   Confirm which snapshot the owner has designated as authoritative.
4. Import only the approved backup using
   `node backend/db/importSnapshot.js /absolute/path/to/backup.sqlite`.
   The importer checks the schema, foreign keys, original pass dates and
   all application rows including binary file contents before committing.
   Imported browser sessions are revoked, so sign in again. The default
   requires an empty destination. Only use `--append` after checking existing
   rows, for example after isolated checkout testing. Any ID, email, or other
   unique key conflict rolls back the entire import. The import fits small
   snapshots in a single libSQL transaction. If provider limits are exceeded,
   inspect the destination and prepare a separate staged migration.
5. Check `/api/ready`, `/api/pro/plan`, paid access, file retrieval and
   Test Mode checkout with a separate account before switching traffic.
   Record the old deployment for rollback. Point the frontend's production
   `BACKEND_INTERNAL_URL` at the verified API origin and promote the tested
   deployment. Check the same paths through the public frontend and confirm
   that signed deliveries get 2xx. Keep the backup until reconciliation is
   complete. Never roll back to an empty ephemeral database.

### My private files

Connect a **private** Vercel Blob store to the API project in the same region.
Keep `BLOB_READ_WRITE_TOKEN` on the API only. Use a separate store for staging.
Apply `006_private_uploads.sql` with the remote migration command before
deploying the API, then deploy the frontend. Existing file rows stay in Turso.
Local SQLite development works without a Blob token.

For files over 2 MiB, the API reserves space for one hour and authorizes a
direct upload to a single random object path. Uploads over 8 MiB use multipart
transfer. The API checks ownership, size, content type and signature before
retaining the file. Unfinished objects expire after one day. Downloads stream
through the authenticated API. The 100 MiB file limit and 1 GiB account quota
are subject to the shared store capacity. Monitor usage in the Vercel project.

Use a separate test account to upload a PDF and a PNG in **Dashboard → My
private files**. Sign out and back in, compare the SHA-256 of each download
with the original, then delete those test files. For disaster recovery keep
the private objects and the matching database backup together. The database
alone contains only references to the large files.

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

## Account email and invitations

Apply migration 007 before deploying the API. Existing accounts can continue to
sign in and request verification from Dashboard. Session checks use verified
addresses in a separate table. Recovery links expire after 30 minutes,
verification links after 24 hours and invitations after seven days. Each
recovery or verification link is single-use. Resetting the password revokes
the account's sessions. Account links are excluded from backup restores.

Set `PUBLIC_APP_URL` to the canonical HTTPS site and keep `RESEND_API_KEY`
and `INVITE_FROM_EMAIL` in the API deployment only. With the test sender
`onboarding@resend.dev`, set `TEST_EMAIL_RECIPIENT` to the Resend account
address. Other users can join by private invitation link while email is
restricted. Never share a password reset or verification link with support.

For public email, verify the sender domain in Resend, configure the DNS
records it supplies, and use an address on that domain as `INVITE_FROM_EMAIL`.
Check the sending key is authorized for that domain. Redeploy the API and
check verification, recovery, and invitations using separate test inboxes.
Update the support page once general delivery has been verified.

The homepage uses `GOOGLE_SITE_VERIFICATION` on the frontend. Keep
`NEXT_PUBLIC_SITE_URL` set to the canonical origin. Verify a new property
and submit its sitemap if the site later moves to a custom domain.

Billing remains in Razorpay Test Mode. Before collecting money, complete
merchant and website approval, review policies and refund terms, separate
test orders from live billing, and provision a matching live plan, key pair
and webhook secret. The current API intentionally rejects live keys.
