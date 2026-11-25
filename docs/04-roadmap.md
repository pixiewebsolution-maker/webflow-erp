# Roadmap

Rough durations assume one full-time developer. Phases 1–2 are built while Meta and Google approvals are pending.

| Phase | Scope | Est. | Done when |
|---|---|---|---|
| 0 | Foundation | 1 wk | You can sign up, create a workspace, invite a teammate — on the live server over HTTPS |
| 1 | Leads + board | 2 wks | Manual/CSV leads worked on a drag-and-drop board with custom fields, notes, tasks, scoring, round-robin |
| 2 | Calendar + booking + Google sync | 2–3 wks | Public booking page creates leads, blocks double-booking, writes to Google Calendar, sends invites + reminders |
| 3 | Meta Lead Ads | 1–2 wks | A real Meta test lead appears on the board within seconds; missed webhooks recovered by poller |
| 4 | Conversions API | 1 wk | Moving a lead to a mapped stage shows the event in Meta Events Manager |
| 5 | WhatsApp + automations | 1–2 wks | Send/receive from lead page; "new lead → WhatsApp welcome" and booking confirmations work |
| 6 | Reports, billing, polish | 2 wks | Dashboard, subscription billing, onboarding checklist — ready for first paying agencies |

**Total: ~10–13 weeks to sellable v1.**

## Start now (external approvals — these block Phases 2–4)

| Item | Why | Lead time |
|---|---|---|
| Domain + DNS for `app.` and `api.` subdomains | HTTPS URLs required by Meta and Google | 1 day |
| Privacy policy + terms pages live | Required for Meta App Review and Google OAuth verification | 1–2 days |
| Meta Business Portfolio + **Business Verification** | Needed before Advanced Access to lead permissions | 1–4 wks |
| Meta app (type: Business) with Facebook Login for Business, Webhooks, Marketing API | Development mode lets you test with your own Pages right away | 1 day |
| **Meta App Review** (leads_retrieval, pages_manage_metadata, …) | Needed to onboard *other* agencies' Pages; requires a screencast of the working flow (after Phase 3) | 1–3 wks |
| Google Cloud project + OAuth consent screen + **verification** for Calendar scopes | Until verified, max 100 test users and an "unverified app" warning | 1–4 wks |
| SMTP provider account + SPF/DKIM/DMARC on the sending domain | Invites must not land in spam | 1–2 days |
| WhatsApp API docs | To finish the adapter in Phase 5 | — |

## Phase 0 — Foundation (detailed steps)

**Status (Nov 11, 2026): code done and tested locally.** Steps 1–11 are built. Steps 12–17 are written as files (`ecosystem.config.cjs`, `deploy/nginx/wtflo.conf`, `scripts/deploy.sh`, [05-server-setup.md](05-server-setup.md)) and need to be run on the droplet. Not done yet: Sentry, GitHub Actions deploy, Bull Board. The tenant Prisma extension is deferred to Phase 1, when the first tenant data tables (leads) arrive; Phase 0 routes filter by workspace explicitly through `WorkspaceGuard`.

**Repo & tooling**
1. `pnpm` workspace + Turborepo; `apps/web` (Next.js, App Router, Tailwind, shadcn/ui), `apps/api` (NestJS), `apps/worker`, `packages/db`, `packages/shared`, `packages/config`.
2. TypeScript strict, ESLint + Prettier, shared tsconfig; `.env.example` per app; Git repo + GitHub (private).
3. `packages/db`: Prisma with the draft schema (identity tables first: User, Session, Workspace, Membership, Invitation, AuditLog), first migration.

**Backend**
4. NestJS modules: `config` (Zod-validated env), `prisma`, `auth`, `users`, `workspaces`, `members`, `invitations`, `mail`, `health`.
5. Session auth (argon2id, httpOnly cookie), workspace guard + role guard, tenant Prisma extension, rate limiting, Helmet, CORS.
6. Mail module: Nodemailer SMTP + React Email templates (verify email, reset password, invite). In dev, use Mailpit or Ethereal to catch emails.
7. BullMQ setup + worker app skeleton with the `notify.sendEmail` job (proves the queue end to end).
8. Encryption helper (AES-256-GCM) for tokens; Meta data-deletion callback stub.

**Frontend**
9. Auth pages, app shell (sidebar: Board, Leads, Calendar, Tasks, Settings), workspace switcher, Settings → Workspace and Team pages.
10. API client with TanStack Query; shared Zod types from `packages/shared`.
11. Public `/privacy` and `/terms` pages.

**Server (DigitalOcean, no Docker)**
12. Ubuntu droplet: Node LTS, pnpm, PM2, Nginx, Certbot, Redis (localhost + password), UFW firewall (22, 80, 443).
13. Nginx: `app.<domain>` → `:3000`, `api.<domain>` → `:4000`; TLS via Certbot.
14. Point `DATABASE_URL` at the existing Postgres (separate DB + user for Wtflo; enable `btree_gist`).
15. `ecosystem.config.cjs` (web, api, worker), `pm2 startup`, `pm2-logrotate`.
16. `scripts/deploy.sh`; later a GitHub Actions workflow that SSHes in and runs it on push to `main`.
17. Sentry + `/health` uptime check.

