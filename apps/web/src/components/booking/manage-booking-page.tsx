"use client";

import { useQueryClient } from "@tanstack/react-query";
import type { BookingStatus, PublicBookingResponse } from "@wtflo/shared";
import { AlertCircleIcon, ArrowLeftIcon, CalendarClockIcon, CheckCircle2Icon, Loader2Icon, SearchXIcon } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { toast } from "sonner";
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
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api";
import { usePublicBooking, usePublicBookingMutations } from "@/lib/scheduling-queries";
import { cn } from "@/lib/utils";
import { useNow } from "./booking-hooks";
import { MeetingDetails } from "./booking-confirmation";
import { formatDateInTz, formatTimeRange, tzName } from "./booking-utils";
import { WorkspaceMark } from "./event-summary";
import { PublicShell } from "./public-shell";
import { SlotPicker, useSlotPicker } from "./slot-picker";
import { TimezonePicker } from "./timezone-picker";
import { BookingCard, BookingPageSkeleton, MessageCard } from "./status-cards";

/** /booking/<token>: the invitee views, reschedules or cancels their meeting. */
export function ManageBookingPage() {
  const { token } = useParams<{ token: string }>();
  const embed = useSearchParams().get("embed") === "1";
  const query = usePublicBooking(token);

  if (query.isPending) return <BookingPageSkeleton narrow />;

  return (
    <PublicShell embed={embed}>
      {query.isError ? (
        query.error instanceof ApiError && query.error.status === 404 ? (
          <MessageCard icon={SearchXIcon} title="We couldn't find this booking">
            The link may be incomplete. Please use the link from your confirmation email.
          </MessageCard>
        ) : (
          <MessageCard title="We couldn't load your booking" onRetry={() => query.refetch()}>
            {query.error.message}
          </MessageCard>
        )
      ) : (
        <ManageBooking token={token} booking={query.data} />
      )}
    </PublicShell>
  );
}

/** "/book/acme/discovery-call" → slugs for the slots API. */
function parseBookingPath(path: string | null): { workspace: string; event: string } | null {
  const m = path?.match(/^\/book\/([^/]+)\/([^/]+)$/);
  return m ? { workspace: m[1]!, event: m[2]! } : null;
}

const STATUS: Record<BookingStatus, { label: string; className: string }> = {
  CONFIRMED: { label: "Confirmed", className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" },
  CANCELLED: { label: "Cancelled", className: "bg-destructive/10 text-destructive" },
  COMPLETED: { label: "Completed", className: "bg-muted text-muted-foreground" },
  NO_SHOW: { label: "Missed", className: "bg-muted text-muted-foreground" },
};

function headline(b: PublicBookingResponse): string {
  if (b.status === "CANCELLED") return "This meeting is cancelled";
  if (b.status === "CONFIRMED" && b.canChange) return "Your meeting is confirmed";
  return "This meeting has ended";
}

function ManageBooking({ token, booking }: { token: string; booking: PublicBookingResponse }) {
  const now = useNow();
  const [tzChoice, setTzChoice] = useState<string | null>(null);
  const timezone = tzChoice ?? booking.timezone;
  const [rescheduling, setRescheduling] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const paths = parseBookingPath(booking.bookingPath);

  if (rescheduling && paths && booking.canChange && now !== null) {
    return (
      <Reschedule
        token={token}
        booking={booking}
        paths={paths}
        timezone={timezone}
        onTimezoneChange={setTzChoice}
        now={now}
        onBack={() => setRescheduling(false)}
        onDone={() => {
          setRescheduling(false);
          setSuccess("Your meeting has been moved. We've emailed you an updated invite.");
        }}
      />
    );
  }

  const status = STATUS[booking.status];

  return (
    <BookingCard className="max-w-xl">
      <div className="flex flex-col gap-6 p-6 sm:p-8">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <WorkspaceMark name={booking.workspaceName} />
            <p className="truncate text-sm font-medium text-muted-foreground">{booking.workspaceName}</p>
          </div>
          <Badge className={cn("shrink-0", status.className)}>{status.label}</Badge>
        </div>

        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-balance">{headline(booking)}</h1>
          <p className="text-sm text-muted-foreground">
            Hi {booking.inviteeName}, here are the details of your meeting.
          </p>
        </div>

        <div aria-live="polite">
          {success && (
            <Alert className="border-emerald-500/30 bg-emerald-500/5">
              <CheckCircle2Icon className="text-emerald-600 dark:text-emerald-400" />
              <AlertDescription className="text-foreground">{success}</AlertDescription>
            </Alert>
          )}
        </div>

        <MeetingDetails booking={booking} timezone={timezone} />

        {now !== null && (
          <TimezonePicker label="Show times in" value={timezone} onChange={setTzChoice} now={now} />
        )}

        {booking.status === "CANCELLED" ? (
          booking.bookingPath ? (
            <Button asChild size="lg" className="h-10 self-start">
              <Link href={booking.bookingPath}>
                <CalendarClockIcon />
                Book a new time
              </Link>
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground">
              To meet another time, please contact {booking.workspaceName}.
            </p>
          )
        ) : booking.canChange ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              {paths && (
                <Button
                  size="lg"
                  className="h-10"
                  onClick={() => {
                    setSuccess(null);
                    setRescheduling(true);
                  }}
                >
                  <CalendarClockIcon />
                  Reschedule
                </Button>
              )}
              <Button variant="outline" size="lg" className="h-10" onClick={() => setCancelOpen(true)}>
                Cancel meeting
              </Button>
            </div>
            {!paths && <p className="text-sm text-muted-foreground">Contact us to change this meeting.</p>}
          </div>
        ) : booking.status === "CONFIRMED" ? (
          <p className="text-sm text-muted-foreground">
            This meeting has already started, so it can&apos;t be changed online anymore.
          </p>
        ) : null}
      </div>

      <CancelDialog
        token={token}
        booking={booking}
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        onCancelled={() => {
          setCancelOpen(false);
          setSuccess(`Your meeting has been cancelled and ${booking.hostName} has been notified.`);
        }}
      />
    </BookingCard>
  );
}

