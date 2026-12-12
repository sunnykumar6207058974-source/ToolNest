# ToolNest

Warm, browser-first PDF, image, and text utilities paired with an optional persistent Express workspace backend for saved presets and lightweight metadata history.

## Privacy Architecture

All file and text processing happens **100% locally in the browser** (`pdf-lib`, `pdfjs-dist`, HTML Canvas / `OffscreenCanvas`, `browser-image-compression`, `jszip`). Source files, file bytes, filenames, and editor text are never uploaded for processing, presets, or history.

- **Guests** have full access to all 5 core tools without signing in.
- **Signed-in users** get revocable `HttpOnly` cookie sessions (`bcryptjs` password hashing, SQLite persistence, CSRF protection, auth rate limiting) plus saved compression/resize presets and privacy-safe operation counts in `/dashboard`.

## Routes

- `/` — Homepage with live search & tool directory
- `/tools` — Filterable catalog
- `/tools/pdf-merger` — Merge, thumbnail, reorder, and export PDFs locally
- `/tools/pdf-compressor` — Light, Recommended, Strong PDF compression with honest size checks
- `/tools/image-compressor` — Quality mode & custom `KB`/`MB` target size optimizer + ZIP download
- `/tools/image-resizer` — Pixel dimensions, aspect lock/unlock, crop/stretch, `%` scale, social presets, optional KB/MB output limit, JPEG background fill + ZIP download
- `/tools/pdf-maker` — Arrange JPG, PNG and WebP photos into one A4 PDF with per-photo progress
- `/tools/word-counter` — 8 live metrics, adjustable reading/speaking speed, keyword density + TXT export
- `/dashboard` — Quick launch, saved presets manager, recently used presets, and activity history
- `/login`, `/signup`, `/pricing` — Account authentication and plan status (Pro marked Coming Soon)

## Local Setup

1. Install dependencies:
   ```bash
   npm --prefix backend install
   npm --prefix frontend install
   ```
2. Copy example env files:
   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env.local
   ```
3. Run database migrations:
   ```bash
   npm run backend:migrate
   ```
4. Start backend and frontend in separate terminals:
   ```bash
   npm run backend:dev
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000). Next.js proxies `/api/*` to the Express backend on `http://127.0.0.1:4000`.

## Verification Commands

- **Backend & Frontend unit tests**: `npm test`
- **TypeScript check**: `npm run typecheck`
- **ESLint**: `npm run lint`
- **Production build**: `npm run build`
- **Playwright E2E tests**: `npm run test:e2e`

For production configuration, HTTPS/proxy headers, health checks, and SQLite backup/restore procedures, see [DEPLOYMENT.md](./DEPLOYMENT.md).

## Image Pack Studio and Pro interest

`/tools/image-pack` adds a free beta for generating several sizes from each image, solid-background fitting or center cropping, text watermarks, consistent filenames, and ZIP exports with a CSV report. `/workflows` describes seller, creator, and client handoff workflows. `/privacy` explains the current data handling.

Image-pack recipes are saved only in the current browser (up to 10). They do not sync with account presets. Images stay local. Limits: 20 source images, 50 MB per image, 200 MB total input, six output sizes, 4096 px per side / 16 MP per output, 250 MB total encoded output, and 40 MP source images. Large batches can still be constrained by device memory. Animated inputs export a still frame. All outputs use a solid background.

The pricing page accepts Pro interest through `POST /api/pro-interest` using existing CSRF protection plus a five-submission-per-hour IP limit. Migration `002_pro_interest.sql` adds consented responses to SQLite. The backend must be running for submissions; no email is sent and no billing provider is connected. The endpoint intentionally has no public list/read method. See [MONETIZATION.md](./MONETIZATION.md) for validation priorities and launch prerequisites.

## Large photos and document upload limits

Image Resizer and Image Compressor accept valid JPG, PNG and WebP files without a fixed input MB cap. Actual capacity depends on browser/device memory; unsupported or damaged images cannot be processed. In Image Resizer, choose dimensions or percentage, select JPEG for typical document forms, and enable **Limit output file size** (for example, 100 KB). The limit is a maximum, not an exact file length. The tool reduces quality and then dimensions if necessary and reports the actual dimensions/size or an explicit warning if the target was not reached. Saved resize presets retain this optional limit. Original files are unchanged.

PDF Maker processes photos sequentially, optimizes them to 150 dpi A4 pages, and releases the working canvas between pages. It accepts mixed JPG/PNG/WebP batches and shows progress; there is no fixed input MB cap or fixed page count. Signed-in output files continue to use the existing private-file save path and its storage limits.

Browser regressions in `frontend/e2e/large-image.spec.ts` check real >5 MB and >10 MB inputs, downloaded files within KB/MB limits, readable JPEG output and aspect ratio, mixed-format PDFs, and recovery after a damaged image. `frontend/e2e/pdf-maker-mobile.spec.ts` covers 21 large JPG scans with `createImageBitmap` unavailable. Both run in ToolNest CI on every push/PR. Run locally after a production build:

```bash
npm --prefix frontend run test:e2e -- large-image.spec.ts pdf-maker-mobile.spec.ts
```
