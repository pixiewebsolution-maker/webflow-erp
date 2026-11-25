"use client";

import { LOCATION_LABELS, LOCATION_TYPES, type LocationType } from "@wtflo/shared";
import { CalendarPlusIcon, ClockIcon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { LeadPicker, type PickedLead } from "@/components/crm/lead-picker";
import { MemberSelect } from "@/components/crm/pickers";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useMe } from "@/lib/queries";
import { useBookingMutations } from "@/lib/scheduling-queries";
import { cn } from "@/lib/utils";

const DURATIONS = [15, 30, 45, 60, 90];

/** What the form needs to know about the lead. */
export type BookingLead = PickedLead;

const pad = (n: number) => String(n).padStart(2, "0");

/** A time (ms) as a datetime-local value in the browser's timezone. */
function toLocalInput(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Next round half-hour from now. */
function nextSlot() {
  const d = new Date(Date.now() + 30 * 60_000);
  d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0);
  return d.getTime();
}

/** "Fri, 13 Nov · 5:30 – 6:00 AM" for the header pill. */
function rangeLabel(when: string, minutes: number) {
  const start = new Date(when);
  if (Number.isNaN(start.getTime())) return "";
  const end = new Date(start.getTime() + minutes * 60_000);
  const day = start.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  const t = (d: Date) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${day} · ${t(start)} – ${t(end)}`;
}

/**
 * "Book a meeting" pop-up. From a lead it books with that lead; from the calendar (no lead given)
 * it asks which lead first. `start` pre-fills the time, e.g. the slot clicked on the calendar.
 */
export function BookMeetingDialog({
  lead,
  start,
  open,
  onOpenChange,
}: {
  lead?: BookingLead | null;
  start?: number | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100svh-2rem)] flex-col gap-0 overflow-hidden rounded-2xl p-0 shadow-pop sm:max-w-xl">
        {/* Mounted only while open, so every opening starts from fresh defaults. */}
        {open && <BookMeetingForm lead={lead ?? null} start={start ?? null} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function BookMeetingForm({ lead: givenLead, start, onDone }: { lead: BookingLead | null; start: number | null; onDone: () => void }) {
  const me = useMe();
  const { create } = useBookingMutations();
  const ids = { lead: useId(), host: useId(), when: useId(), title: useId(), loc: useId(), locValue: useId(), notes: useId(), invite: useId() };
  const [lead, setLead] = useState<BookingLead | null>(givenLead);
  const [host, setHost] = useState<string | null>(me.data?.id ?? null);
  const [when, setWhen] = useState(() => toLocalInput(start ?? nextSlot()));
  const [duration, setDuration] = useState(30);
  const [title, setTitle] = useState("");
  const [locationType, setLocationType] = useState<LocationType>("GOOGLE_MEET");
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [invite, setInvite] = useState(true);

  // The invite goes by email and/or WhatsApp, whichever the lead has.
  const canInvite = !!lead?.email || !!lead?.phone;
  const inviteTo = [lead?.email && "email", lead?.phone && "WhatsApp"].filter(Boolean).join(" and ");
  const needsValue = locationType !== "GOOGLE_MEET";
  const range = rangeLabel(when, duration);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!when || !lead) return;
    try {
      await create.mutateAsync({
        leadId: lead.id,
        hostUserId: host ?? undefined,
        startAt: new Date(when).toISOString(),
        durationMin: duration,
        title: title.trim() || undefined,
        locationType,
        location: location.trim() || null,
        notes: notes.trim() || null,
        sendInvite: invite && canInvite,
      });
      toast.success(invite && canInvite ? `Meeting booked. Invite sent by ${inviteTo}` : "Meeting booked");
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't book meeting");
    }
  }

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      {/* Header: icon tile, title, and the chosen time as a pill. */}
      <div className="flex items-start gap-3 border-b border-border/70 py-4 pr-12 pl-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <CalendarPlusIcon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <DialogTitle className="truncate text-base font-semibold">
            {lead ? `Book a meeting with ${lead.name}` : "Book a meeting"}
          </DialogTitle>
          <DialogDescription className="text-xs">Times are in your timezone. Overlapping meetings for the host are blocked.</DialogDescription>
          {range && (
            <span className="mt-1 inline-flex w-fit items-center gap-1.5 rounded-full bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary tabular-nums">
              <ClockIcon className="size-3.5" />
              {range}
            </span>
          )}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
        {!givenLead && (
          <Field>
            <FieldLabel htmlFor={ids.lead}>Lead</FieldLabel>
            <LeadPicker id={ids.lead} value={lead} onChange={setLead} className="[&_button[role=combobox]]:h-10" />
          </Field>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={ids.when}>Date and time</FieldLabel>
            <Input id={ids.when} type="datetime-local" required value={when} onChange={(e) => setWhen(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel>Duration</FieldLabel>
            {/* Pills instead of a dropdown: one click, and 30 minutes is already picked. */}
            <div role="radiogroup" aria-label="Duration" className="flex h-9 items-center gap-1 rounded-full border border-border/70 bg-card p-1">
              {DURATIONS.map((d) => (
                <button
                  key={d}
                  type="button"
                  role="radio"
                  aria-checked={duration === d}
                  onClick={() => setDuration(d)}
                  className={cn(
                    "h-full flex-1 rounded-full text-xs font-medium tabular-nums transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                    duration === d ? "bg-primary text-primary-foreground shadow-card" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {d < 60 ? `${d}m` : d === 60 ? "1h" : "1.5h"}
                </button>
              ))}
            </div>
          </Field>
          <Field>
            <FieldLabel htmlFor={ids.host}>Host</FieldLabel>
            <MemberSelect id={ids.host} value={host} onChange={setHost} allowUnassigned={false} placeholder="Choose host" />
          </Field>
          <Field>
            <FieldLabel htmlFor={ids.title}>Title</FieldLabel>
            <Input
              id={ids.title}
              placeholder={lead ? `Meeting with ${lead.name}` : "Meeting title"}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={ids.loc}>Where</FieldLabel>
            <Select
              value={locationType}
              onValueChange={(v) => {
                setLocationType(v as LocationType);
                if (v === "PHONE" && !location) setLocation(lead?.phone ?? "");
              }}
            >
              <SelectTrigger id={ids.loc} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LOCATION_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {LOCATION_LABELS[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {needsValue ? (
            <Field>
              <FieldLabel htmlFor={ids.locValue}>
                {locationType === "PHONE" ? "Phone number" : locationType === "IN_PERSON" ? "Address" : "Meeting link"}
              </FieldLabel>
              <Input id={ids.locValue} value={location} onChange={(e) => setLocation(e.target.value)} />
            </Field>
          ) : (
            <p className="self-end rounded-xl bg-canvas/70 px-3 py-2 text-xs text-muted-foreground">
              A Meet link is added when the host has connected Google Calendar.
            </p>
          )}
        </div>

        <Field>
          <FieldLabel htmlFor={ids.notes}>Notes (internal)</FieldLabel>
          <Textarea id={ids.notes} value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Only your team sees these" />
        </Field>

        <label
          htmlFor={ids.invite}
          className={cn(
            "flex items-center gap-3 rounded-xl border border-border/70 bg-canvas/50 px-3.5 py-3",
            canInvite ? "cursor-pointer" : "opacity-70",
          )}
        >
          <Switch id={ids.invite} checked={invite && canInvite} onCheckedChange={setInvite} disabled={!canInvite} />
          <span className="flex min-w-0 flex-col">
            <span className="text-sm font-medium">Send the invite to the lead</span>
            <span className="truncate text-xs text-muted-foreground">
              {!lead
                ? "Pick a lead first."
                : canInvite
                  ? `By ${inviteTo}${lead.email ? ` (${lead.email})` : ""}, with reminders before the meeting.`
                  : "Add an email or phone number to this lead to send invites."}
            </span>
          </span>
        </label>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-border/70 bg-canvas/60 px-5 py-3.5">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={create.isPending || !when || !lead}>
          {create.isPending ? "Booking…" : "Book meeting"}
        </Button>
      </div>
    </form>
  );
}
