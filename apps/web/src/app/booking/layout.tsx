import type { Metadata } from "next";

// Manage links are private to the invitee: keep them out of search engines.
export const metadata: Metadata = { title: "Your booking", robots: { index: false, follow: false } };

/** Public manage-booking page: no dashboard chrome. */
export default function BookingLayout({ children }: { children: React.ReactNode }) {
  return children;
}
