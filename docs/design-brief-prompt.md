# Design brief: Wtflo CRM (every screen, element and state)

> Copy everything below this line into the design AI.

---

You are designing the complete user interface for **Wtflo CRM**, a web app for **marketing agencies**. Agencies receive leads from Facebook/Instagram lead ads and from their own booking page, qualify them on a drag-and-drop board, book meetings, and follow up with their team.

The functionality below is already built. Your job is the visual and interaction design: layout, hierarchy, components, spacing, states and responsive behaviour. **I will choose the visual style myself, so don't impose a specific colour palette or typeface.** Design with a consistent system of reusable components and design tokens that I can theme later.

Design every screen listed here, including its empty, loading, error and read-only states. Design for desktop (1440px), tablet (768px) and phone (375px). Nothing may scroll sideways at phone width except things that are meant to (the Kanban board, the week calendar grid).

## 1. Users and permissions

- **Workspace** = one agency. A person can belong to several workspaces and switch between them.
- **Roles:**
  - **Owner:** created the workspace; can do everything, can't be removed.
  - **Admin:** can change settings, integrations and the team, and delete leads.
  - **Agent:** works leads, notes, tasks and meetings; sees settings read-only.
- An optional workspace setting, "Agents only see leads assigned to them", hides other people's leads from agents.
- Every settings screen therefore needs an **editable version (admin)** and a **read-only version (agent)**, with a short note such as "Only owners and admins can change these settings."

## 2. Global elements

### 2.1 App shell (signed-in area)
- **Collapsible left sidebar.** It collapses to an icon rail on desktop and becomes a slide-in drawer on phones.
  - **Top: workspace switcher.**
    - The trigger shows the workspace initials, workspace name and the user's role.
    - The dropdown lists every workspace (current one ticked) and has "New workspace", which opens a dialog with a name field.
  - **Main nav:**
    - Home
    - Board
    - Leads
    - Calendar
    - Booking pages
    - Tasks
  - **"Manage" nav:**
    - Settings
  - **Bottom: user menu.**
    - The trigger shows an avatar with initials, the name and email.
    - The menu has Profile and Sign out.
  - Collapsed icon-rail items show tooltips.
- **Top bar:** sidebar toggle and product name/breadcrumb area.
- **Email-not-confirmed banner**, full width under the top bar: "Please confirm your email address. We sent a link to …", with a **Resend email** button.
- **Connection-error banner** when the user's data can't load, with **Try again**.
- **Toast notifications** (top-right) for success and error messages.
- **Page header pattern**, used on every page: title, one-line description, and an actions area on the right that wraps below on phones.
- **Skeleton loading placeholders** for every list, card and board.

### 2.2 Shared small components (design once, reuse everywhere)
- **Avatar with initials** (sizes: 24, 32px). An **unassigned** variant shows a dashed outline with "?".
- **Score pill:** a number; different treatment for positive, zero and negative.
- **Source label/icon** for lead source: Meta ads, Booking page, Manual, Import, WhatsApp, API. Each has an icon, a tooltip with the name, and a label variant with icon and text.
- **Tag chip:** small dot plus name. Lists show up to N chips, then "+3".
- **Stage dot:** a small coloured circle. Each stage has a user-chosen colour from a fixed set of 8 swatches; design how the swatch is shown, not the colours.
- **Status badges:**
  - Meetings: Confirmed, Cancelled, Completed, No-show.
  - Meta forms: ACTIVE, ARCHIVED.
  - Integrations: Connected, Needs reconnecting, Not connected, Coming soon.
- **Relative time labels**, e.g. "just now", "5m ago", "3d ago".
- **Money values** in the workspace currency, with full and compact forms (e.g. ₹3,20,000 / ₹320K).
- **Pickers:**
  - **Member select:** includes "Unassigned".
  - **Stage select:** grouped by pipeline when there are several.
  - **Tag picker:** a popover with search, multi-select ticks, and "Create '<typed text>'".
  - **Timezone select:** searchable, long list.
  - **Country select:** searchable, with a "None" option.
