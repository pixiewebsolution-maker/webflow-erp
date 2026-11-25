"use client";

import { useSyncExternalStore } from "react";
import { PALETTE_KEY, THEME_KEY } from "./appearance-script";

/**
 * Per-device look: light/dark (or follow the system) and the colour style (blue or monochrome).
 * Stored in localStorage and applied to <html> as the `dark` class and `data-palette`.
 * APPEARANCE_SCRIPT applies it before the first paint, so pages never flash the wrong theme.
 */
export type ThemeMode = "light" | "dark" | "system";
export type Palette = "blue" | "mono";
export interface Appearance {
  theme: ThemeMode;
  palette: Palette;
}

const DEFAULT: Appearance = { theme: "light", palette: "blue" };

function read(): Appearance {
  try {
    const theme = localStorage.getItem(THEME_KEY);
    const palette = localStorage.getItem(PALETTE_KEY);
    return {
      theme: theme === "dark" || theme === "system" ? theme : "light",
      palette: palette === "mono" ? "mono" : "blue",
    };
  } catch {
    return DEFAULT;
  }
}

const systemDark = () => typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;

function apply({ theme, palette }: Appearance) {
  const dark = theme === "dark" || (theme === "system" && systemDark());
  const el = document.documentElement;
  el.classList.toggle("dark", dark);
  el.style.colorScheme = dark ? "dark" : "light";
  el.dataset.palette = palette;
}

const listeners = new Set<() => void>();
let snapshot: Appearance | null = null;

function subscribe(cb: () => void) {
  listeners.add(cb);
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const onSystem = () => {
    const current = read();
    if (current.theme === "system") apply(current);
    cb();
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_KEY || e.key === PALETTE_KEY) {
      snapshot = read();
      apply(snapshot);
      cb();
    }
  };
  media.addEventListener("change", onSystem);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    media.removeEventListener("change", onSystem);
    window.removeEventListener("storage", onStorage);
  };
}

function getSnapshot(): Appearance {
  const next = read();
  if (!snapshot || snapshot.theme !== next.theme || snapshot.palette !== next.palette) snapshot = next;
  return snapshot;
}

export function setAppearance(change: Partial<Appearance>) {
  const next = { ...read(), ...change };
  try {
    localStorage.setItem(THEME_KEY, next.theme);
    localStorage.setItem(PALETTE_KEY, next.palette);
  } catch {
    // Private mode: still apply for this page.
  }
  snapshot = next;
  apply(next);
  listeners.forEach((l) => l());
}

/** Current appearance (defaults on the server and during hydration). */
export function useAppearance(): Appearance {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT);
}

/** Whether dark colours are showing right now. */
export function useIsDark(): boolean {
  const { theme } = useAppearance();
  return useSyncExternalStore(
    subscribe,
    () => theme === "dark" || (theme === "system" && systemDark()),
    () => false,
  );
}
