"use client";

import { STAGE_COLORS } from "@wtflo/shared";
import { useSyncExternalStore } from "react";

// ---------------------------------------------------------------- "Now" without impure render calls

function subscribeMinute(onTick: () => void) {
  const t = setInterval(onTick, 60_000);
  return () => clearInterval(t);
}
// Rounded to the minute so repeated reads return the same value between ticks.
const currentMinute = () => Math.floor(Date.now() / 60_000) * 60_000;

/** Current time (refreshed every minute). 0 during server prerender: render a skeleton until it's set. */
export function useNow() {
  return useSyncExternalStore(subscribeMinute, currentMinute, () => 0);
}

const noopSubscribe = () => () => undefined;

/** `window.location.origin` after mount ("" during prerender). */
export function useOrigin() {
  return useSyncExternalStore(
    noopSubscribe,
    () => window.location.origin,
    () => "",
  );
}

/** The browser's timezone after mount ("" during prerender). */
export function useBrowserTimezone() {
  return useSyncExternalStore(
    noopSubscribe,
    () => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
      } catch {
        return "UTC";
      }
    },
    () => "",
  );
}

// ---------------------------------------------------------------- Local-time date math (DST safe)

export const MINUTE = 60_000;

export function startOfDay(ms: number, addDays = 0): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  if (addDays) d.setDate(d.getDate() + addDays);
  return d.getTime();
}

/** Monday 00:00 of the week containing `ms`. */
export function startOfWeek(ms: number): number {
  const d = new Date(startOfDay(ms));
  const offset = (d.getDay() + 6) % 7; // Mon = 0 … Sun = 6
  d.setDate(d.getDate() - offset);
  return d.getTime();
}

export function sameDay(a: number, b: number) {
  return startOfDay(a) === startOfDay(b);
}

/** Wall-clock minutes since the start of `dayStart` (1440 for the next midnight or later). */
export function minuteOfDay(ms: number, dayStart: number): number {
  if (ms <= dayStart) return 0;
  if (ms >= startOfDay(dayStart, 1)) return 24 * 60;
  const d = new Date(ms);
  return d.getHours() * 60 + d.getMinutes();
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM-DD" of a local date. */
export function toDateInput(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "HH:MM" of a local time. */
export function toTimeInput(ms: number) {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Local "YYYY-MM-DD" (+ optional "HH:MM") → epoch ms. */
export function fromDateInput(date: string, time = "00:00"): number {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  return new Date(y!, m! - 1, d!, hh ?? 0, mm ?? 0).getTime();
}

// ---------------------------------------------------------------- "HH:MM" helpers (working hours)

export const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const fromMinutes = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

/** Every 15 minutes from 00:00 to 23:45 (and 24:00 when `withMidnight`). */
export function quarterHours(withMidnight = false): string[] {
  const list: string[] = [];
  for (let m = 0; m < 24 * 60; m += 15) list.push(fromMinutes(m));
  if (withMidnight) list.push("24:00");
  return list;
}

/** "HH:MM" → "9:00 AM" / "09:00" in the browser's locale. */
export function formatClock(t: string): string {
  const m = toMinutes(t);
  if (m >= 24 * 60) return "Midnight";
  return new Date(2000, 0, 1, Math.floor(m / 60), m % 60).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

// ---------------------------------------------------------------- Formatting

export function formatTime(ms: number | string) {
  return new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function formatTimeRange(start: number | string, end: number | string) {
  const a = new Date(start);
  const b = new Date(end);
  try {
    return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).formatRange(a, b);
  } catch {
    return `${formatTime(start)} – ${formatTime(end)}`;
  }
}

export function formatDuration(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

// ---------------------------------------------------------------- Colours

/** A stable colour per person, used when a meeting has no booking page colour. */
export function hostColor(userId: string): string {
  let h = 0;
  for (let i = 0; i < userId.length; i++) h = (h * 31 + userId.charCodeAt(i)) | 0;
  // Skip slate (index 0): it reads as "disabled".
  return STAGE_COLORS[1 + (Math.abs(h) % (STAGE_COLORS.length - 1))]!;
}

export const COLOR_NAMES: Record<string, string> = {
  "#64748b": "Slate",
  "#3b82f6": "Blue",
  "#8b5cf6": "Violet",
  "#ec4899": "Pink",
  "#f59e0b": "Amber",
  "#10b981": "Emerald",
  "#ef4444": "Red",
  "#06b6d4": "Cyan",
};
