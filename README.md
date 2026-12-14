# LendLoop — Neighborhood Tool-Lending Board

> *"Borrow what you need. Lend what you don't."*

LendLoop is a security-minded neighborhood tool-lending application built with **Next.js (App Router)**, **TypeScript**, **Clerk**, **Convex**, and self-hosted **n8n** workflow automation.

---

## Architecture Overview

```text
Browser (Next.js App Router + Clerk Auth)
   │  Clerk JWT (verified by Convex)
   ▼
Convex Backend (Schema + RBAC Queries/Mutations + HTTP Actions)
   ├── Public read-only query (`tools:listPublicAvailable`) -> name & category ONLY
   ├── Authenticated queries/mutations (`tools:*`, `loans:*`, `users:*`) -> strict server-side RBAC
   ├── Outbound webhook action (`automation:notifyRequestChange`) -> HMAC-SHA256 signed POST
   └── Signed HTTP endpoints (`GET /api/n8n/overdue-loans`, `POST /api/n8n/reminder-status`)
          │
          ▼  Bidirectional HMAC-SHA256 + 5-min replay window + Idempotency keys
Self-hosted n8n (Docker Compose)
   ├── Workflow 1: Request Notification (`n8n/workflows/request-notification.json`)
   ├── Workflow 2: Daily Overdue Reminders (`n8n/workflows/overdue-reminders.json`)
   └── Workflow 3: Error Handler (`n8n/workflows/error-handler.json`)
```

---

## Local Setup

### 1. Prerequisites
* Node.js 20+ and npm
* Docker & Docker Compose (for local n8n)
* A free [Clerk](https://clerk.com) application (with a **Convex** JWT template enabled)
* A free [Convex](https://convex.dev) project

### 2. Install dependencies & configure environment variables

```bash
npm install
cp env.sample .env.local
cp env.sample .env
```

Fill in `.env.local` (Next.js) and `.env` (Docker Compose for n8n). Generate a shared 32-byte HMAC secret:

```bash
openssl rand -hex 32
```

Set the same `N8N_HMAC_SECRET` in:
1. `.env` (for n8n Docker Compose)
2. Convex Dashboard → **Settings → Environment Variables**, along with:
   * `CLERK_JWT_ISSUER_DOMAIN` (from your Clerk Convex JWT template)
   * `N8N_WEBHOOK_URL` (for local n8n exposed via tunnel or n8n Cloud, e.g. `https://<tunnel>/webhook/lendloop-request-notification`)

### 3. Start Convex & Next.js

```bash
# Terminal 1 — sync Convex schema & functions
npx convex dev

# Terminal 2 — start Next.js App Router
npm run dev
```

### 4. Start n8n locally & import workflows

```bash
docker compose up -d
```

Open `http://localhost:5678`, then import the three exported workflows from `n8n/workflows/`:
1. `n8n/workflows/error-handler.json` (import first so error workflow ID `lendloop-error-handler` is available)
2. `n8n/workflows/request-notification.json`
3. `n8n/workflows/overdue-reminders.json`

Activate all three workflows. If `N8N_NOTIFICATION_WEBHOOK_URL` is left blank, n8n logs structured mock notifications to stdout and writes `"mocked"` status back to Convex so you can see recent automation activity directly on each loan card in the UI.

### 5. Run verification checks

```bash
npm test          # Vitest unit tests (RBAC, data minimization, HMAC, idempotency)
npm run typecheck # Strict TypeScript check
npm run build     # Next.js production build
```

---

## Security & Data-Minimization Decisions

1. **Strict Server-Side RBAC in Convex (never UI-only):**
   * Every authenticated query and mutation resolves the caller from `ctx.auth.getUserIdentity()` (verified Clerk JWT) and maps it to the `users` table—client-supplied user IDs or roles are never trusted.
   * `admin` role is derived from the verified Clerk JWT `role` claim (or persisted admin record), defaulting to `user`.
   * Pure authorization guards in `convex/lib/security.ts` enforce:
     * Only the listing owner can edit a tool (`assertCanEditTool`).
     * Only the listing owner or an `admin` can delete a tool (`assertCanDeleteTool`).
     * Users cannot borrow their own tool or an unavailable tool (`assertCanBorrowTool`).
     * Only the lender can approve or decline a pending request (`assertCanRespondToLoan`).
     * Only the lender or borrower of an approved loan can mark it returned (`assertCanMarkReturned`).
     * Only `admin` can view all loans or toggle `Trusted Lender` (`assertAdmin`).
2. **Data Minimization:**
   * Unauthenticated visitors calling `tools:listPublicAvailable` receive **only** `{ id, name, category }`—owner IDs, names, descriptions, and loan history are stripped at the query boundary.
   * Outbound webhooks to n8n carry only opaque IDs (`loanId`, `recipientUserId`), `toolName`, `status`, `startDate`, `endDate`, and `idempotencyKey`. No emails, phone numbers, street addresses, or secrets leave Convex.
3. **Bidirectional Webhook Authentication & Replay Protection:**
   * Both Convex → n8n and n8n → Convex sign `<unix_timestamp>.<raw_body>` with **HMAC-SHA256** (`X-LendLoop-Signature` + `X-LendLoop-Timestamp`), verified with constant-time comparison and a **5-minute replay window**.
   * No secrets are hardcoded in source code or exported n8n workflow JSONs; all secrets come from environment variables.
4. **Idempotency & Error Visibility:**
   * Every notification and overdue reminder carries a deterministic `idempotencyKey` (e.g. `overdue:<loanId>:<YYYY-MM-DD>`) indexed in Convex (`automationLogs.by_idempotency_key`). Retries return `{ deduplicated: true }` without creating duplicate reminders or log rows.
   * Outbound Convex actions retry up to 3 times with backoff and record `"failed"` status on exhaustion; n8n workflows have `retryOnFail` enabled and route unhandled failures to `LendLoop - Error Handler` so no automation fails silently.

---

## What I Would Change to Run This in Production

1. **Secret Management & Key Rotation:** Move shared HMAC secrets and Clerk/n8n keys into a managed secrets store (e.g., AWS Secrets Manager / Doppler) with dual-key HMAC verification (`current` + `previous` secret) to allow zero-downtime key rotation.
2. **Hardened n8n Deployment:** Run n8n behind a TLS-terminating reverse proxy (or private VPC/Tailscale tunnel) with PostgreSQL as n8n's backing database instead of SQLite, queue mode with Redis workers, and IP allowlisting between Convex and n8n.
3. **Audit Logging & Observability:** Stream structured security and automation events (RBAC denials, webhook signature failures, failed n8n runs) to Datadog/Sentry with alerting on repeated 401s or failed reminder batches, scrubbing any PII before ingestion.
4. **Rate Limiting & Input Hardening:** Add per-user rate limits on tool creation, borrow requests, and HTTP webhook endpoints, plus strict Content Security Policy (CSP) headers in Next.js.
5. **Real Notification Delivery & Preferences:** Store user notification channels (email/push) in a separate privacy-scoped table resolved only inside a dedicated notification service (never exposed to general queries), with user opt-in/out preferences and delivery receipts.
6. **Transactional Overlap Prevention:** Add date-range overlap checks on approved loans per tool so future bookings can be scheduled cleanly without double-booking.
