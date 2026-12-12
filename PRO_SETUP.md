# Pro workspace and Razorpay setup

Implemented: authenticated cloud recipes, explicitly uploaded PNG logo kits (converted locally from PNG/JPEG/WebP), owner/member workspaces, email-bound invitation links with seven-day expiry, revocation and member removal, Razorpay checkout, payment signature verification, webhook verification and deduplication, billing refresh, and cancellation. Owners manage assets and billing; members read and apply shared assets. Free browser tools are unchanged. Image Pack Studio places a selected logo in the upper right, alongside an optional text watermark at the bottom right.

## Required external configuration

Configure Test Mode first using a separate workspace and database. Set the variables listed in `backend/.env.pro.example` on the backend. Keep secrets out of Git, chat, and frontend variables. Use the plan ID from the same mode as the API keys. The default cycle limit is 120 payments and the default workspace capacity is five people including the owner. The monthly plan also sets the price of a one-time 30-day pass.

Configure the HTTPS webhook path `/api/billing/razorpay/webhook` with a separate signing secret matching `RAZORPAY_WEBHOOK_SECRET`. Select `payment.captured` and `order.paid` for one-time payments. For subscriptions select `subscription.activated`, `subscription.charged`, `subscription.pending`, `subscription.halted`, `subscription.cancelled`, `subscription.completed`, and `subscription.updated`. The proxy forwards the raw payload, signature and event ID. The backend checks the signature and fetches current provider state. Confirm a successful delivery returns HTTP 200 and that redelivery leaves the expiry unchanged.

Use Razorpay test checkout to verify a first charge, repeat charge, pending/halted state, end-of-cycle cancellation and a duplicate webhook delivery before switching to live keys. A public site/domain, Razorpay account activation, a priced plan, webhook delivery, and actual gateway testing remain operator setup. This task did not activate live billing.

## Mobile UPI checkout test

Run this from the repository root to check the deployed ToolNest site against Razorpay Test Mode.

```sh
npm --prefix frontend ci
npm --prefix frontend exec -- playwright install chromium
npm --prefix frontend run test:upi:mobile
```

The first two commands are for setup on a new checkout. On macOS the test uses installed Chrome when available. Playwright emulates an iPhone 16 in Chromium. No local server, database login or Razorpay secrets are needed.

The test checks the ₹100 Test Mode plan, creates a unique QA account and Free workspace, then selects **Pay once → Apps & UPI ID** and enters `success@razorpay` in Razorpay’s hosted form. It requires a test key before entering payment details. It checks the order callback, a 30-day expiry, no subscription, and Pro access after reloading. If checkout only offers a QR code, the test fails without switching methods.

Each run signs out and leaves its QA account, workspace and test transaction on the deployed site. Run it explicitly when checking a release. Routine CI runs the isolated billing tests in `frontend/e2e/upi-billing.spec.ts` and never needs to open hosted checkout.

## Workspace behavior

Open `/pro`, sign in, and create your workspace. An active subscription unlocks cloud assets and team invitations. In Image Pack Studio, name and save the current settings to the workspace. Other members/devices signed into that workspace can apply them. Logo uploads require an explicit checkbox and are visible to workspace members. Source photos/documents never upload. Recipe settings and logo files intentionally do upload, so the privacy page describes this exception.

Invites use the configured public app URL and Resend sender. If email delivery is unavailable, share the invitation link privately with the intended recipient. A recipient signs in with that email, pastes the link in `/pro`, and accepts. Tokens are stored hashed and are single-use. Owners can revoke pending invites and remove members immediately. The owner cannot be removed through the member endpoint. Removed members cannot fetch future assets, though already downloaded assets cannot be remotely revoked.

Cancellation retains access until the current paid cycle ends while Razorpay keeps the subscription active. Suspended or expired accounts cannot read/use cloud assets; owners can still manage membership and delete assets. Existing free presets/history remain independent of workspace billing.

## Deployment limits

This SQLite backend is intended for a single service instance with persistent storage. Checkout/reconciliation locks are process-local. Use a database-backed distributed lock and deployment-compatible database before running multiple backend replicas. Back up the database, including logo kits. Keep Razorpay secrets and database access private. Recipes are capped at 100 total assets per workspace, logos at roughly 300 KB, and membership at the configured seat limit. Account-level Free plan metadata is preserved; `/api/pro/workspaces` is the source of truth for workspace subscriptions.

References: https://razorpay.com/docs/payments/subscriptions/ and https://github.com/razorpay/markdown-docs/blob/master/webhooks/subscriptions.md

## Invitation email

Set PUBLIC_APP_URL to the public HTTPS frontend origin, INVITE_FROM_EMAIL to a sender on your verified Resend domain, and RESEND_API_KEY in the backend environment. Restart the backend after setting these values. An invitation keeps its manual share link if email delivery is unavailable. A localhost invitation opens on the recipient's own computer and is suitable only for same-machine testing.

## Private file storage

Signed-in users can upload PDFs and images from My private files, save a PDF Maker result or automatically save resized, compressed and merged files. The dashboard supports preview, download and deletion. Each result can be up to 100 MiB. The account quota is 1 GiB, subject to available shared capacity. Keep the database and private Blob store across deployments. See [My private files](DEPLOYMENT.md#my-private-files) for setup and recovery.
