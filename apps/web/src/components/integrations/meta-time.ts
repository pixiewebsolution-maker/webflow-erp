"use client";

import { useSyncExternalStore } from "react";

function subscribeMinute(onTick: () => void) {
  const t = setInterval(onTick, 60_000);
  return () => clearInterval(t);
}
// Rounded to the minute so repeated reads return the same value between ticks.
const currentMinute = () => Math.floor(Date.now() / 60_000) * 60_000;

/** Current time (refreshed every minute). 0 during server prerender, so never trust it before data has loaded. */
export function useNow() {
  return useSyncExternalStore(subscribeMinute, currentMinute, () => 0);
}

const noopSubscribe = () => () => {};

/** This site's origin, only known in the browser (null during prerender). */
export function useOrigin() {
  return useSyncExternalStore(
    noopSubscribe,
    () => window.location.origin,
    () => null,
  );
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 86_400_000],
  ["month", 30 * 86_400_000],
  ["week", 7 * 86_400_000],
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
];

/** "3 days ago", "yesterday", "just now". Empty when `now` is unknown (0). */
export function relativeTime(iso: string, now: number): string {
  if (!now) return "";
  const diff = Date.parse(iso) - now;
  const abs = Math.abs(diff);
  if (abs < 60_000) return "just now";
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  for (const [unit, ms] of UNITS) {
    if (abs >= ms) return rtf.format(Math.round(diff / ms), unit);
  }
  return "just now";
}

export function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
