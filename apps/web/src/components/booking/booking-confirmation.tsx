"use client";

import { LOCATION_LABELS, type PublicBookResult } from "@wtflo/shared";
import { CalendarIcon, CalendarPlusIcon, CheckIcon, ClockIcon, ExternalLinkIcon, UserRoundIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  formatDateInTz,
  formatTimeRange,
  googleCalendarUrl,
  isUrl,
  LOCATION_ICONS,
  tzName,
} from "./booking-utils";
import { DetailRow } from "./event-summary";
import { BookingCard } from "./status-cards";

/** Step 4: "You're booked". */
export function BookingConfirmation({
  result,
  email,
  embed,
}: {
  result: PublicBookResult;
  email: string;
  embed: boolean;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Move focus to the heading so screen readers announce the confirmation.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const manageUrl = `/booking/${result.manageToken}`;
  const tz = result.timezone;
  const where = result.meetingUrl ?? result.location;
  const calendarUrl = googleCalendarUrl({
    title: `${result.title} (${result.workspaceName})`,
    startAt: result.startAt,
    endAt: result.endAt,
    location: where ?? LOCATION_LABELS[result.locationType],
    details: `With ${result.hostName}.\nReschedule or cancel: ${window.location.origin}${manageUrl}`,
  });

  return (
    <BookingCard className="max-w-lg">
      <div className="flex flex-col gap-6 p-6 sm:p-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <CheckIcon className="size-6" aria-hidden />
          </span>
          <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold tracking-tight outline-none">
            You&apos;re booked
          </h1>
          <p className="text-sm text-balance text-muted-foreground">
            A calendar invite is on its way to <span className="font-medium break-all text-foreground">{email}</span>.
          </p>
        </div>

        <MeetingDetails booking={result} timezone={tz} />

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button asChild variant="outline" size="lg" className="h-10 flex-1">
            <a href={calendarUrl} target="_blank" rel="noopener noreferrer">
              <CalendarPlusIcon />
              Add to Google Calendar
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </Button>
          <Button asChild variant="ghost" size="lg" className="h-10 flex-1">
            <Link href={manageUrl} target={embed ? "_blank" : undefined}>
              Reschedule or cancel
            </Link>
          </Button>
        </div>
      </div>
    </BookingCard>
  );
}

/** Title, time, host and location of a booking. Shared with the manage page. */
export function MeetingDetails({
  booking,
  timezone,
  showTitle = true,
}: {
  booking: Pick<
    PublicBookResult,
    "title" | "startAt" | "endAt" | "hostName" | "locationType" | "location" | "meetingUrl" | "status"
  >;
  timezone: string;
  showTitle?: boolean;
}) {
  const LocationIcon = LOCATION_ICONS[booking.locationType];
  const cancelled = booking.status === "CANCELLED";

  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-muted/30 p-4">
      {showTitle && <p className="font-semibold break-words">{booking.title}</p>}
      <dl className="flex flex-col gap-2.5">
        <DetailRow icon={CalendarIcon} label="Date">
          <span className={cancelled ? "line-through" : undefined}>{formatDateInTz(booking.startAt, timezone)}</span>
        </DetailRow>
        <DetailRow icon={ClockIcon} label="Time">
          <span className={cancelled ? "line-through" : undefined}>
            {formatTimeRange(booking.startAt, booking.endAt, timezone)}
          </span>{" "}
          <span className="text-muted-foreground">({tzName(timezone)})</span>
        </DetailRow>
        <DetailRow icon={UserRoundIcon} label="Host">
          {booking.hostName}
        </DetailRow>
        <DetailRow icon={LocationIcon} label="Location">
          <LocationText booking={booking} />
        </DetailRow>
      </dl>
    </div>
  );
}

function LocationText({
  booking,
}: {
  booking: Pick<PublicBookResult, "locationType" | "location" | "meetingUrl" | "status">;
}) {
  const label = LOCATION_LABELS[booking.locationType];
  const link = booking.meetingUrl ?? (isUrl(booking.location) ? booking.location : null);

  if (booking.status === "CONFIRMED" && link) {
    return (
      <span className="flex flex-col items-start gap-0.5">
        <span>{label}</span>
        <a
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex max-w-full items-center gap-1 font-medium break-all text-foreground underline underline-offset-4 hover:no-underline"
        >
          {booking.locationType === "GOOGLE_MEET" ? "Join with Google Meet" : "Join meeting"}
          <ExternalLinkIcon className="size-3.5 shrink-0" aria-hidden />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      </span>
    );
  }
  if (booking.location && !isUrl(booking.location)) {
    return (
      <span className="flex flex-col">
        <span>{label}</span>
        <span className="text-muted-foreground">{booking.location}</span>
      </span>
    );
  }
  if (booking.status === "CONFIRMED" && booking.locationType === "GOOGLE_MEET") {
    return (
      <span className="flex flex-col">
        <span>{label}</span>
        <span className="text-muted-foreground">The link will be in your calendar invite.</span>
      </span>
    );
  }
  return <>{label}</>;
}
