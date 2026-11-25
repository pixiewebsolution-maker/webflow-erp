import type { TimeInterval, Weekday, WeeklyHours } from '@wtflo/shared';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const WEEKDAY_BY_INDEX: Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export interface SlotRules {
  durationMin: number;
  bufferBeforeMin: number;
  bufferAfterMin: number;
  minNoticeMin: number;
  maxDaysAhead: number;
  slotStepMin: number;
}

export interface Busy {
  start: Date;
  end: Date;
}

export interface HostAvailability {
  userId: string;
  timezone: string;
  weeklyHours: WeeklyHours;
  /** date (YYYY-MM-DD in the host's timezone) -> hours that day; [] = day off */
  overrides: Map<string, TimeInterval[]>;
  /** Existing bookings (already including their buffers) and calendar busy times. */
  busy: Busy[];
}

export interface Slot {
  start: Date;
  /** Hosts free at this time. */
  hostIds: string[];
}

/** "2026-11-11" + n days, as a date string (calendar arithmetic, no timezone). */
export function addDaysToDate(date: string, n: number): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}

function weekdayOf(date: string): Weekday {
  return WEEKDAY_BY_INDEX[new Date(`${date}T12:00:00Z`).getUTCDay()]!;
}

/** Wall-clock time on a date in a timezone -> UTC instant. "24:00" means midnight at the end of the day. */
function zonedInstant(date: string, hhmm: string, timezone: string): Date {
  if (hhmm === '24:00') return fromZonedTime(`${addDaysToDate(date, 1)}T00:00:00`, timezone);
  return fromZonedTime(`${date}T${hhmm}:00`, timezone);
}

function overlaps(start: number, end: number, busy: Busy[]): boolean {
  return busy.some((b) => start < b.end.getTime() && b.start.getTime() < end);
}

/**
 * Bookable start times between rangeStart and rangeEnd.
 * A slot is offered when at least one host is working then (weekly hours or that date's override),
 * the meeting plus its buffers doesn't overlap anything busy, and it respects minimum notice and
 * how far ahead people may book. Slots start every `slotStepMin` from the start of each working block.
 */
export function computeSlots(
  rules: SlotRules,
  hosts: HostAvailability[],
  rangeStart: Date,
  rangeEnd: Date,
  now: Date,
): Slot[] {
  const duration = rules.durationMin * MINUTE;
  const step = Math.max(5, rules.slotStepMin) * MINUTE;
  const earliest = now.getTime() + rules.minNoticeMin * MINUTE;
  const latest = now.getTime() + rules.maxDaysAhead * DAY;
  const from = Math.max(rangeStart.getTime(), earliest);
  const to = Math.min(rangeEnd.getTime(), latest);
  if (from >= to) return [];

  const free = new Map<number, string[]>();

  for (const host of hosts) {
    // Cover every local date that can touch the range (timezones can shift a day either way).
    const firstDate = formatInTimeZone(new Date(from - DAY), host.timezone, 'yyyy-MM-dd');
    const lastDate = formatInTimeZone(new Date(to + DAY), host.timezone, 'yyyy-MM-dd');

    for (let date = firstDate; date <= lastDate; date = addDaysToDate(date, 1)) {
      const intervals = host.overrides.get(date) ?? host.weeklyHours[weekdayOf(date)] ?? [];
      for (const interval of intervals) {
        const blockStart = zonedInstant(date, interval.start, host.timezone).getTime();
        const blockEnd = zonedInstant(date, interval.end, host.timezone).getTime();
        for (let t = blockStart; t + duration <= blockEnd; t += step) {
          if (t < from || t >= to) continue;
          const blockedStart = t - rules.bufferBeforeMin * MINUTE;
          const blockedEnd = t + duration + rules.bufferAfterMin * MINUTE;
          if (overlaps(blockedStart, blockedEnd, host.busy)) continue;
          const list = free.get(t);
          if (list) {
            if (!list.includes(host.userId)) list.push(host.userId);
          } else {
            free.set(t, [host.userId]);
          }
        }
      }
    }
  }

  return [...free.entries()].sort(([a], [b]) => a - b).map(([t, hostIds]) => ({ start: new Date(t), hostIds }));
}

/** Groups slots by local date in the visitor's timezone. */
export function groupSlotsByDay(slots: Slot[], timezone: string): { date: string; slots: string[] }[] {
  const days = new Map<string, string[]>();
  for (const s of slots) {
    const date = formatInTimeZone(s.start, timezone, 'yyyy-MM-dd');
    const list = days.get(date) ?? [];
    list.push(s.start.toISOString());
    days.set(date, list);
  }
  return [...days.entries()].map(([date, list]) => ({ date, slots: list }));
}

/** Start/end of a local date range in a timezone, as UTC instants ([from 00:00, to+1 00:00)). */
export function dateRangeToInstants(fromDate: string, toDate: string, timezone: string): { start: Date; end: Date } {
  return {
    start: fromZonedTime(`${fromDate}T00:00:00`, timezone),
    end: fromZonedTime(`${addDaysToDate(toDate, 1)}T00:00:00`, timezone),
  };
}
