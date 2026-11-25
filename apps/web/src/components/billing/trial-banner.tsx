"use client";

import { ClockIcon, CreditCardIcon, LockIcon } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useBilling } from "@/lib/billing-queries";

/** Thin bar under the top bar: days left in the trial, trial ended, or a failed renewal. */
export function TrialBanner() {
  const { data } = useBilling();
  if (!data) return null;

  let icon = <ClockIcon className="size-4 shrink-0 text-primary" />;
  let text: string;
  let cta = "Choose a plan";
  if (data.access === "trial") {
    const d = data.trialDaysLeft ?? 0;
    text = d === 0 ? "Your free trial ends today." : `Your free trial ends in ${d} day${d === 1 ? "" : "s"}.`;
  } else if (data.access === "limited") {
    icon = <LockIcon className="size-4 shrink-0 text-primary" />;
    text = "Your free trial has ended. You can see your first few leads; subscribe to unlock everything.";
    cta = "Subscribe";
  } else if (data.subscription?.status === "PAST_DUE") {
    icon = <CreditCardIcon className="size-4 shrink-0 text-warning" />;
    text = "Your last payment didn't go through. Razorpay will try again; check your card to avoid losing access.";
    cta = "View billing";
  } else {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-3 border-b bg-primary-soft/60 px-4 py-2.5 text-sm md:px-8">
      {icon}
      <span className="flex-1">{text}</span>
      <Button asChild size="sm" variant={data.access === "trial" ? "outline" : "default"}>
        <Link href="/app/settings/billing">{cta}</Link>
      </Button>
    </div>
  );
}
