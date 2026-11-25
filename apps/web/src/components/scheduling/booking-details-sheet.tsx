"use client";

import { LOCATION_LABELS, type BookingResponse } from "@wtflo/shared";
import {
  CalendarCheck2Icon,
  CalendarClockIcon,
  CheckIcon,
  ClockIcon,
  ExternalLinkIcon,
  MailIcon,
  MapPinIcon,
  PhoneIcon,
  UserRoundIcon,
  UserXIcon,
  VideoIcon,
  XIcon,
} from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { toast } from "sonner";
import { UserAvatar } from "@/components/crm/bits";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useBookingMutations, useEventTypes } from "@/lib/scheduling-queries";
import { cn } from "@/lib/utils";
import {
  formatDuration,
  formatTimeRange,
  fromDateInput,
  hostColor,
  MINUTE,
  toDateInput,
  toTimeInput,
} from "./time";

export const STATUS_LABELS: Record<BookingResponse["status"], string> = {
  CONFIRMED: "Confirmed",
  CANCELLED: "Cancelled",
  COMPLETED: "Completed",
  NO_SHOW: "No-show",
};

export function bookingColor(b: BookingResponse) {
  return b.eventType?.color ?? hostColor(b.host.id);
}

function errorText(e: unknown, fallback: string) {
  return e instanceof Error ? e.message : fallback;
}

/** Details of a meeting with reschedule / status / cancel actions. */
export function BookingDetailsSheet({
  booking,
  open,
  onOpenChange,
  onChanged,
}: {
  booking: BookingResponse | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with the saved booking after a reschedule or status change. */
  onChanged?: (b: BookingResponse) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto data-[side=right]:sm:max-w-md">
        {booking ? (
          <BookingDetails
            key={booking.id}
            booking={booking}
            onChanged={onChanged}
            onCancelled={() => onOpenChange(false)}
          />
        ) : (
          <SheetHeader>
            <SheetTitle>Meeting</SheetTitle>
            <SheetDescription>This meeting is no longer available.</SheetDescription>
          </SheetHeader>
        )}
      </SheetContent>
    </Sheet>
  );
}

