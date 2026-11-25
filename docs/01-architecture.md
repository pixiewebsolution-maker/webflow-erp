# Architecture

## 1. Repository layout

```
wtflo-crm/
├─ apps/
│  ├─ web/        Next.js: agency dashboard + public booking pages
│  └─ api/        NestJS: REST API, auth, webhook receivers
│     ├─ src/main.ts     HTTP server entry
│     └─ src/worker.ts   BullMQ job processors entry (no HTTP port)
├─ packages/
│  ├─ db/         Prisma schema, migrations, generated client
│  └─ shared/     Zod schemas, types, constants (used by web + api)
├─ deploy/nginx/  Nginx site config
├─ scripts/       deploy.sh, dev-services.ps1
├─ docs/
├─ ecosystem.config.cjs   PM2 process file
├─ turbo.json
└─ pnpm-workspace.yaml
```

The worker runs as a **separate process** (`node dist/worker.js`) so slow jobs (Meta fetches, emails, CAPI) never slow down the API. It lives in the same app as the API so it reuses all services directly: `CoreModule` (config, Prisma, BullMQ, mail, audit) is shared by both entry points.

## 2. Runtime picture

```
                  Internet
                     │
              ┌──────┴──────┐
              │ Nginx + TLS │  (Certbot / Let's Encrypt)
              └──┬───────┬──┘
   app.<domain>  │       │  api.<domain>
          ┌──────┴──┐ ┌──┴───────┐        ┌──────────────┐
          │ web     │ │ api      │◄──────►│ PostgreSQL   │ (existing DO DB)
          │ :3000   │ │ :4000    │        └──────────────┘
          └─────────┘ └──┬───────┘               ▲
                         │ enqueue               │
                     ┌───┴────┐   consume  ┌─────┴────┐
                     │ Redis  │◄──────────►│ worker   │
                     └────────┘            └────┬─────┘
                                                │
              Meta Graph API · Conversions API · Google Calendar · SMTP · WhatsApp API
```

All three Node apps run under **PM2** (auto-restart, start on boot, log rotation).

## 3. Multi-tenancy

