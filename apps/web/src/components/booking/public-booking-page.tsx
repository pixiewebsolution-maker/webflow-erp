"use client";

import { useQueryClient } from "@tanstack/react-query";
import type { PublicBookResult, PublicEventTypeResponse } from "@wtflo/shared";
import { AlertCircleIcon } from "lucide-react";
import { useParams, useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ApiError } from "@/lib/api";
import { usePublicEvent } from "@/lib/scheduling-queries";
import { useBrowserTimezone, useNow } from "./booking-hooks";
import { BookingConfirmation } from "./booking-confirmation";
import { BookingForm, type BookingDraft } from "./booking-form";
import { EventSummary } from "./event-summary";
import { PublicShell } from "./public-shell";
import { SlotPicker, useSlotPicker } from "./slot-picker";
import { BookingCard, BookingPageSkeleton, MessageCard } from "./status-cards";

/** /book/<workspace>/<event>: the public, Calendly-style booking page. */
export function PublicBookingPage() {
  const { workspace, event } = useParams<{ workspace: string; event: string }>();
  const embed = useSearchParams().get("embed") === "1";
  const query = usePublicEvent(workspace, event);

  if (query.isPending) return <BookingPageSkeleton />;

  return (
    <PublicShell embed={embed}>
      {query.isError ? (
        query.error instanceof ApiError && query.error.status === 404 ? (
          <MessageCard title="This booking page doesn't exist or is turned off">
            Please check the link, or ask the person who shared it for a new one.
          </MessageCard>
        ) : (
          <MessageCard title="We couldn't load this booking page" onRetry={() => query.refetch()}>
            {query.error.message}
          </MessageCard>
        )
      ) : (
        <BookingFlow workspace={workspace} eventSlug={event} event={query.data} embed={embed} />
      )}
    </PublicShell>
  );
}

type Step =
  | { name: "pick" }
  | { name: "details"; slot: string }
  | { name: "done"; result: PublicBookResult; email: string };

function BookingFlow({
  workspace,
  eventSlug,
  event,
  embed,
}: {
  workspace: string;
  eventSlug: string;
  event: PublicEventTypeResponse;
  embed: boolean;
}) {
  const qc = useQueryClient();
  const now = useNow();
  const browserTz = useBrowserTimezone();
  const [tzChoice, setTzChoice] = useState<string | null>(null);
  const timezone = tzChoice ?? browserTz ?? event.defaultTimezone;

  const picker = useSlotPicker({ workspace, event: eventSlug, timezone, now });
  const [step, setStep] = useState<Step>({ name: "pick" });
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState<BookingDraft | null>(null);

  if (step.name === "done") {
    return <BookingConfirmation result={step.result} email={step.email} embed={embed} />;
  }

  function slotTaken(message: string, values: BookingDraft) {
    toast.error(message);
    setDraft(values);
    setNotice("Sorry, that time was just booked by someone else. Please pick another time.");
    setStep({ name: "pick" });
    void qc.invalidateQueries({ queryKey: ["public-slots", workspace, eventSlug] });
  }

  return (
    <BookingCard className="max-w-5xl lg:grid lg:grid-cols-[18rem_minmax(0,1fr)]">
      <aside className="border-b p-6 lg:border-r lg:border-b-0">
        <EventSummary event={event} slot={step.name === "details" ? step.slot : null} timezone={timezone} />
      </aside>
      <div className="p-6">
        {step.name === "pick" ? (
          now === null ? null : (
            <SlotPicker
              picker={picker}
              timezone={timezone}
              onTimezoneChange={(tz) => {
                setTzChoice(tz);
                setNotice(null);
              }}
              now={now}
              onPickSlot={(slot) => {
                setNotice(null);
                setStep({ name: "details", slot });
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
          )
        ) : (
          <div className="max-w-lg">
            <BookingForm
              workspace={workspace}
              eventSlug={eventSlug}
              event={event}
              slot={step.slot}
              timezone={timezone}
              draft={draft}
              onBack={(values) => {
                setDraft(values);
                setStep({ name: "pick" });
              }}
              onBooked={(result, email) => {
                setStep({ name: "done", result, email });
                window.scrollTo({ top: 0 });
              }}
              onSlotTaken={slotTaken}
            />
          </div>
        )}
      </div>
    </BookingCard>
  );
}
