# ToolNest: paid-value direction

Review date: 3 December 2026. Suggestions below are hypotheses to validate, not revenue forecasts.

## What the review found

The visual identity is coherent, guest tools are useful, and local file processing is a clear benefit. The original homepage described generic utilities and visual styling more than customer outcomes. The pricing page had an unavailable Pro button, with no way to learn who wanted Pro. The FAQ incorrectly assigned some already-free features to Pro.

A stronger starting customer is a small online seller, freelance content producer, or studio repeatedly preparing image collections. Their recurring job is creating consistent variants and delivering organized files, rather than merely resizing one picture.

## Implemented in this change

- Image Pack Studio at `/tools/image-pack`: multi-image, multi-size export; product/social/web starter recipes; custom sizes; padding or center crop; JPEG/PNG/WebP; quality; solid backgrounds; optional text watermark; safe naming; previews; individual downloads; organized ZIP and CSV report.
- Ten browser-local recipes, saved settings only. These do not sync to an account. Existing compressor/resizer account presets stay unchanged.
- Sample image, progress, cancellation, validation, partial-failure reporting, and an enlargement notice.
- Homepage promotion, searchable directory entry, workflow guides, data-handling explanation, plan comparison, and corrected Free/Pro descriptions.
- Pro interest form stores explicit contact consent, email, use case, and requested feature. It creates no subscription and sends no email. CSRF protection, a five-per-hour IP limit, and duplicate handling apply.

Image Pack Studio is a free beta. Existing core tools, account presets, and history remain free. Billing is still disabled; the new work is a usable candidate for a paid workflow, not a claim that customers will pay.

## Paid features to validate next

| Priority | Candidate | Customer value | Required work before selling |
| --- | --- | --- | --- |
| 1 | Cross-device image-pack recipes and reusable logo brand kits | Repeat a store or client’s exact export setup | Authenticated recipe persistence, logo handling, backup and deletion controls |
| 2 | Shared recipe libraries and client workspaces | Keep a small team’s exports consistent | Organizations, roles, invitations, ownership enforcement and team tests |
| 3 | Saved multi-step PDF/image jobs | Repeat common preparation tasks in one run | Explicit workflow schema, safe browser execution, error recovery |
| 4 | Review and approval links | Reduce client handoff and approval friction | Separate opt-in uploads, expiry, access controls, storage costs and revised privacy copy |

Do not advertise team libraries, logo watermarking, approval links, or automation as live until they exist. Browser-local safety limits are not paid entitlements. A browser-only paywall is not strong enforcement; charge for useful authenticated services and convenience, with entitlements checked on the server.

## Pricing experiment

For an India-focused individual audience, test a proposed ₹299–₹499/month creator plan after the first paid features work. Treat this as an interview/pilot hypothesis, not a price currently displayed or charged. Ask prospective customers about their recent workflow and spending before suggesting a number. Team pricing should wait until shared ownership and collaboration are delivered. Avoid lifetime promises while support and storage costs are unknown.

Primary-source market context: [iLoveIMG pricing](https://www.iloveimg.com/pricing) sells higher-volume processing and advanced capabilities; [Smallpdf pricing](https://smallpdf.com/pricing) includes individual and team plans. These show existing paid categories, not proven demand for ToolNest. Their offers and prices may change.

## A practical validation sequence

1. Invite ten relevant prospective customers to use a real batch, with their permission. Observe time spent, failed exports, naming needs, crop mistakes, and whether they return the next week.
2. Review Pro interest by use case and requested feature. A submitted email is interest, not a purchase.
3. Offer a clearly scoped paid pilot only once a requested paid feature is working. Look for actual payment and repeat usage before expanding into more unrelated tools.
4. Add checkout, verified/idempotent billing webhooks, cancellation, receipts, support contact, account deletion, and a complete business-specific privacy policy before charging.
5. Track successful pack generation, download completion, repeat use, and paid conversion using explicit privacy choices. Do not collect filenames, source files, watermark text, or document text. This change does not install analytics.

## Operating the interest list

Migration `002_pro_interest.sql` runs with the existing backend migration/startup flow. Entries live in `pro_interest`; no public listing endpoint exists. Review aggregate counts first through authorized database access. Restrict access to the database, establish a retention/deletion process, and provide a real support contact before a public launch. Do not send promotional messages without using the submitted consent and an unsubscribe mechanism. This implementation does not send messages or connect an email provider.
