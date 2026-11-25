"use client";

import { CheckIcon, MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { setAppearance, useAppearance, type Palette, type ThemeMode } from "@/lib/appearance";
import { cn } from "@/lib/utils";

const THEMES: { value: ThemeMode; label: string; icon: typeof SunIcon }[] = [
  { value: "light", label: "Light", icon: SunIcon },
  { value: "dark", label: "Dark", icon: MoonIcon },
  { value: "system", label: "Match my device", icon: MonitorIcon },
];

const PALETTES: { value: Palette; label: string; note: string; swatches: string[] }[] = [
  { value: "blue", label: "Blue", note: "The default Wtflo colours", swatches: ["#2864d9", "#b4ec3c", "#c8d9fb"] },
  { value: "mono", label: "Monochrome", note: "Black, white and greys only", swatches: ["#18181b", "#71717a", "#d9d9de"] },
];

/** Settings → Profile → Appearance. Saved on this device and applied instantly. */
export function AppearanceSettings() {
  const { theme, palette } = useAppearance();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Appearance</CardTitle>
        <CardDescription>Choose how Wtflo looks on this device. Changes apply straight away.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <fieldset className="flex flex-col gap-2.5">
          <legend className="mb-2.5 text-sm font-medium">Theme</legend>
          <div role="radiogroup" aria-label="Theme" className="grid gap-2 sm:grid-cols-3">
            {THEMES.map((t) => {
              const selected = theme === t.value;
              return (
                <button
                  key={t.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setAppearance({ theme: t.value })}
                  className={cn(
                    "flex items-center gap-2.5 rounded-xl border px-3.5 py-3 text-left text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                    selected ? "border-primary bg-primary-soft/60 ring-1 ring-primary" : "hover:bg-muted/60",
                  )}
                >
                  <t.icon className={cn("size-4", selected ? "text-primary" : "text-muted-foreground")} />
                  {t.label}
                  {selected && <CheckIcon className="ml-auto size-4 text-primary" />}
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2.5">
          <legend className="mb-2.5 text-sm font-medium">Colour style</legend>
          <div role="radiogroup" aria-label="Colour style" className="grid gap-2 sm:grid-cols-2">
            {PALETTES.map((p) => {
              const selected = palette === p.value;
              return (
                <button
                  key={p.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setAppearance({ palette: p.value })}
                  className={cn(
                    "flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                    selected ? "border-primary bg-primary-soft/60 ring-1 ring-primary" : "hover:bg-muted/60",
                  )}
                >
                  <span className="flex -space-x-1.5" aria-hidden>
                    {p.swatches.map((c) => (
                      <span key={c} className="size-5 rounded-full ring-2 ring-card" style={{ background: c }} />
                    ))}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-medium">{p.label}</span>
                    <span className="text-xs text-muted-foreground">{p.note}</span>
                  </span>
                  {selected && <CheckIcon className="size-4 shrink-0 text-primary" />}
                </button>
              );
            })}
          </div>
        </fieldset>
      </CardContent>
    </Card>
  );
}