- Every business table has `workspaceId`.
- The API resolves the current workspace from the session + `X-Workspace-Id` header and checks membership (`WorkspaceGuard`, which also loads the workspace's country and visibility settings).
- **Tenant guard** (`apps/api/src/prisma/tenant-guard.ts`): workspace data is queried through `prisma.tenant`, a Prisma client extension that *refuses* any top-level query on a tenant model (Lead, Pipeline, Stage, Tag, CustomField, Activity, Task, ScoringRule, LeadImport) that doesn't filter or set `workspaceId`. A forgotten filter fails loudly instead of leaking data. Nested writes and raw SQL aren't checked, so they're scoped by hand. Postgres Row-Level Security can be added later as a second layer.
- **Agent visibility**: with "Agents only see leads assigned to them" on, every lead query for an AGENT also filters `ownerId = me` (`leadScope()` in `apps/api/src/crm/lead-scope.ts`).
- Roles: `OWNER`, `ADMIN`, `AGENT`. Agents can be limited to leads assigned to them (workspace setting).

## 4. Auth

- Email + password (argon2id). Email verification, password reset, team invites by email.
- Session = random token in an httpOnly, Secure, SameSite=Lax cookie (`wtflo_session`); SHA-256 hash stored in `Session` table. 30 days, renewed while active.
- The browser calls `app.<domain>/api/*`; Next.js rewrites these to the API on `127.0.0.1:4000`. The cookie is first-party and no CORS is needed. `api.<domain>` is only for webhooks and health checks.
- Every route needs a session unless marked `@Public()` (global `AuthGuard`). Workspace routes add `WorkspaceGuard` (checks membership via `X-Workspace-Id`) and `@Roles(...)`.
- Rate limiting: 300 req/min per IP by default, 3–10/min on auth routes.

## 5. Integrations

### 5.1 Meta Lead Ads (leads in)

1. Admin clicks **Connect Facebook** → Facebook Login for Business (OAuth).
2. We exchange for a long-lived user token, list the Pages they manage, they tick which Pages to connect.
3. For each Page we store an encrypted Page access token and call `POST /{page-id}/subscribed_apps?subscribed_fields=leadgen`.
4. We list each Page's lead forms; admin maps each form → pipeline + starting stage, and maps form questions → lead fields (auto-suggested for email/phone/name).
5. When someone submits a form, Meta calls `POST api.<domain>/webhooks/meta`:
   - Verify `X-Hub-Signature-256` with the app secret. Reject if invalid.
   - Save the raw payload to `MetaWebhookEvent`, return `200` immediately.
   - Enqueue `meta.fetchLead` → worker calls `GET /{leadgen_id}` with the Page token, applies the field mapping, de-duplicates by email/phone, creates the lead, runs scoring + assignment, triggers automations.
6. **Safety net:** a scheduled job every minute (`META_POLL_EVERY_SECONDS`, default 60) pulls `/{form-id}/leads` since the last sync, so a missed webhook never loses a lead. Also used for the initial backfill (Meta keeps leads ~90 days).

Permissions to request in App Review (final list confirmed during app setup): `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata`, `pages_manage_ads`, `leads_retrieval`, `business_management`, plus `ads_read` for listing datasets (CAPI) and campaign names.

Meta also requires: a privacy policy URL, terms URL, and a **data deletion callback** endpoint — we build these in Phase 0.

### 5.2 Meta Conversions API (events out)

- Admin selects a dataset (pixel) in settings, or pastes a CAPI access token generated in Events Manager (fallback).
- Each stage can map to a CAPI event, e.g. `Qualified → "QualifiedLead"`, `Meeting Booked → "Schedule"`, `Won → "Purchase"` (with value).
- When a lead enters a mapped stage, enqueue `capi.send`:
  - `action_source: "system_generated"`, `event_time`, `event_id = <leadId>:<stageId>` (prevents duplicates)
  - `user_data`: Meta `lead_id` (when the lead came from Meta), SHA-256 hashed email / phone / name / city, normalised first
  - `custom_data`: `event_source: "crm"`, `lead_event_source: "Wtflo CRM"`, value/currency when set
- Every send is logged in `CapiEvent` with Meta's response; failures retry with backoff. Admin sees a log in settings and can use a test event code.

### 5.3 Google Calendar (per agent)

- Each agent can connect Google (OAuth, offline access). Scopes: `calendar.events` and `calendar.freebusy` (or `calendar.readonly` for listing calendars).
- Agent picks which calendars count as **busy** and which calendar new bookings are **written to**.
- **Slot calculation** = availability rules − date overrides − CRM bookings − Google busy times (FreeBusy query, cached ~60 s per agent).
- **On booking**: create the event in the agent's Google Calendar with the customer as attendee and an optional Google Meet link; store `googleEventId`. Reschedule/cancel updates the same event.
- If the agent has not connected Google, we send our own email invite with an `.ics` file (`METHOD:REQUEST`) instead.
- Google requires **OAuth consent screen verification** for calendar scopes — apply early (see roadmap).

### 5.4 Booking and double-booking prevention

- Public URL: `app.<domain>/book/<workspace-slug>/<event-type-slug>` (embeddable via iframe snippet).
- Booking is created in one transaction; a **Postgres exclusion constraint** on `(hostUserId, time range)` makes overlapping confirmed bookings for the same agent impossible, even when two people click the same slot at the same moment. The loser gets "slot just taken, pick another".
- Google busy times are re-checked right before inserting.
- Booking side-effects (enqueued): create/match lead → move to configured stage → email confirmation (+ .ics) → WhatsApp confirmation (if enabled) → CAPI `Schedule` → reminder jobs (e.g. 24 h and 1 h before).
- Customer gets signed links to **reschedule** or **cancel** (token stored hashed).
- Bot protection: Cloudflare Turnstile on the booking form.

### 5.5 WhatsApp (adapter — pending docs)

The CRM talks to WhatsApp only through this interface, so the in-house API plugs in without touching the rest of the app:

```ts
interface WhatsAppProvider {
  verifyConnection(config): Promise<{ ok: boolean; phoneNumber?: string }>
  sendText(config, to: string, body: string): Promise<{ externalId: string }>
  sendTemplate(config, to: string, template: string, vars: Record<string,string>): Promise<{ externalId: string }>
  listTemplates?(config): Promise<Template[]>
  parseInbound(req): InboundMessage[] | StatusUpdate[]   // for POST /webhooks/whatsapp/:connectionId
}
```

Messages (in and out) are stored per lead and shown on the lead timeline.

## 6. Background jobs (BullMQ queues)

| Queue | Jobs |
|---|---|
| `meta` | `fetchLead`, `syncForms`, `pollLeads` (every minute), `refreshTokens` |
| `capi` | `send` |
| `calendar` | `createGoogleEvent`, `updateGoogleEvent`, `cancelGoogleEvent` |
| `notify` | `sendEmail`, `sendWhatsApp`, `bookingReminder` (delayed jobs) |
| `automation` | `run` (Phase 5+) |

All jobs: 5 retries with exponential backoff; failed jobs kept for inspection.

## 7. Security

- Third-party tokens (Meta, Google, WhatsApp) encrypted at rest with AES-256-GCM; key from env (`ENCRYPTION_KEY`), never in the DB.
- Webhook signatures verified (Meta HMAC; WhatsApp per its docs).
- Helmet, CORS limited to `app.<domain>`, CSRF protection via SameSite cookies + origin check on state-changing requests.
- Audit log for sensitive actions (connect/disconnect integrations, role changes, exports, deletes).
- Daily Postgres backups (DigitalOcean managed backups or `pg_dump` cron to Spaces).

## 8. Deployment without Docker

**Server (Ubuntu droplet):** Node LTS (via `nvm` or NodeSource), pnpm, PM2, Nginx, Certbot, Redis (`apt install redis-server`, bound to localhost, password set).

**Deploy script** (`scripts/deploy.sh`, later run by GitHub Actions over SSH):

```
git pull → pnpm install --frozen-lockfile → pnpm build
→ pnpm --filter db prisma migrate deploy → pm2 reload ecosystem.config.cjs
```

**Local dev (Windows):** Node LTS + pnpm; PostgreSQL (Windows installer) or a dev DB on the droplet; Redis via Memurai, WSL, or Upstash; ngrok / Cloudflare Tunnel to receive Meta webhooks locally.

**Environments:** `development` (local), `production` (droplet). A staging DB/app can be added on the same droplet later under `staging.<domain>`.

## 9. Observability

- Structured JSON logs (pino) → PM2 log files with rotation.
- Sentry (free tier) for web + api + worker errors.
- `/health` endpoint on api (DB + Redis check) for uptime monitoring.
- Bull Board admin UI (protected) to inspect queues.
