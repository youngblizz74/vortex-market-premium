# Vortex Premium Market — Security Hardening Review

**Review date:** 2026-12-23  
**Branch:** `security/hardening-2026-12`  
**Repository:** `youngblizz74/vortex-market-premium`  
**Release decision:** NOT READY for a production marketplace launch yet.

This review covers the public marketplace, standalone Admin Console, Express API, Firebase Authentication integration, Firestore Security Rules, payments, VIP/Seller entitlements, rewards, uploads/downloads, payout handling, and Cloud Run deployment assumptions.

## Changes made on this branch

- Require a verified email for the bootstrap administrator in Firestore rules.
- Require ownership for the referral-counter wallet update path.
- Prevent clients from directly creating VIP/Seller memberships, payment ledger entries, completed VIP orders, token redemptions, and non-free app unlocks.
- Restrict reward-wallet mutations and VIP offer quota changes to trusted Admin/backend writers.
- Restrict user-created notifications to the user's own supported notification types; public release/update notices are Admin-only.
- Require sign-in before issuing an APK download token and restrict merchant WhatsApp diagnostics to Admin.
- Restrict audit-log creation and order creation to Admin/backend workflows.
- Restrict payout requests to pending status; a client can no longer mark a payout as completed.
- Disable simulated VIP/Seller payment verification and VIP product-order completion in production.
- Disable production sandbox payment confirmations and silent sandbox fallbacks.
- Verify Stripe webhooks against the exact raw request body and enforce a five-minute timestamp tolerance.
- Reject PayPal webhooks until official PayPal webhook signature verification is implemented.
- Require Admin authentication for storage diagnostics and webhook-status endpoints.
- Stop returning the full Admin email from the public OTP status endpoint.
- Block direct `/admin` and `/admin.html` access before production static-file serving.
- Add `X-Frame-Options: DENY` via Helmet.
- Require persistent production signing secrets: `DOWNLOAD_TOKEN_SECRET` and `VIP_RECEIPT_SECRET`, each at least 32 characters.
- Add a GitHub Actions workflow for dependency installation, TypeScript checking, and production build.

## Production blockers — resolve before enabling marketplace commerce

### 1. Payment verification and fulfilment

The current VIP and Seller verification handlers can issue signed success proofs without an independently confirmed provider capture. They are now disabled in production. The VIP product-order completion simulator is also disabled.

Payment initiation is not the same as payment capture. Stripe currently creates a PaymentIntent; PayPal creates an order. The app still needs secure client confirmation/capture, server-side provider verification, idempotent fulfilment, and durable order persistence. PayPal webhook verification is deliberately rejected until the official verification API is implemented. Stripe webhook signature verification was hardened, but it is not yet connected to durable entitlement fulfilment.

**Do not re-enable these endpoints or advertise paid subscriptions until this work is completed and tested with provider sandbox and live credentials.**

### 2. Entitlement and rewards writes

Firestore Rules now block client-side writes that could forge VIP/Seller subscriptions, payment ledgers, VIP orders/redemptions, token balances, non-free unlocks, and offer quota counters. Existing client services still attempt some of these writes, so those purchase/reward flows will fail safely until they are moved to trusted server-side transactions.

Implement server-authoritative operations using the Cloud Run service identity / Firebase Admin SDK (or a trusted Cloud Function), with verified Firebase ID tokens, ownership checks, provider-verified payment records, transactions, idempotency, and audit trails. Do not loosen the rules back to accepting arbitrary client-supplied proof strings.

### 3. Payout fulfilment

User-created payout requests are now always pending. Automatic payout completion must remain disabled until the server initiates a real transfer with a supported payout provider, verifies its result, and records the provider transaction reference. An Admin toggle by itself is not evidence that money was sent.

### 4. File storage and uploads

APK and image files are written to the local `storage/` directory. The `GCS_BUCKET_NAME` and `PUBLIC_STORAGE_BASE_URL` settings are currently surfaced in diagnostics, but this server code does not implement durable GCS object storage. Cloud Run local files are not a durable multi-instance storage layer.

Chunk-upload sessions and mobile-money transaction state are also kept in process memory. They can be lost on restart and are not shared across Cloud Run instances.

Before production uploads, migrate files to Cloud Storage, store upload/session metadata durably, apply per-user quotas, verify seller/Admin authorization server-side, scan packages, and test downloads across multiple instances.

### 5. Download authorization

The download-token endpoint now requires a signed-in Firebase user. However, it still relies partly on app/access-policy fields supplied by the client and does not load the canonical app/package record server-side. Production authorization must derive pricing, VIP policy, release windows, ownership, and entitlement from trusted data. Never trust client-provided access policy as the source of truth.

### 6. Admin security

The hidden Admin path is only an obscurity measure. Firebase Admin authorization and Firestore Rules remain the actual controls. Keep the bootstrap Admin email verified, use a strong unique password and MFA, review every Admin document, and ensure server-side privileged operations use an authoritative Admin check. Do not expose service-account keys in the repository or frontend.

### 7. Secrets and deployment

Set these as Cloud Run secrets/environment variables before deploying this branch:

- `DOWNLOAD_TOKEN_SECRET` — persistent random value, at least 32 characters.
- `VIP_RECEIPT_SECRET` — a separate persistent random value, at least 32 characters.
- `ADMIN_EMAIL` — the exact verified administrator email.
- `ADMIN_OTP_SECRET` — separate random secret recommended for OTP hashing.
- Provider credentials and webhook verification secrets only after each provider integration is completed.

The server now intentionally refuses production startup if either signing secret is missing or too short. Never put real secret values in GitHub, source files, screenshots, or chat.

## Verification status

- Source changes committed to the security branch.
- No production deployment performed.
- No successful build or TypeScript check has been observed yet.
- No Firestore Rules Emulator tests have been run.
- GitHub Actions workflow added; no workflow run was returned for the workflow-creation commit.
- No live or sandbox payment, upload, download, payout, or Admin penetration tests have been run.

**Do not treat this branch as a completed security certification.** Merge and publish only after the remaining blockers are resolved and all automated/manual tests pass.
