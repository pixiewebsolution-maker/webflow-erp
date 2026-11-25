"use client";

import type { BookingResponse, LeadDetail } from "@wtflo/shared";
import { CalendarPlusIcon, MapPinIcon, PhoneIcon, VideoIcon } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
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
import { BookMeetingDialog } from "@/components/scheduling/book-meeting-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useBookingMutations, useLeadBookings } from "@/lib/scheduling-queries";
import { cn } from "@/lib/utils";

function subscribeMinute(cb: () => void) {
  const t = setInterval(cb, 60_000);
  return () => clearInterval(t);
}
const currentMinute = () => Math.floor(Date.now() / 60_000) * 60_000;

function formatMeeting(b: BookingResponse) {
  const start = new Date(b.startAt);
  const end = new Date(b.endAt);
  const day = start.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  const t = (d: Date) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${day}, ${t(start)}–${t(end)}`;
}

const STATUS_LABEL: Record<BookingResponse["status"], string> = {
  CONFIRMED: "Confirmed",
  CANCELLED: "Cancelled",
  COMPLETED: "Completed",
  NO_SHOW: "No-show",
};

/** Meetings with one lead: upcoming first, then past. Book, join, cancel. */
export function LeadMeetings({ lead }: { lead: LeadDetail }) {
  const bookings = useLeadBookings(lead.id);
  const { cancel } = useBookingMutations();
  const now = useSyncExternalStore(subscribeMinute, currentMinute, () => 0);
  const [booking, setBooking] = useState(false);
  const [cancelling, setCancelling] = useState<BookingResponse | null>(null);
  const [reason, setReason] = useState("");

  const rows = bookings.data ?? [];
  const upcoming = rows.filter((b) => b.status === "CONFIRMED" && Date.parse(b.endAt) >= now).reverse();
  const past = rows.filter((b) => !upcoming.includes(b));

  return (
    <div className="flex flex-col gap-4">
      <Button size="sm" className="self-start" onClick={() => setBooking(true)}>
        <CalendarPlusIcon />
        Book meeting
      </Button>

      {bookings.isPending || now === 0 ? (
        <Skeleton className="h-20" />
      ) : rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          No meetings yet. Book one here, or share a booking page with this lead.
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {upcoming.length > 0 && (
            <MeetingList title="Upcoming" items={upcoming} onCancel={setCancelling} />
          )}
          {past.length > 0 && <MeetingList title="Past and cancelled" items={past} muted />}
        </div>
      )}

      <BookMeetingDialog lead={lead} open={booking} onOpenChange={setBooking} />

      <AlertDialog open={!!cancelling} onOpenChange={(o) => !o && setCancelling(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this meeting?</AlertDialogTitle>
            <AlertDialogDescription>
              {cancelling?.inviteeEmail
                ? `${cancelling.inviteeName} will get a cancellation email.`
                : "The meeting will be removed from the calendar."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea
            placeholder="Reason (optional, included in the email)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-label="Cancellation reason"
          />
          <AlertDialogFooter>
            <AlertDialogCancel>Keep meeting</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (!cancelling) return;
                cancel.mutate(
                  { id: cancelling.id, reason: reason.trim() || null },
                  {
                    onSuccess: () => toast.success("Meeting cancelled"),
                    onError: (e) => toast.error(e.message),
                  },
                );
                setReason("");
              }}
            >
              Cancel meeting
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function MeetingList({
  title,
  items,
  muted,
  onCancel,
}: {
  title: string;
  items: BookingResponse[];
  muted?: boolean;
  onCancel?: (b: BookingResponse) => void;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</h3>
      <ul className="flex flex-col divide-y divide-border/70 rounded-xl border border-border/70">
        {items.map((b) => {
          const Icon = b.locationType === "PHONE" ? PhoneIcon : b.locationType === "IN_PERSON" ? MapPinIcon : VideoIcon;
          return (
            <li key={b.id} className={cn("flex flex-wrap items-center gap-3 px-3 py-2.5", muted && "opacity-75")}>
              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: b.eventType?.color ?? "#64748b" }} />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">{b.title}</span>
                <span className="text-xs text-muted-foreground">
                  {formatMeeting(b)} · {b.host.name}
                </span>
                {(b.location || b.meetingUrl) && (
                  <span className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                    <Icon className="size-3" />
                    {b.meetingUrl ?? b.location}
                  </span>
                )}
              </div>
              {b.status !== "CONFIRMED" && <Badge variant="secondary">{STATUS_LABEL[b.status]}</Badge>}
              {b.meetingUrl && b.status === "CONFIRMED" && (
                <Button asChild size="sm" variant="outline">
                  <a href={b.meetingUrl} target="_blank" rel="noopener noreferrer">
                    Join
                  </a>
                </Button>
              )}
              {onCancel && (
                <Button size="sm" variant="ghost" onClick={() => onCancel(b)}>
                  Cancel
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