function BookingDetails({
  booking: b,
  onChanged,
  onCancelled,
}: {
  booking: BookingResponse;
  onChanged?: (b: BookingResponse) => void;
  onCancelled: () => void;
}) {
  const { update } = useBookingMutations();
  const eventTypes = useEventTypes();
  const [rescheduling, setRescheduling] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const start = Date.parse(b.startAt);
  const end = Date.parse(b.endAt);
  const color = bookingColor(b);
  const day = new Date(start).toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  // Answers are keyed by question id; labels come from the booking page.
  const questions = eventTypes.data?.find((et) => et.id === b.eventType?.id)?.questions ?? [];
  const labelOf = (id: string) => questions.find((q) => q.id === id)?.label ?? id.replace(/^q_/, "Question ").replaceAll("_", " ");
  const answers = Object.entries(b.answers ?? {}).filter(([, v]) => v?.trim());

  function setStatus(status: "CONFIRMED" | "COMPLETED" | "NO_SHOW") {
    update.mutate(
      { id: b.id, status },
      {
        onSuccess: (saved) => {
          onChanged?.(saved);
          toast.success(
            status === "COMPLETED" ? "Marked as completed" : status === "NO_SHOW" ? "Marked as no-show" : "Marked as confirmed",
          );
        },
        onError: (e) => toast.error(e.message),
      },
    );
  }

  const LocationIcon = b.locationType === "PHONE" ? PhoneIcon : b.locationType === "IN_PERSON" ? MapPinIcon : VideoIcon;

  return (
    <>
      <SheetHeader className="border-b pr-12">
        <div className="flex items-center gap-2">
          <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden />
          <Badge variant={b.status === "CONFIRMED" ? "secondary" : b.status === "NO_SHOW" ? "destructive" : "outline"}>
            {STATUS_LABELS[b.status]}
          </Badge>
          {b.syncedToGoogle && <span className="text-xs text-muted-foreground">In Google Calendar</span>}
        </div>
        <SheetTitle className="text-lg break-words">{b.title}</SheetTitle>
        <SheetDescription>
          {day}
          <br />
          {formatTimeRange(start, end)} · {formatDuration(Math.round((end - start) / MINUTE))}
        </SheetDescription>
      </SheetHeader>

      <div className="flex flex-col gap-5 p-4">
        <dl className="grid grid-cols-[1.25rem_1fr] items-start gap-x-3 gap-y-3 text-sm">
          <UserAvatar user={b.host} className="size-5" />
          <div className="min-w-0">
            <dt className="sr-only">Host</dt>
            <dd className="truncate">
              {b.host.name} <span className="text-muted-foreground">(host)</span>
            </dd>
          </div>

          <UserRoundIcon className="mt-0.5 size-4 text-muted-foreground" aria-hidden />
          <div className="min-w-0">
            <dt className="sr-only">Lead</dt>
            <dd className="flex flex-col gap-0.5">
              <Link
                href={`/app/leads/${b.lead.id}`}
                className="w-fit max-w-full truncate font-medium underline-offset-4 hover:underline"
              >
                {b.lead.name}
              </Link>
              {b.inviteeName && b.inviteeName !== b.lead.name && (
                <span className="text-muted-foreground">Booked by {b.inviteeName}</span>
              )}
            </dd>
          </div>

          {b.inviteeEmail && (
            <>
              <MailIcon className="mt-0.5 size-4 text-muted-foreground" aria-hidden />
              <div className="min-w-0">
                <dt className="sr-only">Email</dt>
                <dd className="truncate">
                  <a href={`mailto:${b.inviteeEmail}`} className="underline-offset-4 hover:underline">
                    {b.inviteeEmail}
                  </a>
                </dd>
              </div>
            </>
          )}

          {b.inviteePhone && (
            <>
              <PhoneIcon className="mt-0.5 size-4 text-muted-foreground" aria-hidden />
              <div className="min-w-0">
                <dt className="sr-only">Phone</dt>
                <dd className="truncate">
                  <a href={`tel:${b.inviteePhone}`} className="underline-offset-4 hover:underline">
                    {b.inviteePhone}
                  </a>
                </dd>
              </div>
            </>
          )}

          <LocationIcon className="mt-0.5 size-4 text-muted-foreground" aria-hidden />
          <div className="flex min-w-0 flex-col gap-1.5">
            <dt className="sr-only">Location</dt>
            <dd className="flex flex-col gap-1.5">
              <span>{LOCATION_LABELS[b.locationType]}</span>
              {b.location && b.location !== b.meetingUrl && (
                <span className="break-words whitespace-pre-line text-muted-foreground">{b.location}</span>
              )}
              {b.meetingUrl ? (
                <Button asChild size="sm" className="w-fit">
                  <a href={b.meetingUrl} target="_blank" rel="noopener noreferrer">
                    <VideoIcon />
                    Join meeting
                    <ExternalLinkIcon />
                  </a>
                </Button>
              ) : (
                b.locationType === "GOOGLE_MEET" && (
                  <span className="text-xs text-muted-foreground">
                    The Meet link appears once the host&apos;s Google Calendar has synced.
                  </span>
                )
              )}
            </dd>
          </div>
        </dl>

        {answers.length > 0 && (
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">Answers</h3>
            <dl className="flex flex-col gap-2 rounded-lg border p-3 text-sm">
              {answers.map(([id, value]) => (
                <div key={id} className="flex flex-col gap-0.5">
                  <dt className="text-xs text-muted-foreground">{labelOf(id)}</dt>
                  <dd className="break-words whitespace-pre-line">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {b.notes && (
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">Notes</h3>
            <p className="rounded-lg border p-3 text-sm break-words whitespace-pre-line">{b.notes}</p>
          </section>
        )}

        <section className="flex flex-col gap-2 border-t pt-4">
          <h3 className="text-sm font-medium">Actions</h3>
          {rescheduling ? (
            <RescheduleForm booking={b} onDone={() => setRescheduling(false)} onSaved={onChanged} />
          ) : (
            <div className="flex flex-wrap gap-2">
              {b.status === "CONFIRMED" ? (
                <>
                  <Button variant="outline" size="sm" onClick={() => setRescheduling(true)}>
                    <CalendarClockIcon />
                    Reschedule
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={update.isPending}
                    onClick={() => setStatus("COMPLETED")}
                  >
                    <CheckIcon />
                    Mark completed
                  </Button>
                  <Button variant="outline" size="sm" disabled={update.isPending} onClick={() => setStatus("NO_SHOW")}>
                    <UserXIcon />
                    No-show
                  </Button>
                </>
              ) : (
                <Button variant="outline" size="sm" disabled={update.isPending} onClick={() => setStatus("CONFIRMED")}>
                  <CalendarCheck2Icon />
                  Mark as confirmed
                </Button>
              )}
              {b.status === "CONFIRMED" && (
                <Button variant="destructive" size="sm" onClick={() => setCancelOpen(true)}>
                  <XIcon />
                  Cancel meeting
                </Button>
              )}
            </div>
          )}
        </section>
      </div>

      <CancelBookingDialog
        booking={b}
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        onCancelled={() => {
          setCancelOpen(false);
          onCancelled();
        }}
      />
    </>
  );
}

function RescheduleForm({
  booking,
  onDone,
  onSaved,
}: {
  booking: BookingResponse;
  onDone: () => void;
  onSaved?: (b: BookingResponse) => void;
}) {
  const { update } = useBookingMutations();
  const dateId = useId();
  const timeId = useId();
  const durationId = useId();
  const start = Date.parse(booking.startAt);
  const originalDuration = Math.round((Date.parse(booking.endAt) - start) / MINUTE);
  const [date, setDate] = useState(() => toDateInput(start));
  const [time, setTime] = useState(() => toTimeInput(start));
  const [duration, setDuration] = useState(String(originalDuration));
  const [error, setError] = useState<string | null>(null);

  const durationNum = Number(duration);
  const durationOk = Number.isInteger(durationNum) && durationNum >= 5 && durationNum <= 480;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!date || !time || !durationOk) return;
    setError(null);
    try {
      const saved = await update.mutateAsync({
        id: booking.id,
        startAt: new Date(fromDateInput(date, time)).toISOString(),
        ...(durationNum !== originalDuration ? { durationMin: durationNum } : {}),
      });
      onSaved?.(saved);
      toast.success("Meeting rescheduled");
      onDone();
    } catch (err) {
      // 409: the new time collides with another meeting (the API explains which).
      const message = errorText(err, "Couldn't reschedule the meeting");
      setError(message);
      toast.error(message);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-lg border p-3">
      <FieldGroup className="gap-3">
        <div className="grid grid-cols-2 gap-3">
          <Field>
            <FieldLabel htmlFor={dateId}>Date</FieldLabel>
            <Input id={dateId} type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor={timeId}>Start time</FieldLabel>
            <Input id={timeId} type="time" step={300} required value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
        </div>
        <Field data-invalid={!durationOk}>
          <FieldLabel htmlFor={durationId}>Duration (minutes)</FieldLabel>
          <Input
            id={durationId}
            type="number"
            inputMode="numeric"
            min={5}
            max={480}
            step={5}
            value={duration}
            aria-invalid={!durationOk}
            onChange={(e) => setDuration(e.target.value)}
          />
        </Field>
      </FieldGroup>
      <p className="text-xs text-muted-foreground">The invitee gets an updated invite by email.</p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>
          Back
        </Button>
        <Button type="submit" size="sm" disabled={!date || !time || !durationOk || update.isPending}>
          <ClockIcon />
          {update.isPending ? "Saving…" : "Save new time"}
        </Button>
      </div>
    </form>
  );
}

function CancelBookingDialog({
  booking,
  open,
  onOpenChange,
  onCancelled,
}: {
  booking: BookingResponse;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCancelled: () => void;
}) {
  const { cancel } = useBookingMutations();
  const reasonId = useId();
  const [reason, setReason] = useState("");

  async function confirm() {
    try {
      await cancel.mutateAsync({ id: booking.id, reason: reason.trim() || null });
      toast.success("Meeting cancelled");
      setReason("");
      onCancelled();
    } catch (e) {
      toast.error(errorText(e, "Couldn't cancel the meeting"));
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Cancel this meeting?</AlertDialogTitle>
          <AlertDialogDescription className="break-words">
            &ldquo;{booking.title}&rdquo; with {booking.lead.name} is cancelled. The invitee gets an email if we have their address.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <Field>
          <FieldLabel htmlFor={reasonId}>Reason (optional)</FieldLabel>
          <Textarea
            id={reasonId}
            value={reason}
            maxLength={500}
            rows={3}
            placeholder="e.g. Something came up, I'll send new times"
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep meeting</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={cancel.isPending}
            onClick={(e) => {
              e.preventDefault(); // keep the dialog open until the request finishes
              void confirm();
            }}
          >
            {cancel.isPending ? "Cancelling…" : "Cancel meeting"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Small helper used by the calendar views for status styling. */
export function statusClass(status: BookingResponse["status"]) {
  return cn(status === "NO_SHOW" && "line-through decoration-1", status === "COMPLETED" && "opacity-75");
}
