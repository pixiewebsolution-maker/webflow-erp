"use client";

import { LIMITED_LEAD_COUNT } from "@wtflo/shared";
import { LockIcon, SparklesIcon } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useBilling } from "@/lib/billing-queries";
import { cn } from "@/lib/utils";

/** Full-page lock for features that need a plan once the trial is over (calendar, booking, tasks). */
export function PaidFeatureGate({ feature, children }: { feature: string; children: React.ReactNode }) {
  const billing = useBilling();
  if (billing.data?.access !== "limited") return children;
  return (
    <div className="flex flex-1 items-center justify-center py-12">
      <div className="flex max-w-md flex-col items-center gap-4 rounded-2xl border bg-card p-8 text-center shadow-card">
        <span className="flex size-12 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <LockIcon className="size-5" />
        </span>
        <div className="flex flex-col gap-1.5">
          <h1 className="text-lg font-semibold">{feature} is part of your plan</h1>
          <p className="text-sm text-muted-foreground">
            Your free trial has ended. Choose a plan to get {feature.toLowerCase()} back, along with all your leads.
            Nothing has been deleted.
          </p>
        </div>
        <Button asChild>
          <Link href="/app/settings/billing">Choose a plan</Link>
        </Button>
      </div>
    </div>
  );
}

/** Shown under the visible leads on the board and leads list in limited mode. */
export function LockedLeadsNotice({ className }: { className?: string }) {
  const billing = useBilling();
  if (billing.data?.access !== "limited") return null;
  const hidden = billing.data.hiddenLeadCount;
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-4 rounded-xl border border-primary/20 bg-primary-soft/60 p-4",
        className,
      )}
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-card text-primary shadow-card">
        <LockIcon className="size-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-sm font-medium">
          {hidden > 0
            ? `${hidden} more lead${hidden === 1 ? " is" : "s are"} waiting for you`
            : "Your free trial has ended"}
        </p>
        <p className="text-[13px] text-muted-foreground">
          You can see your first {LIMITED_LEAD_COUNT} leads (name, phone and email). Subscribe to unlock every lead,
          editing, the calendar and bookings. New Facebook leads keep arriving in the meantime.
        </p>
      </div>
      <Button asChild>
        <Link href="/app/settings/billing">
          <SparklesIcon />
          Unlock all leads
        </Link>
      </Button>
    </div>
  );
}
