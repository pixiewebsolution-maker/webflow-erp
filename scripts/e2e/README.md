# End-to-end API tests

Plain Node scripts that drive the real API (and worker) over HTTP. Each prints `ok` / `FAIL` per check and exits non-zero on failure. Run them against a local stack (`pnpm services:start`, then API + worker running) with **SMTP_HOST empty**, so the worker prints emails to its console. Several scripts read that console log to find links in emails.

```bash
# The worker's console output must be saved to a file, e.g.:
node apps/api/dist/worker.js > worker.log
```

| Script | Covers | Run |
|---|---|---|
| `auth-team.mjs` | Signup, login, email verification, password reset, workspaces, invites, roles (42 checks) | `node scripts/e2e/auth-team.mjs http://localhost:4000/v1 worker.log` |
| `leads.mjs` | Pipelines, leads, board moves, scoring, CSV import/export, visibility, tenant isolation (69) | `node scripts/e2e/leads.mjs http://localhost:4000/v1 worker.log` |
| `booking.mjs` | Availability, booking pages, public booking, double-booking race, reschedule/cancel, emails (50) | `node scripts/e2e/booking.mjs http://localhost:4000/v1 worker.log` |
| `reminder.mjs` | A real "1 hour before" reminder email (takes ~80 s) | `node scripts/e2e/reminder.mjs worker.log` |
| `meta.mjs` | Facebook connect, Pages, forms, mapping, webhooks, backfill, merges, data deletion (37) | see below |

Use `http://localhost:3000/api/v1` instead to go through the Next.js proxy.

Signups are rate limited (10 per minute per IP). Running all suites back to back can hit that, so wait a minute between runs if you see signup errors.

## Meta tests (no real Meta app needed)

`fake-graph.mjs` imitates the parts of the Facebook Graph API we use, and checks `appsecret_proof` on every call.

```bash
node scripts/e2e/fake-graph.mjs 4900 test-secret
```

Start the API and worker pointed at it (environment variables override `.env`):

```bash
cd apps/api && META_APP_ID=test-app META_APP_SECRET=test-secret META_WEBHOOK_VERIFY_TOKEN=verify-me META_GRAPH_URL=http://localhost:4900 node dist/main.js
```

```bash
cd apps/api && META_APP_ID=test-app META_APP_SECRET=test-secret META_WEBHOOK_VERIFY_TOKEN=verify-me META_GRAPH_URL=http://localhost:4900 node dist/worker.js > worker.log
```

```bash
node scripts/e2e/meta.mjs http://localhost:4000/v1 apps/api/worker.log http://localhost:4900 test-secret verify-me
```

## Billing tests (no real Razorpay account needed)

`fake-razorpay.mjs` imitates the Razorpay plans, subscriptions and payments API, checks the API keys on every call, and can "pay" and send signed webhooks for a test.

```bash
node scripts/e2e/fake-razorpay.mjs 4910 rzp_test_key rzp_test_secret wh-secret http://localhost:4000/v1/webhooks/razorpay
```

```bash
cd apps/api && RAZORPAY_KEY_ID=rzp_test_key RAZORPAY_KEY_SECRET=rzp_test_secret RAZORPAY_WEBHOOK_SECRET=wh-secret RAZORPAY_API_URL=http://localhost:4910 PLATFORM_ADMIN_EMAILS=platform-admin@example.com node dist/main.js
```

```bash
node scripts/e2e/billing.mjs http://localhost:4000/v1 apps/api/worker.log http://localhost:4910
```

`billing.mjs` (52 checks) covers the 7-day trial, limited mode after it (first 3 leads, contact details only, everything else 402), monthly and yearly checkout, extra users, signature checks, renewals, failed payments, replayed webhooks, cancelling, and the admin dashboard numbers.

`send-meta-lead.mjs <leadId> "<name>" <email> <phone> <budget>` adds one lead to the fake server and delivers a signed webhook, which is handy for watching a lead arrive in the UI.
