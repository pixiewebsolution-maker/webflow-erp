import type { Metadata } from "next";
import { PaidFeatureGate } from "@/components/billing/plan-gate";

export const metadata: Metadata = { title: "Tasks" };

export default function TasksLayout({ children }: { children: React.ReactNode }) {
  return <PaidFeatureGate feature="Tasks">{children}</PaidFeatureGate>;
}
