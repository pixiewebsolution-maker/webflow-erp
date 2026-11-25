"use client";

import { CheckIcon, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type SetupStep = {
  /** Short label for the card, e.g. "Invite team". */
  label: string;
  /** Full sentence for the tooltip. */
  description: string;
  icon: LucideIcon;
  done: boolean;
  href?: string;
  comingSoon?: boolean;
};

/** "Get started" as one row of small cards instead of a full-page checklist. Hidden once all is done. */
export function SetupStrip({ steps }: { steps: SetupStep[] }) {
  const actionable = steps.filter((s) => !s.comingSoon);
  const doneCount = steps.filter((s) => s.done).length;
  if (actionable.every((s) => s.done)) return null;

  return (
    <section aria-label="Get started" className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold">Get started</h2>
          <span className="rounded-full bg-primary-soft px-1.5 py-0.5 text-[11px] font-semibold text-primary tabular-nums">
            {doneCount}/{steps.length}
          </span>
        </div>
        <div className="h-1.5 w-28 overflow-hidden rounded-full bg-primary-soft" aria-hidden>
          <div className="h-full rounded-full bg-primary" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
        </div>
      </div>
      {/* One row; scrolls sideways on narrow screens. */}
      <ol className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:thin] xl:grid xl:grid-cols-7 xl:overflow-visible">
        {steps.map((s) => {
          const card = (
            <div
              className={cn(
                "flex h-full w-40 min-w-0 shrink-0 snap-start items-center gap-2.5 rounded-xl border p-2.5 transition-colors xl:w-full",
                s.done ? "border-transparent bg-muted/50" : s.comingSoon ? "border-dashed" : "hover:border-primary/40 hover:bg-primary-soft/40",
              )}
            >
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-lg",
                  s.done ? "bg-success-soft text-success" : s.comingSoon ? "bg-muted text-muted-foreground" : "bg-primary-soft text-primary",
                )}
              >
                {s.done ? <CheckIcon className="size-4" strokeWidth={2.5} /> : <s.icon className="size-4" />}
              </span>
              <span className="flex min-w-0 flex-col">
                <span className={cn("truncate text-xs font-medium", s.done && "text-muted-foreground")}>{s.label}</span>
                <span className="truncate text-[11px] text-muted-foreground">
                  {s.done ? "Done" : s.comingSoon ? "Coming soon" : "To do"}
                </span>
              </span>
            </div>
          );
          return (
            <li key={s.label} className="flex shrink-0 xl:min-w-0">
              <Tooltip>
                <TooltipTrigger asChild>
                  {s.href && !s.done && !s.comingSoon ? (
                    <Link href={s.href} className="flex w-full min-w-0 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/40">
                      {card}
                    </Link>
                  ) : (
                    <div tabIndex={0} className="flex w-full min-w-0 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/40">
                      {card}
                    </div>
                  )}
                </TooltipTrigger>
                <TooltipContent>{s.description}</TooltipContent>
              </Tooltip>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