function CancelDialog({
  token,
  booking,
  open,
  onOpenChange,
  onCancelled,
}: {
  token: string;
  booking: PublicBookingResponse;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCancelled: () => void;
}) {
  const { cancel } = usePublicBookingMutations(token);
  const reasonId = useId();
  const [reason, setReason] = useState("");

  async function confirm() {
    try {
      await cancel.mutateAsync(reason.trim() || null);
      toast.success("Meeting cancelled");
      setReason("");
      onCancelled();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't cancel the meeting");
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="data-[size=default]:sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>Cancel this meeting?</AlertDialogTitle>
          <AlertDialogDescription>
            {booking.title} with {booking.hostName} on {formatDateInTz(booking.startAt, booking.timezone)} will be
            cancelled, and {booking.hostName} will be told.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor={reasonId}>
            Reason <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Textarea
            id={reasonId}
            value={reason}
            maxLength={500}
            rows={3}
            placeholder="Let them know why, if you like"
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={cancel.isPending}>Keep meeting</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={cancel.isPending}
            onClick={(e) => {
              e.preventDefault();
              void confirm();
            }}
          >
            {cancel.isPending && <Loader2Icon className="animate-spin" />}
            {cancel.isPending ? "Cancelling…" : "Cancel meeting"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function Reschedule({
  token,
  booking,
  paths,
  timezone,
  onTimezoneChange,
  now,
  onBack,
  onDone,
}: {
  token: string;
  booking: PublicBookingResponse;
  paths: { workspace: string; event: string };
  timezone: string;
  onTimezoneChange: (tz: string) => void;
  now: number;
  onBack: () => void;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const headingId = useId();
  const picker = useSlotPicker({ workspace: paths.workspace, event: paths.event, timezone, now, reschedule: token });
  const { reschedule } = usePublicBookingMutations(token);
  const [slot, setSlot] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const durationMs = Date.parse(booking.endAt) - Date.parse(booking.startAt);
  const newEnd = slot ? new Date(Date.parse(slot) + durationMs).toISOString() : null;

  async function confirm() {
    if (!slot) return;
    try {
      await reschedule.mutateAsync({ startAt: slot, timezone });
      toast.success("Meeting moved");
      onDone();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        toast.error(e.message);
        setNotice("Sorry, that time was just booked by someone else. Please pick another time.");
        setSlot(null);
        void qc.invalidateQueries({ queryKey: ["public-slots", paths.workspace, paths.event] });
        return;
      }
      toast.error(e instanceof Error ? e.message : "Couldn't move the meeting");
    }
  }

  return (
    <BookingCard className="max-w-4xl">
      <div className="flex flex-col gap-6 p-6 sm:p-8">
        <div className="flex flex-col items-start gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={slot ? () => setSlot(null) : onBack} className="-ml-2.5">
            <ArrowLeftIcon />
            {slot ? "Choose another time" : "Keep current time"}
          </Button>
          <h1 id={headingId} className="text-2xl font-semibold tracking-tight">
            Reschedule {booking.title}
          </h1>
          <p className="text-sm text-muted-foreground">
            Currently {formatDateInTz(booking.startAt, timezone)}, {formatTimeRange(booking.startAt, booking.endAt, timezone)}{" "}
            with {booking.hostName}.
          </p>
        </div>

        {slot && newEnd ? (
          <section aria-labelledby={headingId} className="flex max-w-lg flex-col gap-4">
            <div className="rounded-xl border bg-muted/30 p-4">
              <p className="text-sm text-muted-foreground">New time</p>
              <p className="mt-1 font-semibold">{formatDateInTz(slot, timezone)}</p>
              <p className="text-sm">
                {formatTimeRange(slot, newEnd, timezone)} <span className="text-muted-foreground">({tzName(timezone)})</span>
              </p>
            </div>
            <Button size="lg" className="h-11 self-start px-6" disabled={reschedule.isPending} onClick={() => void confirm()}>
              {reschedule.isPending && <Loader2Icon className="animate-spin" />}
              {reschedule.isPending ? "Moving…" : "Confirm new time"}
            </Button>
          </section>
        ) : (
          <SlotPicker
            picker={picker}
            timezone={timezone}
            onTimezoneChange={onTimezoneChange}
            now={now}
            currentSlot={booking.startAt}
            heading="Pick a new date & time"
            onPickSlot={(iso) => {
              setNotice(null);
              setSlot(iso);
            }}
            notice={
              notice && (
                <Alert variant="destructive">
                  <AlertCircleIcon />
                  <AlertDescription>{notice}</AlertDescription>
                </Alert>
              )
            }
          />
        )}
      </div>
    </BookingCard>
  );
}
