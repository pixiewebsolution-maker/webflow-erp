# Database

PostgreSQL + Prisma. Full draft: [schema.draft.prisma](schema.draft.prisma). It moves into `packages/db` in Phase 0.

## Entity map

```
User ─< Membership >─ Workspace
                         │
     ┌──────────┬────────┼──────────────┬───────────────┬──────────────┐
  Pipeline   CustomField  Tag        MetaConnection   CapiConfig   WhatsAppConnection
     │                                  │
   Stage                             MetaPage ─< MetaLeadForm
     │
   Lead ─< Activity        (timeline)
     ├──< Task
     ├──< LeadTag >─ Tag
     ├──< Booking >─ EventType ─< EventTypeHost >─ User
     ├──< WhatsAppMessage
     └──< CapiEvent

User ─ GoogleCalendarConnection
User ─< AvailabilitySchedule ─< DateOverride
```

## Key rules

| Rule | How |
|---|---|
| Tenant isolation | `workspaceId` on every business table + Prisma extension that adds it to every query |
| No duplicate Meta leads | `@@unique([workspaceId, metaLeadId])` — webhook and poller can both run safely |
| No duplicate CAPI events | `@@unique([workspaceId, eventId])` with `eventId = leadId:stageId` |
| Lead de-duplication | Before creating, match on normalised email or E.164 phone in the same workspace; if found, add an activity to the existing lead instead |
| Board ordering | `Lead.position` is a float; dropping between two cards sets the midpoint (no mass re-numbering) |
| Soft delete | `Lead.deletedAt`; hard delete via a scheduled purge + Meta data-deletion callback |
| Secrets | Columns ending `Enc` hold AES-256-GCM ciphertext |

## Double-booking prevention (raw SQL migration)

Prisma can't express this, so it's added in a custom migration:

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "Booking"
  ADD CONSTRAINT booking_no_overlap
  EXCLUDE USING gist (
    "hostUserId" WITH =,
    tstzrange("blockedStart", "blockedEnd", '[)') WITH &&
  )
  WHERE (status = 'CONFIRMED');
```

`blockedStart/blockedEnd` = meeting time plus the event type's buffers. Cancelled bookings don't block. If two customers grab the same slot at the same moment, Postgres rejects the second insert; the API turns that into a friendly "slot just taken" response.

## Default data for a new workspace

- Pipeline **"Sales"** with stages: New → Contacted → Qualified → Meeting Booked → Proposal → Won / Lost
- CAPI mapping pre-filled (disabled until CAPI is connected): Qualified → `QualifiedLead`, Meeting Booked → `Schedule`, Won → `Purchase`
- Event type **"Discovery Call"** (30 min, Google Meet), owner as host
- Default availability for the owner: Mon–Fri 09:00–18:00 in the workspace timezone

## Indexes worth noting

- `Lead (workspaceId, stageId, position)` — loading a board column
- `Lead (workspaceId, email)` / `(workspaceId, phone)` — de-duplication and search
- `Booking (hostUserId, startAt)` — slot calculation
- `MetaPage (pageId)` — webhook routing (payload only has the Page ID)
- `Activity (leadId, createdAt)` — timeline

Full-text search on leads (name/email/phone/company) via a Postgres `tsvector` column + GIN index, added in Phase 1.