- **Dialogs**, **side sheets** (panel sliding in from the right) and **confirmation dialogs** for destructive actions.
- **Form field pattern:** label, input, optional hint text, inline error message, required marker.
- **Empty state pattern:** icon, one-line title, short explanation, primary action.

## 3. Public pages (no sign-in)

1. **Landing page (/)**
   - Header: logo, "Sign in", "Get started".
   - Hero: headline "The CRM built for marketing agencies", a sub-headline, "Create your workspace" and "Sign in" buttons.
   - Four feature tiles, each an icon, title and one sentence: Meta leads instantly; Qualify on a board; Bookings without clashes; WhatsApp built in.
   - Footer: © line, Privacy and Terms links.
2. **Privacy policy**, **Terms of service** and **Data deletion** pages.
   - Long-form legal text: logo, title, "Last updated" date, headings and lists, and a back-to-home link.
   - The Data deletion page can also show a success box: "Your deletion request has been completed. Confirmation code: XXXX".

### 3.1 Auth screens
All auth screens use a small centred card with the logo above.
- **Sign in:** email, password, "Forgot password?" link, Sign in button, "New to Wtflo? Create an account". Form-level error box (e.g. "Wrong email or password").
- **Create account:** your name, agency name, work email, password (hint "At least 8 characters"), Create account button, a line agreeing to Terms and Privacy (links), and "Already have an account? Sign in".
- **Forgot password:** email and Send reset link. Success state: "If an account exists for <email>, a reset link is on its way" with "Back to sign in".
- **Reset password:** new password and confirm. Success state with a Sign in button. Error state for a missing or expired link, with "Request a new link".
- **Confirm email:** three states. Confirming (spinner); Confirmed (tick, "Go to dashboard"); Couldn't confirm (cross, reason, "Go to dashboard").
- **Accept team invitation** ("Join <Agency>", "You've been invited as agent (<email>)"). Variants:
  - **Signed in as the right person:** "Join <Agency>" button.
  - **Signed in as someone else:** warning plus "Switch account".
  - **Has an account but signed out:** "Sign in to accept".
  - **New person:** name and password fields, then "Create account and join".
  - **Invitation unavailable or expired:** message plus "Go to sign in".

### 3.2 Public booking page (Calendly-style): `/book/<agency>/<page>`
This page is shared with the agency's prospects, so it must look trustworthy and polished. It's also embeddable in an iframe (`?embed=1` hides the outer chrome and background).
- **Summary panel** (left on desktop, top on phones): agency name/initial, meeting title, duration (e.g. "30 min"), location type (Google Meet / Phone call / In person / Video link), host names ("with Priya or Sam"), description.
- **Step 1, pick a date:**
  - Month calendar with previous/next month. Only days with open times are enabled and visually emphasised.
  - Hint: "Bold days have open times."
  - **Timezone control** showing the visitor's timezone and current local time; opens a searchable timezone picker.
- **Step 2, pick a time:** a list or grid of time buttons for the chosen day ("9:00 am", "9:30 am" …). Before a day is chosen: "Pick a day to see open times". No slots: an empty message.
- **Step 3, your details:**
  - Header "Enter your details", with a Back button.
  - The chosen date and time shown.
  - Fields: Name\*, Email\*, Phone (optional), then the agency's **custom questions** (types: short text, long text, dropdown; each may be required), then "Anything you'd like us to know?" (optional).
  - An optional "I am human" check widget (Cloudflare Turnstile).
  - "Confirm booking" button with a loading state.
- **Step 4, confirmation:**
  - "You're booked", "A calendar invite is on its way to <email>".
  - Details card: date, time and timezone, host, location ("The link will be in your calendar invite").
  - "Add to Google Calendar" link and a "Reschedule or cancel" link.