## Phase 1 — Leads + board

**Status (Nov 11, 2026): built and tested locally.** All items below are done, plus: a tenant guard on every workspace query, an "agents only see their own leads" setting, a workspace country for phone numbers, bulk actions, and trigram indexes for fast search. Leads enter through one `LeadIntakeService` (cleanup, duplicate merge, round-robin, scoring), which Meta (Phase 3) and bookings (Phase 2) will reuse. Not done: full-text search beyond "contains" matching, saved filters, and real-time push (the board refreshes every 15 s).

Pipelines/stages CRUD · board with dnd-kit (float positions, optimistic updates) · lead create/edit/delete · de-dup by email/phone · custom fields · tags · notes + timeline · tasks · scoring rules engine · round-robin assignment · leads table with search/filters · CSV import (background job) / export · default data on signup.

## Phase 2 — Calendar + booking

**Status (Nov 11, 2026): built and tested locally, except live Google Calendar.** Done:
- **Availability:** working hours with date overrides, and booking pages (event types) with hosts, buffers, notice, booking window, questions and target stage.
- **Slot engine:** timezone and daylight-saving aware, unit-tested.
- **Public booking:** booking page plus manage page (reschedule / cancel by link), with an optional Cloudflare Turnstile bot check.
- **No double-booking:** enforced by a Postgres exclusion constraint, across workspaces.
- **Leads:** bookings create or merge leads, move them to the chosen stage and assign the host.
- **Team meetings:** team-created meetings from the lead panel.
- **Emails:** emails with real calendar invites (.ics REQUEST/CANCEL), host notifications, and 24 h / 1 h reminders.
- **Dashboard:** calendar (week / day / agenda) and Settings → Integrations.

Google Calendar (OAuth, busy times, events with Meet links, update/delete) is coded but **switches on only once `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are set**, and hasn't been tested against Google yet. The calendar UI is custom-built rather than FullCalendar, whose v7 plugins weren't ready.
Availability editor + date overrides · event types · slot engine (availability − overrides − bookings − Google busy, timezone-aware, min notice, max days ahead, buffers) · exclusion constraint migration · public booking page + Turnstile · booking → lead create/match + stage move · Google OAuth + calendar pick + FreeBusy + event create/update/delete + Meet link · .ics email fallback · confirmation, reschedule, cancel emails · reminder jobs · dashboard calendar view (FullCalendar) · agent-created bookings · embed snippet.

## Phase 3 — Meta Lead Ads

**Status (Nov 11, 2026): built and tested end to end against a fake Graph API, not yet against real Meta.** Done:
- **Connection and forms:** Facebook Login (classic permissions or a Login for Business config id), long-lived tokens, Page list with paging, subscribe/unsubscribe, form sync with auto-mapping, a mapping editor (standard fields, custom fields, stage), and backfill (up to 90 days).
- **Webhook:** verify handshake, HMAC signature check on the raw body, and routing to every workspace using the Page.
- **Safety net:** a 15-minute poller for missed webhooks, and receipts so nothing is imported twice.
- **Lead handling:**
  - Merge into existing leads.
  - Meta attribution (ad, ad set, campaign ids) and every answer saved on the timeline.
  - A new-lead email to the owner, or to the admins if unassigned.
- **Errors:** handled when tokens expire.
- **Compliance:** Meta data-deletion and deauthorize callbacks, plus a status page.

Not done: campaign/ad *names* (needs `ads_read`), the App Review screencast, and testing with Meta's Lead Ads Testing Tool. Both need a real Meta app.
Facebook Login for Business · long-lived tokens + refresh job · Page list + subscribe · form sync · field-mapping UI with auto-suggest · webhook verify + signature check + raw event log · `fetchLead` job · 15-min poller + backfill · ad/campaign attribution · new-lead notification · test with Meta's Lead Ads Testing Tool · record App Review screencast.

## Phase 4 — Conversions API
CAPI settings (dataset + token + test code) · stage → event mapping UI · `capi.send` job with hashing/normalisation and `event_id` dedupe · event log UI · test event button · verify in Events Manager.

## Phase 5 — WhatsApp + automations
Adapter for the in-house API (after docs) · connection settings · send text/template from lead page · inbound webhook → message + activity (+ create lead for unknown numbers) · delivery status · inbox view · automation rules: triggers (lead created, stage changed, booking created/cancelled) → actions (send WhatsApp/email, move stage, assign, create task) · booking confirmation/reminder over WhatsApp.

## Phase 6 — Reports, billing, polish
Dashboard metrics · per-source / per-campaign conversion · billing (Stripe or Razorpay; plans by seats) · onboarding checklist · notification preferences · Outlook calendar (optional) · performance pass and security review.

## Later (not v1)
Client sub-accounts / white-label · Outlook calendar · email inbox sync · AI lead scoring and reply suggestions · public REST API + Zapier · mobile app · Google/TikTok lead ads.
