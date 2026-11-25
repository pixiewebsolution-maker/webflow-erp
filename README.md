# Wtflo CRM

CRM for marketing agencies: Meta lead ads, a qualifying board, Calendly-style booking with Google Calendar, Conversions API, and WhatsApp.

Plan and specs live in [docs/](docs/00-overview.md). Current status: **Phase 3 (Meta lead ads) done**; Meta and Google need your app credentials to switch on.

## Stack

| Part | Tech |
|---|---|
| `apps/web` | Next.js 16 (App Router), React 19, Tailwind 4, shadcn/ui, TanStack Query |
| `apps/api` | NestJS 12 (ESM), REST under `/v1`, plus `src/worker.ts` for background jobs |
| `packages/db` | Prisma 7 + PostgreSQL |
| `packages/shared` | Zod schemas and types used by both web and api |
| Jobs | BullMQ on Redis |
| Deploy | PM2 + Nginx on a DigitalOcean droplet ([setup guide](docs/05-server-setup.md)) |

## Local development (Windows)

Prerequisites: Node 22.12+ (24 LTS recommended), pnpm 11, WSL with Ubuntu (for Postgres + Redis).

1. **Start Postgres and Redis** (they run inside WSL):
   ```bash
   pnpm services:start
   ```
   First time only, install them in WSL: `wsl -u root -e sh -c "apt-get update && apt-get install -y postgresql redis-server"`, then create the `wtflo` database and user (see `apps/api/.env.example` for the URL format).

2. **Configure env**: copy `apps/api/.env.example` to `apps/api/.env` and fill in `DATABASE_URL`, `REDIS_URL` and `ENCRYPTION_KEY`. Leave `SMTP_HOST` empty to print emails in the worker console.

3. **Install, migrate, run**:
   ```bash
   pnpm install
   pnpm build
   pnpm db:migrate
   pnpm dev
   ```
   - Web: http://localhost:3000 (calls the API through `/api/*`)
   - API: http://localhost:4000/v1/health
   - Worker: logs emails (verification, password reset, invites) to the console

## Useful commands

| Command | What it does |
|---|---|
| `pnpm dev` | Web + API + worker with hot reload |
| `pnpm build` | Build everything |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` | Checks |
| `pnpm db:migrate` | Create/apply a migration after editing `packages/db/prisma/schema.prisma` |
| `pnpm db:studio` | Browse the database |

## Phase 0: what works

- Sign up (creates an agency workspace), sign in/out, email verification, forgot/reset password, change password
- Sessions in httpOnly cookies (30 days, renewed while active); rate limiting on auth routes
- Workspaces: multiple per user, switcher, settings (name, timezone, currency)
- Team: invite by email (admin/agent), accept invite (new or existing account), change roles, remove/leave, resend/revoke invites
- Roles enforced by the API: owner / admin / agent
- Email queue: API enqueues, worker renders and sends (SMTP), with retries and an email log
- Health check (`/v1/health`), audit log for sensitive actions
- Landing, privacy and terms pages (draft text: replace before launch)

## Phase 1: what works

- **Board**: Kanban per pipeline with drag and drop (mouse, touch and keyboard), column counts and totals, filters, refreshes every 15 s
- **Leads**: add, edit, delete; table with search (name, email, phone digits, company), filters, sorting, paging; bulk assign / move / tag / delete
- **Lead panel**: stage, owner, tags, custom fields, activity timeline with notes, tasks
- **Duplicates**: same email or phone is detected; manual entry warns, imports merge into the existing lead
- **Phones** stored in international format using the workspace country (e.g. `98123 45678` → `+919812345678`)
- **Pipelines**: several per workspace, custom stages (reorder, colors, Open/Won/Lost, Meta event for Phase 4), round-robin assignment
- **Custom fields** (text, number, dropdown, date, yes/no, URL), **tags**, **scoring rules** (scores recalculated in the background when rules change)
- **CSV import** (column mapping in the browser, processed by the worker, with a results report) and **CSV export**
- **Tasks** linked to leads, "My tasks" page
- **Security**: tenant guard on all workspace queries; optional "agents only see their own leads"

## Phase 2: what works

- **Booking pages** (`/book/<workspace>/<page>`): pick a day and time in your own timezone, answer the agency's questions, get a confirmation with a calendar invite. Embeddable on any website (`?embed=1`)
- **Manage link** in every email: reschedule (same host) or cancel, no login
- **No double-booking**: enforced by the database, even when several people click the same time at once; buffers and minimum notice respected
- **Leads from bookings**: new or merged by email/phone, moved to the stage you choose (e.g. "Meeting booked"), assigned to the host; several hosts share bookings out
- **Working hours** per teammate with days off / custom days; **calendar** (week, day, agenda) with reschedule, no-show, cancel
- **Book from a lead**: meetings tab in the lead panel, with optional email invite
- **Emails**: confirmation (with .ics invite), host notification with answers, reschedule and cancel updates, reminders 24 h and 1 h before
- **Google Calendar** (after adding OAuth credentials): busy times block slots, bookings land in your calendar with a Meet link

## Phase 3: what works

- **Connect Facebook** (Settings → Integrations): pick the Pages whose Facebook and Instagram lead forms should flow in
- **Leads arrive in seconds** via Meta's webhook (signature-checked); a 15-minute poller catches anything missed; each lead is imported exactly once
- **Form mapping**: standard fields mapped automatically; map custom questions to custom fields; choose the starting stage per form; every answer is also saved on the lead's timeline
- **Existing leads** (same email or phone) are updated instead of duplicated, keeping the Meta ad/campaign attribution
- **Import past leads** (up to 90 days) per form
- **New-lead email** to the lead's owner (or admins if unassigned), with the form answers
- One Page can feed several workspaces; disconnecting keeps your existing leads
- Meta compliance: data-deletion and deauthorize callbacks, `/data-deletion` status page