- **Errors:** "That time was just booked, please pick another" (returns to the time list); a page-not-found/turned-off state; inline validation messages.

### 3.3 Manage booking page: `/booking/<token>`
- **Status header:** "Your meeting is confirmed" or "This meeting is cancelled"; greeting "Hi <name>, here are the details of your meeting."
- **Details card:** title, date, time and timezone, host, location or meeting link (Join), and a "Show times in" timezone switcher.
- **Actions** (while still changeable):
  - **Reschedule:** the same date → time picker as the booking page, then "Confirm new time". Success message: "Your meeting has been moved. We've emailed you an updated invite."
  - **Cancel meeting:** confirmation dialog with an optional reason textarea, "Keep meeting" / "Cancel meeting". Success message.
- **Cancelled state:** "Book a new time" link.
- **Past meeting, or no longer changeable:** actions hidden, with "Contact us to change this meeting".

## 4. Signed-in screens

### 4.1 Home
- Greeting "Welcome, <first name>", subtitle "Here's how to get <Agency> set up."
- **Get started checklist card** with progress ("2 of 7 steps done"). Each row: icon (or done tick), title, one-line description, and an action button or "Phase N" badge. Done rows appear completed/struck.
- Steps:
  1. Add or import your first leads
  2. Invite your team
  3. Connect Facebook & Instagram lead ads
  4. Map a lead form to your pipeline
  5. Create and share a booking page
  6. Connect Google Calendar
  7. Connect WhatsApp (coming soon)

### 4.2 Board (Kanban)
- **Header:** title and description; actions: pipeline switcher (only when there are several pipelines), Import, Add lead.
- **Filter bar:** search (name, email, phone, company), owner filter (All / My leads / Unassigned / each member), source filter, tag filter (when tags exist), and "Clear" when anything is filtered.
- **Empty-workspace banner:** "No leads yet…", with Import CSV and Add lead.
- **Columns:** one per stage, scrolling sideways inside the page. Each column has:
  - **Header:** stage dot, stage name, lead count, total deal value (compact), and a "+" to add a lead straight into that stage.
  - **Scrollable list of lead cards,** with a drop placeholder "Drop leads here" when empty.
  - **Footer** when truncated: "Showing 100 of 240. Use Leads to see all."
- **Lead card:**
  - Name and score pill.
  - Subtitle: company, else email, else phone.
  - Up to 2 tag chips, then "+N".
  - Bottom row: source icon, time in stage ("3d"), deal value (compact), owner avatar.
- **Drag and drop:**
  - States: lifted card (tilted, shadow overlay), placeholder gap where it will land, hovered column highlight.
  - Works with mouse, touch and keyboard (Space to pick up and drop, arrows to move, Enter to open).
- Clicking a card opens the **lead side panel** (4.5).
- The board refreshes itself every 15 seconds; changes must not jump the layout.

### 4.3 Leads (table)
- **Header actions:** Export, Import, Add lead.
- **Filter bar:** same as the board, plus a pipeline filter.
- **Bulk action bar**, shown when rows are selected: "N selected", Assign to…, Move to (stage)…, Add tag…, Delete (admins only, with confirmation), Clear selection.
- **Table columns:**
  - Select checkbox (with select-all for the page).
  - Name, with company · email/phone below. Sortable.
  - Stage (dot and name, plus pipeline name when viewing all pipelines).
  - Owner (avatar and name, or "Unassigned").
  - Source.
  - Score. Sortable.
  - Value. Sortable.
  - Added (relative time). Sortable.
  - Lower-priority columns hide on smaller screens. Sorted columns show an up/down indicator.
- **Pagination footer:** "1–50 of 230", Previous / Next.
- **Empty states:** no leads at all, or no leads matching the filters.
- Clicking a row opens the lead side panel.

