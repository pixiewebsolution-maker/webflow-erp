"use client";

import { ChevronRightIcon, Loader2Icon } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { getDefaultClassNames } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Skeleton } from "@/components/ui/skeleton";
import { usePublicSlots } from "@/lib/scheduling-queries";
import { cn } from "@/lib/utils";
import {
  addMonths,
  dateToYmd,
  formatDay,
  formatMonth,
  formatTime,
  monthRange,
  ymdInTz,
  ymdToDate,
} from "./booking-utils";
import { TimezonePicker } from "./timezone-picker";

/** How far ahead the month navigation goes (the API also caps by the event's own limit). */
const MAX_MONTHS_AHEAD = 12;
/** If the first month shown has no open times, move ahead up to this many months by itself. */
const MAX_AUTO_SKIPS = 2;

/**
 * State for the date → time picker: the visible month, the chosen day and that month's slots.
 * Lives in the parent so the chosen day survives going to the form step and back.
 */
export function useSlotPicker({
  workspace,
  event,
  timezone,
  now,
  reschedule,
}: {
  workspace: string;
  event: string;
  timezone: string;
  now: number | null;
  /** Manage token when moving an existing booking. */
  reschedule?: string;
}) {
  // month null = the month of today. `auto` counts automatic skips past empty months;
  // once the visitor navigates, it is set past the limit so we stop moving on our own.
  const [view, setView] = useState<{ month: string | null; auto: number }>({ month: null, auto: 0 });
  const [date, setDate] = useState<string | null>(null);

  const today = now !== null ? ymdInTz(now, timezone) : null;
  const firstMonth = today ? today.slice(0, 7) : null;
  const month = view.month ?? firstMonth;
  const bounds = month && today ? monthRange(month, today) : null;
  const slots = usePublicSlots(workspace, event, bounds ? { ...bounds, timezone } : null, reschedule);

  const loading = (!slots.data && !slots.isError) || slots.isPlaceholderData;
  const days = useMemo(
    () => new Map((slots.data?.days ?? []).map((d) => [d.date, d.slots] as const)),
    [slots.data],
  );

  // Nothing open in the first month (e.g. late in the month): show the next one instead.
  // Adjusting state during render is React's recommended way to react to new data.
  if (month && !loading && days.size === 0 && view.auto < MAX_AUTO_SKIPS && !slots.isError) {
    setView({ month: addMonths(month, 1), auto: view.auto + 1 });
  }

  return {
    today,
    firstMonth,
    month,
    date,
    days,
    slots,
    loading,
    /** Visitor navigation: changes the month and clears the chosen day. */
    goToMonth: (m: string) => {
      setView({ month: m, auto: MAX_AUTO_SKIPS });
      setDate(null);
    },
    selectDate: setDate,
  };
}

export type SlotPickerState = ReturnType<typeof useSlotPicker>;

