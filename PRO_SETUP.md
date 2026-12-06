# Pro workspace and Razorpay setup

Implemented: authenticated cloud recipes, explicitly uploaded PNG logo kits (converted locally from PNG/JPEG/WebP), owner/member workspaces, email-bound invitation links with seven-day expiry, revocation and member removal, Razorpay checkout, payment signature verification, webhook verification and deduplication, billing refresh, and cancellation. Owners manage assets and billing; members read and apply shared assets. Free browser tools are unchanged. Image Pack Studio places a selected logo in the upper right, alongside an optional text watermark at the bottom right.

## Required external configuration

Pricing was deliberately left undecided. No paid plan was created and no transaction was made. Configure Razorpay Subscriptions in test mode first. Copy the variable names from backend/.env.pro.example to backend/.env and enter secrets locally, never in chat or frontend variables. Create a Razorpay recurring plan with your chosen currency, amount, and interval, then set RAZORPAY_PLAN_ID. The UI stays disabled until all four Razorpay variables are present. Publish the plan price, interval, total billing cycles and team allowance before enabling public checkout. Default cycle count is 120; default team capacity is five including the owner. These are configurable limits, not an announced offer.

Configure a public HTTPS webhook URL `/api/billing/razorpay/webhook` and subscribe to subscription lifecycle events including activated, charged, pending, halted, cancelled, completed and updated. The Next.js proxy forwards the raw payload and Razorpay signature/event-ID headers. Webhook secret is separate from API key secret. The handler validates the raw body signature and fetches the subscription's current authoritative state. An active status with a future current_end grants access. An authentication payment alone does not grant Pro. Stale events cannot reapply their old payload status. Failures remain retryable; event IDs are saved only after successful reconciliation.

Use Razorpay test checkout to verify a first charge, repeat charge, pending/halted state, end-of-cycle cancellation and a duplicate webhook delivery before switching to live keys. A public site/domain, Razorpay account activation, a priced plan, webhook delivery, and actual gateway testing remain operator setup. This task did not activate live billing.

## Workspace behavior

Open `/pro`, sign in, and create your workspace. An active subscription unlocks cloud assets and team invitations. In Image Pack Studio, name and save the current settings to the workspace. Other members/devices signed into that workspace can apply them. Logo uploads require an explicit checkbox and are visible to workspace members. Source photos/documents never upload. Recipe settings and logo files intentionally do upload, so the privacy page describes this exception.

Invite links are generated for a specified email and shared manually. No email provider is connected. A recipient signs in with that email, pastes the link in `/pro`, and accepts. Tokens are stored hashed and are single-use. Owners can revoke pending invites and remove members immediately. The owner cannot be removed through the member endpoint. Removed members cannot fetch future assets, though already downloaded assets cannot be remotely revoked.

Cancellation retains access until the current paid cycle ends while Razorpay keeps the subscription active. Suspended or expired accounts cannot read/use cloud assets; owners can still manage membership and delete assets. Existing free presets/history remain independent of workspace billing.

## Deployment limits

This SQLite backend is intended for a single service instance with persistent storage. Checkout/reconciliation locks are process-local. Use a database-backed distributed lock and deployment-compatible database before running multiple backend replicas. Back up the database, including logo kits. Keep Razorpay secrets and database access private. Recipes are capped at 100 total assets per workspace, logos at roughly 300 KB, and membership at the configured seat limit. Account-level Free plan metadata is preserved; `/api/pro/workspaces` is the source of truth for workspace subscriptions.

References: https://razorpay.com/docs/payments/subscriptions/ and https://github.com/razorpay/markdown-docs/blob/master/webhooks/subscriptions.md

## Invitation email

Set PUBLIC_APP_URL to the public HTTPS frontend origin, INVITE_FROM_EMAIL to a sender on your verified Resend domain, and RESEND_API_KEY in the backend environment. Restart the backend after setting these values. An invitation keeps its manual share link if email delivery is unavailable. A localhost invitation opens on the recipient's own computer and is suitable only for same-machine testing.

## Private file storage

Signed-in resize, compression and PDF merge results are saved in the user's private SQLite file collection. Keep the backend database on persistent storage across deploys. The dashboard supports download and deletion. Each saved result can be up to 100 MiB, with 1 GiB of private files per account.
