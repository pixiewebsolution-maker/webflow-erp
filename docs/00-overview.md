# Wtflo CRM — Overview & Decisions

A CRM for marketing agencies. Leads arrive from **Meta Lead Ads** and from a **Calendly-style booking page**, get qualified on a **Kanban board**, and stage changes are sent back to Meta via the **Conversions API**. Agents message leads over **WhatsApp** (existing in-house API) and book meetings on a **calendar** with no double-booking and automatic email invites.

## Who uses it

| Person | What they do |
|---|---|
| Agency owner/admin | Sets up the workspace, connects Meta / Google / WhatsApp, defines pipelines, invites team |
| Agency agent | Works leads on the board, messages them, books meetings |
| Agency's customer (the lead) | Fills a Meta lead form or books via the public booking page; gets email + WhatsApp confirmations |

## Decisions (confirmed)

| Topic | Decision |
|---|---|
| Frontend | Next.js (App Router), TypeScript |
| Backend | Node.js, TypeScript, NestJS |
| Database | PostgreSQL (existing on DigitalOcean) |
| Queue / jobs | Redis + BullMQ |
| Deployment | No Docker for now — PM2 + Nginx on a DigitalOcean droplet |
| Tenancy | **One workspace per agency** (no client sub-accounts in v1) |
| Calendar | Google Calendar sync in v1 (busy-time blocking + event creation); Outlook later |
| WhatsApp | Integrate existing in-house API through an adapter — **waiting on its docs** |

## Defaults chosen (change any of these if you prefer)

| Topic | Default | Why |
|---|---|---|
| Versions (Phase 0) | Next.js 16.4, React 19.3, NestJS 12 (ESM), Prisma 7.10, TypeScript 6.0, Zod 4, BullMQ 6, Tailwind 4 | Current stable releases (Prisma 8 and TypeScript 7 were too new for NestJS tooling) |
| ORM | Prisma | Typed queries, migrations, widely known |
| Monorepo | pnpm workspaces + Turborepo | Share types/validation between web and api |
| UI kit | Tailwind CSS + shadcn/ui (Radix, "Nova" preset) | Fast, consistent, owns its components |
| Background worker | Second entry point in `apps/api` (`src/worker.ts`) | Reuses all API services; runs as its own PM2 process |
| Email templates | Plain HTML templates in `apps/api/src/mail/templates.ts` | Simple; can move to React Email later |
| Board drag & drop | dnd-kit | Accessible, works well with React |
| Calendar UI | FullCalendar (MIT core) | Week/day views, drag to reschedule |
| Auth | Built into the API: email + password (argon2), httpOnly cookie sessions, invites, password reset | No third-party lock-in; Google login can be added later |
| Email | Nodemailer over SMTP (works with Resend, AWS SES, Brevo, etc.) | Provider can be swapped by changing env vars |
| Validation | Zod (shared package) | Same rules on frontend and backend |
| Dates/timezones | Store UTC; `date-fns-tz` for conversion | Avoids timezone bugs in booking |

## Still open

1. **WhatsApp API docs** — needed to finish the adapter (auth, send endpoint, templates, inbound webhook format, one number per agency?).
2. **Email provider** — any SMTP provider works; pick one before Phase 2.
3. **Billing** — Stripe or Razorpay, and target region. Needed only by Phase 6.
4. **Domain names** — e.g. `app.<domain>` (dashboard + booking pages) and `api.<domain>` (API + webhooks).

## Documents

- [01-architecture.md](01-architecture.md) — system design, integrations, deployment
- [02-database.md](02-database.md) — data model and key constraints ([schema.draft.prisma](schema.draft.prisma))
- [03-api-and-screens.md](03-api-and-screens.md) — API routes and UI screens
- [04-roadmap.md](04-roadmap.md) — phases, tasks, external approvals, Phase 0 steps
- [05-server-setup.md](05-server-setup.md) — step-by-step DigitalOcean droplet setup
