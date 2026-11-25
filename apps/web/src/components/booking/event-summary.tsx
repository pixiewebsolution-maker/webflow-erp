import { LOCATION_LABELS, type PublicEventTypeResponse } from "@wtflo/shared";
import { CalendarCheckIcon, ClockIcon, GlobeIcon, UserRoundIcon, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  durationLabel,
  formatDateInTz,
  formatTimeRange,
  hostsLabel,
  LOCATION_ICONS,
  tzName,
} from "./booking-utils";

/** Square with the workspace's first letter: a simple stand-in for a logo. */
export function WorkspaceMark({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground",
        className,
      )}
    >
      {name.trim().charAt(0).toUpperCase() || "W"}
    </span>
  );
}

/** One icon + text line in a details list. */
export function DetailRow({
  icon: Icon,
  label,
  children,
  className,
}: {
  icon: LucideIcon;
  /** Screen-reader label for the row, e.g. "Duration". */
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start gap-2.5 text-sm", className)}>
      <dt className="mt-0.5 shrink-0">
        <Icon className="size-4 text-muted-foreground" aria-hidden />
        <span className="sr-only">{label}</span>
      </dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

/** Left panel of the booking page: who, what, how long, where (and the chosen time once picked). */
export function EventSummary({
  event,
  slot,
  timezone,
}: {
  event: PublicEventTypeResponse;
  /** The chosen start time (ISO), shown on the form step. */
  slot?: string | null;
  timezone: string;
}) {
  const LocationIcon = LOCATION_ICONS[event.locationType];
  const end = slot ? new Date(Date.parse(slot) + event.durationMin * 60_000).toISOString() : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <WorkspaceMark name={event.workspaceName} />
        <p className="min-w-0 truncate text-sm font-medium text-muted-foreground">{event.workspaceName}</p>
      </div>
      <h1 className="text-2xl font-semibold tracking-tight text-balance break-words">{event.title}</h1>
      <dl className="flex flex-col gap-2.5">
        {slot && end && (
          <DetailRow icon={CalendarCheckIcon} label="Selected time" className="font-medium">
            {formatTimeRange(slot, end, timezone)}
            <br />
            {formatDateInTz(slot, timezone)}
          </DetailRow>
        )}
        {slot && (
          <DetailRow icon={GlobeIcon} label="Time zone">
            {tzName(timezone)}
          </DetailRow>
        )}
        <DetailRow icon={ClockIcon} label="Duration">
          {durationLabel(event.durationMin)}
        </DetailRow>
        <DetailRow icon={LocationIcon} label="Location">
          {LOCATION_LABELS[event.locationType]}
        </DetailRow>
        {event.hostNames.length > 0 && (
          <DetailRow icon={UserRoundIcon} label="Host">
            {hostsLabel(event.hostNames)}
          </DetailRow>
        )}
      </dl>
      {event.description && (
        <p className="text-sm leading-relaxed whitespace-pre-line break-words text-muted-foreground">{event.description}</p>
      )}
    </div>
  );
}
