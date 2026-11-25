# API Routes & Screens

All dashboard routes are under `api.<domain>/v1`, need a session cookie and an `X-Workspace-Id` header, and are permission-checked by role. Request/response shapes are Zod schemas in `packages/shared`.

## API

### Auth & account
| Method | Route | Notes |
|---|---|---|
| POST | `/auth/signup` | Creates user + workspace + default pipeline/event type |
| POST | `/auth/login` · `/auth/logout` | Session cookie |
| POST | `/auth/verify-email` · `/auth/forgot-password` · `/auth/reset-password` | |
| GET | `/me` | User + memberships |
| PATCH | `/me` | Name, timezone, avatar |

### Workspace & team
| Method | Route | Role |
|---|---|---|
| GET / PATCH | `/workspace` | Admin to edit |
| GET | `/members` | All |
| PATCH / DELETE | `/members/:id` | Admin (change role / remove) |
| POST | `/invitations` · DELETE `/invitations/:id` | Admin |
| POST | `/invitations/accept` | Public with token |

### Pipelines & board
| Method | Route | Notes |
|---|---|---|
| GET / POST | `/pipelines` | |
| PATCH / DELETE | `/pipelines/:id` | Name, assignment mode |
| POST | `/pipelines/:id/stages` · PATCH/DELETE `/stages/:id` | Includes `capiEventName` |
| PATCH | `/pipelines/:id/stages/order` | Reorder columns |
| GET | `/pipelines/:id/board` | Stages + first N leads per stage, filters (owner, tag, source, score, date) |

### Leads
| Method | Route | Notes |
|---|---|---|
| GET | `/leads` | List/table view: search, filters, pagination, sort |
| POST | `/leads` | Manual create (runs de-dup, scoring, assignment) |
| GET / PATCH / DELETE | `/leads/:id` | |
| POST | `/leads/:id/move` | `{ stageId, position }` → activity, CAPI, automations |
| POST | `/leads/:id/assign` | |
| GET | `/leads/:id/timeline` | Activities + messages + bookings merged |
| POST | `/leads/:id/notes` | |
| POST | `/leads/import` · GET `/leads/export` | CSV (import is a background job) |
| GET / POST / PATCH / DELETE | `/custom-fields`, `/tags`, `/scoring-rules` | Settings |
| GET / POST / PATCH | `/tasks` | My tasks, lead tasks |

### Meta
| Method | Route | Notes |
|---|---|---|
| GET | `/integrations/meta/connect` | Redirects to Facebook Login |
| GET | `/integrations/meta/callback` | OAuth callback → store token, list Pages |
| GET | `/integrations/meta` | Connection status, Pages, forms |
| POST | `/integrations/meta/pages/:pageId/subscribe` · DELETE `.../subscribe` | |
| POST | `/integrations/meta/pages/:pageId/sync-forms` | |
| PATCH | `/integrations/meta/forms/:id` | Pipeline, stage, field mapping, active |
| POST | `/integrations/meta/forms/:id/backfill` | Import past leads |
| DELETE | `/integrations/meta` | Disconnect |
| GET / PUT | `/integrations/capi` | Dataset, token, test code, enable |
| POST | `/integrations/capi/test` | Send a test event |
| GET | `/integrations/capi/events` | Event log |

### Calendar & booking (dashboard)
| Method | Route | Notes |
|---|---|---|
| GET | `/integrations/google/connect` · `/callback` | Per user |
| GET / PATCH / DELETE | `/integrations/google` | Pick busy calendars + target calendar |
| GET / PUT | `/availability` · `/availability/:id/overrides` | Own schedule (admins can edit others) |
| GET / POST / PATCH / DELETE | `/event-types` | Hosts, duration, buffers, questions, pipeline/stage |
| GET | `/calendar?from&to&userIds` | Bookings + Google busy blocks for the calendar view |
| POST | `/bookings` | Agent books for a lead (same overlap check) |
| PATCH | `/bookings/:id` | Reschedule, status (no-show, completed) |
| POST | `/bookings/:id/cancel` | |

### Public booking (no login, rate-limited, Turnstile)
| Method | Route | Notes |
|---|---|---|
| GET | `/public/:workspaceSlug/:eventSlug` | Event info, questions, branding |
| GET | `/public/:workspaceSlug/:eventSlug/slots?from&to&tz` | Available slots |
| POST | `/public/:workspaceSlug/:eventSlug/book` | Creates booking + lead |
| GET | `/public/bookings/:token` | Booking details for manage page |
| POST | `/public/bookings/:token/reschedule` · `/cancel` | |

### WhatsApp
| Method | Route | Notes |
|---|---|---|
| GET / PUT / DELETE | `/integrations/whatsapp` | Connection config (shape depends on in-house API) |
| GET | `/integrations/whatsapp/templates` | If supported |
| GET | `/leads/:id/messages` | |
| POST | `/leads/:id/messages` | Text or template |

### Webhooks (no session; signature-verified)
| Method | Route | Notes |
|---|---|---|
| GET | `/webhooks/meta` | Verification handshake (`hub.challenge`) |
| POST | `/webhooks/meta` | `leadgen` events |
| POST | `/webhooks/meta/data-deletion` | Required by Meta |
| POST | `/webhooks/whatsapp/:connectionId` | Inbound messages + delivery status |

### Ops
`GET /health` · Bull Board at `/admin/queues` (owner-only, basic auth).

## Screens (Next.js)

### Public
- `/` marketing landing (simple at first), `/privacy`, `/terms` — **needed for Meta & Google review**
- `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/invite/[token]`
- `/book/[workspace]/[event]` — pick date → pick slot → form → confirmation
- `/booking/[token]` — view / reschedule / cancel

### Dashboard (`/app/...`)
| Screen | Contents |
|---|---|
| **Board** | Pipeline switcher, Kanban columns with counts and total value, drag & drop cards (name, source icon, score, owner, last activity), filters, quick-add |
| **Leads table** | Search, filters, bulk assign / move / tag, CSV import/export |
| **Lead detail** (side panel + full page) | Contact info, stage, owner, score, custom fields, tags; tabs: Timeline, WhatsApp chat, Bookings, Tasks; actions: message, book meeting, add note |
| **Calendar** | Week/day/month view, filter by team member, Google busy blocks greyed out, click empty slot → book for a lead, drag to reschedule |
| **Inbox** (Phase 5) | All WhatsApp conversations, unread first |
| **Tasks** | My tasks: overdue / today / upcoming |
| **Dashboard** (Phase 6) | New leads by source, stage conversion, meetings booked, response time |
| **Settings** | Workspace · Team & roles · Pipelines & stages (incl. CAPI event per stage) · Custom fields · Tags · Scoring rules · Event types · My availability · Integrations (Meta, Conversions API, Google Calendar, WhatsApp) · Notifications · Billing (Phase 6) |

### Key user flows to get right first
1. **Signup → onboarding checklist**: connect Meta → map a form → connect Google → share booking link → connect WhatsApp.
2. **Meta lead arrives** → appears on board in seconds (live update via polling every 10 s at first; WebSocket/SSE later) → owner notified.
3. **Drag to Qualified** → CAPI event sent → visible in the lead timeline.
4. **Customer books** → lead created/matched in "Meeting Booked" → event in agent's Google Calendar → customer gets invite + WhatsApp confirmation → reminders.
