"use client";

import { useEffect, useSyncExternalStore, type RefObject } from "react";
import { browserTimezone } from "@/lib/scheduling-queries";

function subscribeMinute(onTick: () => void) {
  const t = setInterval(onTick, 60_000);
  return () => clearInterval(t);
}
// Rounded to the minute so repeated reads return the same value between ticks.
const currentMinute = () => Math.floor(Date.now() / 60_000) * 60_000;

/** Current time (refreshed every minute). Null while prerendering on the server. */
export function useNow(): number | null {
  return useSyncExternalStore(subscribeMinute, currentMinute, () => null);
}

const noSubscribe = () => () => {};
const readBrowserTimezone = () => browserTimezone("");

/** The visitor's timezone from the browser. Null while prerendering (or if unknown). */
export function useBrowserTimezone(): string | null {
  return useSyncExternalStore(noSubscribe, readBrowserTimezone, () => null) || null;
}

/**
 * In embed mode (?embed=1) the page sits in an iframe on the agency's website: make the page
 * background transparent and tell the parent window our height so it can size the iframe.
 * The parent can listen for `{ type: "wtflo:resize", height }` messages.
 */
export function useEmbedMode(embed: boolean, contentRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!embed) return;
    const html = document.documentElement;
    const body = document.body;
    const prev = [html.style.background, body.style.background];
    html.style.background = "transparent";
    body.style.background = "transparent";

    let observer: ResizeObserver | null = null;
    const el = contentRef.current;
    if (el && window.parent !== window && "ResizeObserver" in window) {
      observer = new ResizeObserver(() => {
        // Only the content height is shared, so any origin may receive it.
        window.parent.postMessage({ type: "wtflo:resize", height: Math.ceil(el.getBoundingClientRect().height) }, "*");
      });
      observer.observe(el);
    }
    return () => {
      html.style.background = prev[0]!;
      body.style.background = prev[1]!;
      observer?.disconnect();
    };
  }, [embed, contentRef]);
}
