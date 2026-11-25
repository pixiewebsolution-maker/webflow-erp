import type { Metadata } from "next";
import { PaidFeatureGate } from "@/components/billing/plan-gate";

// Re-declare the template so pages nested here (Working hours) keep the "· Wtflo CRM" suffix.
export const metadata: Metadata = { title: { default: "Calendar", template: "%s · Wtflo CRM" } };

export default function CalendarLayout({ children }: { children: React.ReactNode }) {
  return <PaidFeatureGate feature="The calendar">{children}</PaidFeatureGate>;
}