### 4.4 Add lead dialog
- Fields: first name, last name, email, phone, company, deal value, stage (stage select), owner ("Automatic (round-robin)" or "Automatic (unassigned)", Unassigned, or each member), each **custom field** (rendered by type: text, number, dropdown, date, yes/no switch, link), and tags (tag picker with chips).
- Hint: "Phone numbers without a country code use your workspace country."
- **Duplicate warning:** "<Name> already has this email or phone", with an "Open existing lead" button.
- Error box: "Enter at least a name, email or phone."

### 4.5 Lead details
The same content appears in two places: a **right side panel** (from the board, leads table or calendar) and a **full page** (`/app/leads/<id>`, with an "All leads" back link). The panel header has an "Open page" link.
- **Header:**
  - Lead name and score pill.
  - Meta line: company · source label · "Added 3d ago" · deal value.
  - Actions menu: Delete lead (admins, with confirmation).
- **Quick controls:**
  - Stage select (shows the pipeline name when there are several).
  - Owner select.
  - "Lost reason" text field, only when the stage is a Lost stage.
  - Tags (chips plus the tag picker).
- **Tabs:**
  1. **Activity:**
     - **Note composer:** textarea, "Add note", Ctrl+Enter hint.
     - **Timeline:** a vertical list connected by a line. Each entry has an icon, a summary sentence, who did it, and a timestamp.
     - **Entry types:**
       - Lead created (from source, plus Meta form name and Facebook/Instagram).
       - Note (author, note body in a highlighted block, "(edited)", edit/delete menu for the author or admins, inline edit mode).
       - Moved from <stage> to <stage>.
       - Assigned to <person> / Unassigned.
       - Updated <fields>.
       - Added/removed tags.
       - Submitted again via <source> (filled in <fields>).
       - Task added / Task completed.
       - Meeting booked / moved / cancelled (with reason, and whether the lead cancelled).
     - **Lead-form answers:** Meta entries show the form's question/answer list as a compact two-column definition list.
  2. **Meetings:**
     - "Book meeting" button.
     - **Upcoming** list, then **Past and cancelled.** Each row: event colour dot, title, date/time range, host, location or link, status badge, Join button (when a link exists), Cancel.
     - **Cancel confirmation:** optional reason, plus a note saying whether the lead will be emailed.
     - **Book meeting dialog:**
       - Date and time.
       - Duration (15/30/45/60/90).
       - Host.
       - Title (placeholder "Meeting with <name>").
       - Where (Google Meet / Phone call / In person / Video link) plus phone, address or link field.
       - Internal notes.
       - "Email an invite to the lead" switch, disabled with a hint when the lead has no email.
  3. **Details:**
     - Editable form: first/last name, email, phone, company, deal value, all custom fields.
     - A small attribution box (Meta campaign/ad IDs, UTM values) when present.
     - Discard and "Save changes" buttons, enabled only after edits.
  4. **Tasks (N):**
     - Quick-add row: title, due date-time, Add.
     - List rows: checkbox, title (struck through when done), due time ("Overdue · …" emphasised), assignee avatar, delete.
     - Empty state.

