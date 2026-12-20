/**
 * Meta Pixel for the public pages (homepage and sign-up), to measure our own ads.
 *
 * The ID is a public value, set at build time; with no ID nothing loads, so local copies never
 * report to the real pixel. Only the events sent from here reach Meta:
 * - autoConfig is off, so Meta doesn't collect button clicks, page details or form fields.
 * - disablePushState is on. Without it the pixel reports every in-app page change too, and after
 *   signing up the visitor carries on into /app, where the addresses belong to customers' leads.
 *
 * Meta receives the page address with each event: remove personal details from it first.
 */
const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID ?? "";

type PixelEvent = "PageView" | "CompleteRegistration";

type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[][];
  push: Fbq;
  loaded: boolean;
  version: string;
  disablePushState: boolean;
};

declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
  }
}

/** Meta's standard loader: calls are queued until their script arrives. */
function load(): Fbq {
  if (window.fbq) return window.fbq;
  const fbq = ((...args: unknown[]) => {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue.push(args);
  }) as Fbq;
  fbq.queue = [];
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  fbq.disablePushState = true;
  window.fbq = fbq;
  window._fbq ??= fbq;

  const script = document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(script);

  fbq("set", "autoConfig", false, PIXEL_ID);
  fbq("init", PIXEL_ID);
  return fbq;
}

export function trackPixel(event: PixelEvent) {
  if (!PIXEL_ID) return;
  load()("track", event);
}
