"use client";

import { useEffect, useRef, useState } from "react";

// How long a roll takes.
const DURATION_MS = 500;
// Fast start, gentle landing.
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * A number that rolls from its previous value to the new one instead of jumping.
 * The first value shows as-is (no roll on page load). Screen readers get only the final value.
 */
export function AnimatedNumber({
  value,
  format,
  className,
  hideZero = false,
}: {
  value: number;
  format: (n: number) => string;
  className?: string;
  /** Keep the space but show nothing at 0 (after rolling down to it). */
  hideZero?: boolean;
}) {
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);

  useEffect(() => {
    const from = shownRef.current;
    if (from === value) return;
    if (prefersReducedMotion()) {
      shownRef.current = value;
      const frame = requestAnimationFrame(() => setShown(value));
      return () => cancelAnimationFrame(frame);
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION_MS);
      const next = t === 1 ? value : from + (value - from) * easeOutCubic(t);
      shownRef.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    // A newer value mid-roll starts from wherever the number is now.
    return () => cancelAnimationFrame(frame);
  }, [value]);

  if (hideZero && value <= 0 && shown <= 0) return <span className={className} />;
  return (
    <span className={className}>
      <span aria-hidden>{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
