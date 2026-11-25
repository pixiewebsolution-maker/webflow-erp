import type { Metadata } from "next";
import { PaidFeatureGate } from "@/components/billing/plan-gate";

export const metadata: Metadata = { title: "Booking pages" };

export default function BookingPagesLayout({ children }: { children: React.ReactNode }) {
  return <PaidFeatureGate feature="Booking">{children}</PaidFeatureGate>;
}