### 4.6 Import leads from CSV (dialog, three stages)
1. **Choose file:** a large drop/click area with an icon, "Choose a CSV file", and a hint (first row is column names, up to 5,000 rows, export from Excel/Google Sheets). Error messages (empty file, too many rows, unreadable).
2. **Map columns:**
   - "<file>.csv: 1,240 rows. Match each column to a lead field."
   - Table: column in file, example value, "Import as" select (Don't import / First name / Last name / Full name / Email / Phone / Company / Deal value / Tags / each custom field). Fields already used elsewhere are disabled.
   - "Put new leads in" stage select.
   - Warning when no name, email or phone column is matched.
   - "Choose another file" and "Import 1,240 leads".
3. **Progress and results:**
   - Progress bar: "Importing 600 of 1,240…".
   - Then three big numbers: New leads / Merged into existing / Skipped.
   - A list of skipped rows with row numbers and reasons, and Done.

### 4.7 Calendar
- **Header actions:** Working hours, Booking pages.
- **Toolbar:**
  - Today, previous and next.
  - Range label ("Nov 9 – 15, 2026"), which opens a date picker to jump.
  - "Updating…" indicator.
  - **People filter:** a multi-select of members with "Everyone".
  - **View switch:** Day / Week / List.
- **Week and day views:**
  - Grid of day columns × hour rows, scrolling inside its own area and opening around 7:00.
  - Today's column highlighted; a current-time line.
  - Meeting blocks sized by duration, showing time, title and lead name, with overlapping meetings side by side. Each block's colour comes from its booking page or host.
  - **"Busy (Google)" blocks** in a distinct hatched or muted style.
- **List view**, the phone default: the next 14 days grouped by day, with meeting rows and busy rows.
- Footnote: "Times are shown in your timezone: <tz>".
- **Meeting details sheet** (click a meeting):
  - Title and status.
  - Date and time, host, link to the lead.
  - Invitee email and phone.
  - Location with a Join button.
  - The invitee's answers to booking questions; internal notes.
- **Sheet actions:**
  - **Reschedule:** date, time and duration inputs, with an inline error when the time clashes.
  - **Mark completed / Mark no-show,** or "Mark as confirmed" for past statuses.
  - **Cancel:** with confirmation and an optional reason.

### 4.8 Working hours (`/app/calendar/availability`)
- Explanation: booking pages only offer times inside these hours, minus booked meetings and Google busy times.
- **Whose hours:** admins pick a teammate; agents see only their own.
- **Timezone select.**
- **Weekly schedule:**
  - One row per weekday, each with an on/off toggle.
  - When on, one or more time ranges (start and end selects in 15-minute steps), with add-range and remove-range buttons.
  - A copy menu per day: "Copy to all weekdays" / "Copy to every day".
  - When off, the row shows "Unavailable".
- **Date overrides:**
  - A list of specific dates showing "Day off" or custom ranges, with a remove button for each.
  - "Add date override" opens a dialog: date picker, then Day off or Different hours (range editor).
- **Validation messages:** overlapping ranges, end before start.
- **Sticky save bar** when there are unsaved changes: "Unsaved changes", Discard, Save.

### 4.9 Booking pages (`/app/booking-pages`)
- Header: description, Working hours link, "New booking page" (admins).
- **Card per booking page:**
  - Colour marker, title, duration, location type, hosts, "N questions".
  - "Accept bookings" switch (admins).
  - Description excerpt.
  - The full public link, with Copy link, Open and Embed buttons.
  - Edit and Delete (admins, with confirmation).
- **Embed dialog:** an iframe code snippet with a Copy button.
- **Create/edit sheet:**
  - **Basics:** title, URL slug (auto-filled, editable, with the public URL preview), description.
  - **Duration:** preset chips (15/30/45/60) plus custom.
  - **Location:** type select plus value field; for Google Meet, a note that links are created when the host has connected Google Calendar.
  - **Hosts:** multi-select of members; note that bookings are shared out between several hosts.
  - **Scheduling rules:** buffer before, buffer after, minimum notice (hours), how far ahead (days), slot interval.
  - **Lead destination:** pipeline stage select (optional).
  - **Custom questions editor:** add, remove and reorder rows. Each row: label, type (short text / long text / dropdown), options editor for dropdowns, and a required toggle.
  - **Colour:** swatch picker.
  - Inline validation and Save.
- **Empty state:** what a booking page is, plus "Create your first booking page".
- Agents see the cards read-only but can copy links and embed code.

### 4.10 Tasks
- **Quick-add card:** title, due date and time, assignee (default "Me"), "Add task".
- **Controls:** Open / Done tabs, and a Mine / Everyone toggle.
- **Open tab:**
  - Groups with counts: **Overdue** (emphasised), **Today**, **Upcoming**, **No due date**.
  - **Each row:**
    - Complete checkbox and title.
    - Due label ("Today, 3:00 PM", "Tomorrow, …", "Overdue · …").
    - Assignee avatar and a link to the lead.
    - Row menu: Edit (dialog), Mark done, Delete (with confirmation).
- **Done tab:** completed tasks, newest first; unticking reopens a task. Completing shows a toast with **Undo**.
- **Empty states:** "All clear", and none in this view.

### 4.11 Settings
Settings has a tab bar that scrolls sideways on phones: **Workspace · Team · Pipelines · Fields · Tags · Scoring · Integrations · Profile**. Content sits in a centred column of cards.

1. **Workspace:**
   - Agency name.
   - Timezone (with a hint about booking pages and reports).
   - Currency (3-letter code, with a hint about deal values and Meta events).
   - Country (searchable, with a hint about phone numbers typed without a country code).
   - Switch: "Agents only see leads assigned to them".
   - Booking link prefix (read-only, e.g. `/book/acme-ads`).
   - Save. Agent view is read-only, with a note.
2. **Team:**
   - **Members table:** avatar, name with "(you)", email, role (an Admin/Agent select for admins; badge for owner and agents' view), joined date, and a row menu with "Remove from workspace" or "Leave workspace". Remove and leave use confirmation dialogs that explain the consequence.
   - **Invite** button, opening a dialog: email, and a role select with a one-line description per role.
   - **Pending invitations table** (admins): email, role, expiry date, and a menu with Resend / Revoke.
3. **Pipelines:**
   - **Pipeline list/picker:** name, Default badge, "7 stages · 12 leads". "New pipeline" dialog (name, plus a "Start with the standard stages" checkbox).
   - **Pipeline details:** rename; "Make default"; "Delete pipeline", disabled with an explanation when it is the default or has leads.
   - **Stages:** a drag-to-reorder list with drag handles (keyboard accessible). Each stage row has:
     - A colour swatch popover.
     - The name, edited inline (Enter saves, Esc cancels).
     - Kind (Open / Won / Lost).
     - "Meta event" select (none or an event name), with the hint "Sent to Meta when a lead reaches this stage".
     - Delete, which opens a dialog asking which stage receives its leads.
     - An "Add stage" row at the end.
   - **Lead assignment:**
     - "Round-robin assignment" switch, plus a member checklist.
     - A warning when nobody is selected.
4. **Fields (custom fields):**
   - **List:** label, type, auto-generated key (read-only), dropdown options shown as chips.
   - **Add/edit dialog:** label; type (Text / Number / Dropdown / Date / Yes-no / Link), locked when editing; an options editor for dropdowns.
   - Delete confirmation: the values will be removed from all leads.
5. **Tags:**
   - List: colour dot, name, lead count.
   - "New tag"; rename and recolour; delete with confirmation (shows how many leads use it).
   - Agents can create tags but not edit or delete them.
6. **Scoring:**
   - Explainer: a score is the total points of matching rules, and updates automatically.
   - **Rule list:** each rule reads as a sentence ("Phone is filled in", "Budget is greater than 100,000", "Lead has tag 'Hot'"), with its points (+/−), an active switch, Edit and Delete. A warning appears if a rule refers to a deleted field.
   - **Rule dialog:**
     - Field select.
     - Operator, offering only the ones that make sense for that field.
     - Value input that adapts to the field (select for source, tags and dropdown options; number or text otherwise).
     - Points (−100 to +100).
     - Optional name.
     - A live sentence preview.
7. **Integrations** (cards stacked in this order):
   1. **Meta lead ads (Facebook & Instagram):**
      - **States:**
        - **Not set up on server:** info alert; CSV import is mentioned as the alternative.
        - **Not connected:** explanation and "Connect Facebook" (admins), or "Ask an admin" for agents.
        - **Connected:** "Connected as <name>", Refresh Pages, Disconnect (with confirmation).
        - **Error:** alert with Reconnect.
        - **Login expiring soon / expired:** warning with Reconnect.
      - **Facebook Pages list:** each Page has its name, a "Receive leads" switch, and an error line if any. Subscribed Pages expand to show **Lead forms**, with "Refresh forms" and an empty state.
      - **Form row:**
        - Name, ACTIVE/ARCHIVED badge.
        - "N leads received · last lead 2h ago".
        - "Import leads" switch.
        - "New leads go to <Pipeline · Stage>" / "Default pipeline, first stage".
        - Edit mapping, Import past leads.
      - **Edit mapping dialog:**
        - Destination stage select with "Use default".
        - **Field mapping list:** each form question (label plus a type badge such as FULL_NAME/EMAIL/CUSTOM) with a select: First name / Last name / Full name / Email / Phone / Company / custom fields / "Don't map (kept in the timeline)".
        - Note: every answer is also saved on the timeline.
        - Save. Agents get a read-only "View mapping".
      - **Import past leads dialog:** period select (7 / 30 / 90 days), with a note that already-imported leads are skipped.
      - **"Set up the Meta app" help section** (collapsible, admins): webhook URL, redirect URL, required permissions, an App Review note.
   2. **Google Calendar** (personal, per user):
      - **States:**
        - **Not set up on server:** alert.
        - **Not connected:** "Connect Google Calendar".
        - **Connected:** "Signed in as <google email>".
        - **Error:** alert with Reconnect.
      - **Connected settings:** checkboxes for "Check these calendars for conflicts" (with a "Main" badge), a select for "Add new bookings to", "Save calendar settings", and Disconnect.
   3. **WhatsApp:** a "Coming soon" card.
   - After returning from Facebook or Google login, show a one-time success or error toast.
8. **Profile:**
   - **Profile card:** name, email (read-only), timezone, Save.
   - **Password card:** current, new and confirm password; note that changing it signs out other devices.

## 5. States to design for every screen
- **Loading:** skeletons that match the final layout.
- **Empty:** a friendly explanation plus the primary next action.
- **Error:** an inline alert or toast; a whole-page error with Try again.
- **Read-only:** for agents in settings; switches become badges and buttons are hidden.
- **Disabled controls:** with an explanation (tooltip or hint) of why.
- **Saving:** buttons show a working label ("Saving…") and prevent double submits.
- **Destructive confirmations:** always say what will happen and whether it can be undone.
- **Unsaved changes:** a Discard/Save bar or enabled-only-when-changed buttons.
- **Long content:** long names, emails and tag lists truncate gracefully; tables hide lower-priority columns on small screens.

## 6. Emails (optional; same brand system)
Transactional emails use a single centred card layout: product name, heading, body, one primary button, a fallback link, and footer text.
- Confirm email.
- Reset password.
- Team invitation.
- New lead (with form answers in a two-column list).
- **Booking emails:**
  - Booking confirmed (details table: what, when, with, join/where).
  - Booking rescheduled.
  - Booking cancelled (with an optional "Book a new time" button).
  - Booking reminder ("tomorrow" / "in 1 hour", with a Join button).
  - Host notification (new / rescheduled / cancelled, with the invitee's contact details and answers, plus an "Open lead" button).

## 7. Requirements
- **Accessibility:** WCAG 2.2 AA. Visible keyboard focus everywhere; keyboard-operable drag and drop; labels on every input; meaningful screen-reader names for icon buttons; don't rely on colour alone (stages, statuses and scores also need a label or icon).
- **Responsive:** phone-first behaviour for the public booking pages; the dashboard should be fully usable on a phone (sidebar drawer, list views, stacked forms).
- **Consistency:** one set of components (buttons, inputs, selects, switches, checkboxes, badges, cards, tables, dialogs, sheets, tabs, toasts, empty states) used across all screens.
- **Deliverables:**
  - A component library with all variants and states.
  - Every screen above at desktop and phone widths, including the dialogs, side sheets and the key states listed.
  - Design tokens (spacing, radius, elevation, type scale, colour roles) left as named roles so I can apply my own visual style.
