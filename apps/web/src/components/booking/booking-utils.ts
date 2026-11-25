import type { LocationType } from "@wtflo/shared";
import { Link2Icon, MapPinIcon, PhoneIcon, VideoIcon, type LucideIcon } from "lucide-react";

// Date helpers for the public booking pages. Calendar days are "YYYY-MM-DD" strings in the
// visitor's chosen timezone; instants are ISO strings (UTC) from the API.

const pad = (n: number) => String(n).padStart(2, "0");

// Creating Intl formatters is slow; slot lists format many times, so cache them.
const formatters = new Map<string, Intl.DateTimeFormat>();
function fmt(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = JSON.stringify(options);
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", options);
    formatters.set(key, f);
  }
  return f;
}

export function allTimezones(): string[] {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return ["UTC"];
  }
}

/** The calendar day of an instant in a timezone, as YYYY-MM-DD. */
export function ymdInTz(ms: number, timeZone: string): string {
  const parts = fmt({ timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(ms);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** YYYY-MM-DD → a local Date at midnight (what react-day-picker works with). */
export function ymdToDate(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y!, m! - 1, d!);
}

export function dateToYmd(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "YYYY-MM" plus n months. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y!, m! - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

/** Days to load for a month: from today (or the 1st) to the last day of the month. */
export function monthRange(month: string, today: string): { from: string; to: string } | null {
  const [y, m] = month.split("-").map(Number);
  const first = `${month}-01`;
  const last = `${month}-${pad(new Date(y!, m!, 0).getDate())}`;
  const from = first > today ? first : today;
  return from > last ? null : { from, to: last };
}

/** "9:30 am" in the given timezone. */
export function formatTime(iso: string, timeZone: string): string {
  return fmt({ timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(iso)).toLowerCase();
}

/** "9:30 am – 10:00 am" */
export function formatTimeRange(startIso: string, endIso: string, timeZone: string): string {
  return `${formatTime(startIso, timeZone)} – ${formatTime(endIso, timeZone)}`;
}

/** "Thursday, November 12, 2026" for an instant in a timezone. */
export function formatDateInTz(iso: string, timeZone: string): string {
  return fmt({ timeZone, weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(new Date(iso));
}

/** "Thursday, November 12" for a calendar day. */
export function formatDay(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return fmt({ timeZone: "UTC", weekday: "long", month: "long", day: "numeric" }).format(Date.UTC(y!, m! - 1, d!));
}

/** "November 2026" for a "YYYY-MM" month. */
export function formatMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return fmt({ timeZone: "UTC", month: "long", year: "numeric" }).format(Date.UTC(y!, m! - 1, 1));
}

/** "America/New_York" → "America/New York" */
export function tzName(tz: string): string {
  return tz.replaceAll("_", " ");
}

/** "GMT-5" for a timezone at an instant. */
export function tzOffset(tz: string, ms: number): string {
  try {
    const part = fmt({ timeZone: tz, timeZoneName: "shortOffset" })
      .formatToParts(ms)
      .find((p) => p.type === "timeZoneName");
    return part?.value ?? "";
  } catch {
    return "";
  }
}

/** "with Jane", "with Jane or Bob" */
export function hostsLabel(names: string[]): string {
  if (names.length === 0) return "";
  return `with ${new Intl.ListFormat("en", { type: "disjunction" }).format(names)}`;
}

export function durationLabel(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const rest = min % 60;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}

export const LOCATION_ICONS: Record<LocationType, LucideIcon> = {
  GOOGLE_MEET: VideoIcon,
  PHONE: PhoneIcon,
  IN_PERSON: MapPinIcon,
  CUSTOM_LINK: Link2Icon,
};

export function isUrl(value: string | null | undefined): value is string {
  return !!value && /^https?:\/\/\S+$/i.test(value.trim());
}

/** Link that opens Google Calendar with the event filled in. */
export function googleCalendarUrl(e: {
  title: string;
  startAt: string;
  endAt: string;
  details?: string;
  location?: string | null;
}): string {
  const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: e.title,
    dates: `${stamp(e.startAt)}/${stamp(e.endAt)}`,
  });
  if (e.details) params.set("details", e.details);
  if (e.location) params.set("location", e.location);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