/** Month calendar with only bookable days enabled, then the list of times for the chosen day. */
export function SlotPicker({
  picker,
  timezone,
  onTimezoneChange,
  now,
  onPickSlot,
  currentSlot,
  notice,
  heading = "Select a date & time",
}: {
  picker: SlotPickerState;
  timezone: string;
  onTimezoneChange: (tz: string) => void;
  now: number;
  onPickSlot: (iso: string) => void;
  /** Start of the booking being moved: shown but not selectable. */
  currentSlot?: string;
  /** Message above the time list, e.g. "That time was just taken". */
  notice?: React.ReactNode;
  heading?: string;
}) {
  const headingId = useId();
  const timesHeadingId = useId();
  const timesRef = useRef<HTMLElement>(null);
  const { today, firstMonth, month, date, days, loading } = picker;

  if (!today || !firstMonth || !month) return null;

  const daySlots = date ? days.get(date) : undefined;
  const available = (d: Date) => days.has(dateToYmd(d));
  const lastMonth = addMonths(firstMonth, MAX_MONTHS_AHEAD);

  function chooseDay(d: Date) {
    picker.selectDate(dateToYmd(d));
    // On phones the times are below the calendar: bring them into view.
    requestAnimationFrame(() => {
      if (!window.matchMedia("(max-width: 767px)").matches) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      timesRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    });
  }

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_13rem] md:gap-8">
      <div role="group" aria-labelledby={headingId} className="flex min-w-0 flex-col gap-4">
        <h2 id={headingId} className="text-lg font-semibold tracking-tight">
          {heading}
        </h2>
        <div className="relative mx-auto w-full max-w-sm md:mx-0">
          <Calendar
            mode="single"
            required
            selected={date ? ymdToDate(date) : undefined}
            onSelect={chooseDay}
            month={ymdToDate(`${month}-01`)}
            onMonthChange={(d) => picker.goToMonth(dateToYmd(d).slice(0, 7))}
            startMonth={ymdToDate(`${firstMonth}-01`)}
            endMonth={ymdToDate(`${lastMonth}-01`)}
            today={ymdToDate(today)}
            disabled={(d) => loading || !available(d)}
            modifiers={{ available: (d) => !loading && available(d) }}
            modifiersClassNames={{
              available:
                "[&>button]:bg-primary/[0.07] [&>button]:font-semibold [&>button]:hover:bg-primary/15 dark:[&>button]:bg-primary/15",
            }}
            showOutsideDays={false}
            className="w-full bg-transparent p-0 [--cell-size:--spacing(10)]"
            classNames={{ root: cn("w-full", getDefaultClassNames().root) }}
          />
          {loading && (
            <div className="pointer-events-none absolute inset-x-0 top-12 flex justify-center">
              <Loader2Icon className="size-5 animate-spin text-muted-foreground" aria-hidden />
            </div>
          )}
        </div>

        <p className="min-h-5 text-sm text-muted-foreground" role="status">
          {picker.slots.isError && !loading ? (
            <span className="inline-flex flex-wrap items-center gap-x-2 text-destructive">
              Couldn&apos;t load open times.
              <Button type="button" variant="link" className="h-auto p-0" onClick={() => picker.slots.refetch()}>
                Try again
              </Button>
            </span>
          ) : loading ? (
            "Loading open times…"
          ) : days.size === 0 ? (
            <span className="inline-flex flex-wrap items-center gap-x-2">
              No open times in {formatMonth(month)}.
              {month < lastMonth && (
                <Button
                  type="button"
                  variant="link"
                  className="h-auto p-0"
                  onClick={() => picker.goToMonth(addMonths(month, 1))}
                >
                  Check next month
                  <ChevronRightIcon />
                </Button>
              )}
            </span>
          ) : !date ? (
            "Bold days have open times."
          ) : null}
        </p>

        <TimezonePicker label="Time zone" value={timezone} onChange={onTimezoneChange} now={now} />
      </div>

      <section
        ref={timesRef}
        aria-labelledby={timesHeadingId}
        className="flex scroll-mt-4 flex-col gap-3 md:border-l md:pl-8"
      >
        <h3 id={timesHeadingId} className={cn("font-medium", !date && "sr-only")}>
          {date ? formatDay(date) : "Available times"}
        </h3>
        {notice}
        {/* Announce the result of choosing a day to screen readers. */}
        <p className="sr-only" aria-live="polite">
          {date && !loading ? `${daySlots?.length ?? 0} times available on ${formatDay(date)}` : ""}
        </p>
        {!date ? (
          <p className="text-sm text-muted-foreground md:pt-1">Pick a day to see open times.</p>
        ) : loading ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-1">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-11 rounded-lg" />
            ))}
          </div>
        ) : daySlots?.length ? (
          <ul className="-m-1 grid grid-cols-2 gap-2 p-1 sm:grid-cols-3 md:max-h-[26rem] md:grid-cols-1 md:overflow-y-auto">
            {daySlots.map((iso) => {
              const label = formatTime(iso, timezone);
              const isCurrent = iso === currentSlot;
              return (
                <li key={iso}>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isCurrent}
                    onClick={() => onPickSlot(iso)}
                    aria-label={`${label}, ${formatDay(date)}${isCurrent ? " (current time)" : ""}`}
                    className="h-11 w-full text-sm font-semibold tabular-nums hover:border-foreground/40"
                  >
                    {label}
                    {isCurrent && <span className="text-xs font-normal text-muted-foreground">(current)</span>}
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No open times on this day. Please pick another day.</p>
        )}
      </section>
    </div>
  );
}
