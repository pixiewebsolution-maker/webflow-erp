"use client";

import type { BookingResponse, CalendarResponse } from "@wtflo/shared";
import { CalendarXIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { bookingColor, statusClass, STATUS_LABELS } from "./booking-details-sheet";
import { formatTime, formatTimeRange, minuteOfDay, sameDay, startOfDay } from "./time";

type Busy = CalendarResponse["busy"][number];

/** Height of one hour in the time grid, in px. */
export const HOUR_PX = 48;
/** The grid opens scrolled to this hour. */
const FIRST_VISIBLE_HOUR = 7;
const MIN_EVENT_PX = 22;
/** Clicking the grid books in half-hour steps, 30 minutes long by default. */
const SLOT_MIN = 30;

type Item =
  | { kind: "booking"; key: string; start: number; end: number; booking: BookingResponse }
  | { kind: "busy"; key: string; start: number; end: number; busy: Busy };

type Placed = Item & { top: number; height: number; col: number; cols: number };

/** Items touching the day [dayStart, next midnight), clipped and laid out side by side when they overlap. */
function layoutDay(items: Item[], dayStart: number): Placed[] {
  const dayEnd = startOfDay(dayStart, 1);
  const inDay = items
    .filter((i) => i.start < dayEnd && i.end > dayStart)
    .sort((a, b) => a.start - b.start || b.end - a.end);

  const placed: Placed[] = [];
  let cluster: Placed[] = [];
  let columns: number[] = []; // end time of the last item in each column
  let clusterEnd = -Infinity;

  const flush = () => {
    for (const p of cluster) p.cols = columns.length;
    cluster = [];
    columns = [];
  };

  for (const item of inDay) {
    if (item.start >= clusterEnd) {
      flush();
      clusterEnd = -Infinity;
    }
    let col = columns.findIndex((end) => end <= item.start);
    if (col === -1) {
      col = columns.length;
      columns.push(item.end);
    } else {
      columns[col] = item.end;
    }
    clusterEnd = Math.max(clusterEnd, item.end);

    const startMin = minuteOfDay(Math.max(item.start, dayStart), dayStart);
    const endMin = minuteOfDay(Math.min(item.end, dayEnd), dayStart);
    const top = (startMin / 60) * HOUR_PX;
    const height = Math.max(((endMin - startMin) / 60) * HOUR_PX, MIN_EVENT_PX);
    const p: Placed = { ...item, top, height, col, cols: 1 };
    cluster.push(p);
    placed.push(p);
  }
  flush();
  return placed;
}

function toItems(bookings: BookingResponse[], busy: Busy[]): Item[] {
  return [
    ...bookings.map<Item>((b) => ({
      kind: "booking",
      key: b.id,
      start: Date.parse(b.startAt),
      end: Date.parse(b.endAt),
      booking: b,
    })),
    ...busy.map<Item>((x, i) => ({
      kind: "busy",
      key: `busy-${x.userId}-${x.start}-${i}`,
      start: Date.parse(x.start),
      end: Date.parse(x.end),
      busy: x,
    })),
  ];
}

const BUSY_STYLE: React.CSSProperties = {
  backgroundImage:
    "repeating-linear-gradient(135deg, color-mix(in oklch, var(--muted-foreground) 22%, transparent) 0 5px, transparent 5px 10px)",
};

// ---------------------------------------------------------------- Week / day grid

export function TimeGrid({
  days,
  bookings,
  busy,
  now,
  memberNames,
  showBusyOwner,
  onSelect,
  onCreate,
}: {
  /** Local midnights of the days shown, in order. */
  days: number[];
  bookings: BookingResponse[];
  busy: Busy[];
  now: number;
  memberNames: Map<string, string>;
  showBusyOwner: boolean;
  onSelect: (b: BookingResponse) => void;
  /** Clicking an empty slot: the slot's start time (snapped to the half hour). */
  onCreate?: (start: number) => void;
}) {
  const items = toItems(bookings, busy);
  // The half-hour slot under the mouse, previewed as "+ New meeting".
  const [slot, setSlot] = useState<{ day: number; min: number } | null>(null);
  const slotAt = (e: React.MouseEvent<HTMLDivElement>, day: number) => {
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    const min = Math.min(23 * 60 + 30, Math.max(0, Math.floor(((y / HOUR_PX) * 60) / SLOT_MIN) * SLOT_MIN));
    const start = new Date(day).setHours(0, min, 0, 0);
    return { min, start };
  };
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const nowMin = minuteOfDay(now, startOfDay(now));
  const single = days.length === 1;

  return (
    <div
      // Opens at 7:00 (or near the current time late in the evening); the whole day is a scroll away.
      ref={(el) => {
        if (!el || el.dataset.scrolled) return;
        const todayShown = days.some((d) => sameDay(d, now));
        const nowHour = Math.floor(nowMin / 60);
        const hour = todayShown && (nowHour >= 20 || nowHour < FIRST_VISIBLE_HOUR) ? Math.max(0, nowHour - 2) : FIRST_VISIBLE_HOUR;
        el.scrollTop = hour * HOUR_PX;
        el.dataset.scrolled = "1";
      }}
      className="relative h-[min(46rem,calc(100svh-15rem))] min-h-96 overflow-auto rounded-xl border border-border/70 bg-card"
    >
      <div className={cn("grid", single ? "grid-cols-[3.5rem_1fr]" : "min-w-[46rem] grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]")}>
        {/* Day headers */}
        <div className="sticky top-0 left-0 z-30 border-b bg-card" />
        {days.map((d) => {
          const today = sameDay(d, now);
          const date = new Date(d);
          return (
            <div
              key={d}
              className="sticky top-0 z-20 flex items-center justify-center gap-1.5 border-b border-l bg-card px-1 py-2 text-center"
            >
              <span className={cn("text-xs uppercase", today ? "font-semibold text-primary" : "text-muted-foreground")}>
                {date.toLocaleDateString(undefined, { weekday: single ? "long" : "short" })}
              </span>
              <span
                className={cn(
                  "flex size-7 items-center justify-center rounded-full text-sm font-medium tabular-nums",
                  today && "bg-primary text-primary-foreground",
                )}
                aria-current={today ? "date" : undefined}
              >
                {date.getDate()}
              </span>
            </div>
          );
        })}

        {/* Hour labels */}
        <div className="sticky left-0 z-10 bg-card" style={{ height: 24 * HOUR_PX }}>
          {hours.map((h) =>
            h === 0 ? null : (
              <span
                key={h}
                className="absolute right-2 -translate-y-1/2 text-[11px] text-muted-foreground tabular-nums"
                style={{ top: h * HOUR_PX }}
              >
                {new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: "numeric" })}
              </span>
            ),
          )}
        </div>

        {/* Day columns */}
        {days.map((d) => {
          const today = sameDay(d, now);
          const placed = layoutDay(items, d);
          return (
            <div
              key={d}
              className={cn("relative border-l", today && "bg-primary/[0.03]", onCreate && "cursor-pointer")}
              style={{ height: 24 * HOUR_PX }}
              onMouseMove={
                onCreate
                  ? (e) => {
                      // Only over empty space, and never in the past.
                      const { min, start } = slotAt(e, d);
                      const free = e.target === e.currentTarget && start + SLOT_MIN * 60_000 > now;
                      setSlot((s) => (!free ? null : s?.day === d && s.min === min ? s : { day: d, min }));
                    }
                  : undefined
              }
              onMouseLeave={onCreate ? () => setSlot(null) : undefined}
              onClick={
                onCreate
                  ? (e) => {
                      if (e.target !== e.currentTarget) return;
                      const { start } = slotAt(e, d);
                      if (start + SLOT_MIN * 60_000 <= now) return;
                      setSlot(null);
                      onCreate(start);
                    }
                  : undefined
              }
            >
              {slot?.day === d && (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-1 z-[1] flex items-center gap-1 rounded-md border border-dashed border-primary/50 bg-primary-soft/70 px-1.5 text-[11px] font-medium text-primary"
                  style={{ top: (slot.min / 60) * HOUR_PX + 1, height: (SLOT_MIN / 60) * HOUR_PX - 2 }}
                >
                  <PlusIcon className="size-3 shrink-0" />
                  <span className="truncate">
                    New meeting · {formatTime(new Date(d).setHours(0, slot.min, 0, 0))}
                  </span>
                </div>
              )}
              {hours.map((h) => (
                <div
                  key={h}
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 border-t border-border/60"
                  style={{ top: h * HOUR_PX }}
                />
              ))}

              {placed.map((p) => {
                const style: React.CSSProperties = {
                  top: p.top,
                  height: p.height,
                  left: `calc(${(p.col / p.cols) * 100}% + 2px)`,
                  width: `calc(${100 / p.cols}% - 4px)`,
                };
                if (p.kind === "busy") {
                  const owner = memberNames.get(p.busy.userId);
                  return (
                    <div
                      key={p.key}
                      className="absolute z-[1] overflow-hidden rounded-md border border-dashed border-muted-foreground/40 bg-muted/60 px-1.5 py-0.5 text-[11px] leading-tight text-muted-foreground"
                      style={{ ...style, ...BUSY_STYLE }}
                      title={`Busy (Google)${owner ? ` · ${owner}` : ""} · ${formatTimeRange(p.start, p.end)}`}
                    >
                      <span className="block truncate font-medium">Busy (Google)</span>
                      {showBusyOwner && owner && p.height > 34 && <span className="block truncate">{owner}</span>}
                    </div>
                  );
                }
                const b = p.booking;
                const color = bookingColor(b);
                const compact = p.height < 40;
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => onSelect(b)}
                    className={cn(
                      "absolute z-[2] flex flex-col overflow-hidden rounded-md border-l-[3px] px-1.5 py-0.5 text-left text-[11px] leading-tight text-foreground shadow-xs outline-none hover:z-[3] hover:brightness-95 focus-visible:z-[3] focus-visible:ring-2 focus-visible:ring-ring dark:hover:brightness-125",
                      p.end <= now && "opacity-70",
                    )}
                    style={{ ...style, borderLeftColor: color, backgroundColor: `color-mix(in oklch, ${color} 18%, var(--card))` }}
                    aria-label={`${b.title} with ${b.lead.name}, ${formatTimeRange(p.start, p.end)}, ${STATUS_LABELS[b.status]}`}
                  >
                    <span className={cn("truncate font-medium", statusClass(b.status))}>
                      {compact ? `${formatTime(p.start)} ${b.title}` : b.title}
                    </span>
                    {!compact && <span className="truncate text-muted-foreground">{b.lead.name}</span>}
                    {p.height >= 56 && <span className="truncate text-muted-foreground">{formatTimeRange(p.start, p.end)}</span>}
                  </button>
                );
              })}

              {today && (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 z-[4] border-t-2 border-red-500"
                  style={{ top: (nowMin / 60) * HOUR_PX }}
                >
                  <span className="absolute -top-[5px] -left-[5px] size-2 rounded-full bg-red-500" />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Agenda (list)

export function AgendaList({
  from,
  days,
  bookings,
  busy,
  now,
  memberNames,
  showBusyOwner,
  onSelect,
}: {
  from: number;
  days: number;
  bookings: BookingResponse[];
  busy: Busy[];
  now: number;
  memberNames: Map<string, string>;
  showBusyOwner: boolean;
  onSelect: (b: BookingResponse) => void;
}) {
  const items = toItems(bookings, busy).sort((a, b) => a.start - b.start || a.end - b.end);
  const groups: { day: number; items: Item[] }[] = [];
  for (let i = 0; i < days; i++) {
    const day = startOfDay(from, i);
    const next = startOfDay(from, i + 1);
    // A meeting is listed on the day it starts (or on the first day shown if it started earlier).
    const list = items.filter((it) => (i === 0 ? it.start < next && it.end > day : it.start >= day && it.start < next));
    if (list.length) groups.push({ day, items: list });
  }

  if (!groups.length) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed bg-canvas/50 p-10 text-center">
        <span className="flex size-10 items-center justify-center rounded-full bg-muted">
          <CalendarXIcon className="size-5 text-muted-foreground" />
        </span>
        <p className="font-medium">No meetings in this period</p>
        <p className="max-w-sm text-sm text-muted-foreground">
          Meetings booked through your booking pages or from a lead show up here.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {groups.map((g) => {
        const today = sameDay(g.day, now);
        return (
          <section key={g.day} className="flex flex-col gap-2">
            <h2 className={cn("flex items-baseline gap-2 text-sm font-medium", today && "text-primary")}>
              {new Date(g.day).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
              {today && <span className="text-xs font-normal">Today</span>}
            </h2>
            <ul className="flex flex-col divide-y divide-border/70 rounded-xl border border-border/70 bg-card">
              {g.items.map((it) => {
                if (it.kind === "busy") {
                  const owner = memberNames.get(it.busy.userId);
                  return (
                    <li key={it.key} className="flex items-center gap-3 px-3 py-2.5 text-sm text-muted-foreground">
                      <span className="w-24 shrink-0 text-xs tabular-nums sm:w-32">{formatTimeRange(it.start, it.end)}</span>
                      <span className="h-8 w-1 shrink-0 rounded-full" style={BUSY_STYLE} aria-hidden />
                      <span className="min-w-0 flex-1 truncate">
                        Busy (Google){showBusyOwner && owner ? ` · ${owner}` : ""}
                      </span>
                    </li>
                  );
                }
                const b = it.booking;
                return (
                  <li key={it.key}>
                    <button
                      type="button"
                      onClick={() => onSelect(b)}
                      className={cn(
                        "flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm outline-none first:rounded-t-xl last:rounded-b-xl hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset",
                        it.end <= now && "text-muted-foreground",
                      )}
                    >
                      <span className="w-24 shrink-0 text-xs tabular-nums sm:w-32">{formatTimeRange(it.start, it.end)}</span>
                      <span className="h-8 w-1 shrink-0 rounded-full" style={{ backgroundColor: bookingColor(b) }} aria-hidden />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className={cn("truncate font-medium", statusClass(b.status))}>{b.title}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          {b.lead.name} · {b.host.name}
                          {b.status !== "CONFIRMED" ? ` · ${STATUS_LABELS[b.status]}` : ""}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
