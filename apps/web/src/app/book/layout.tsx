import type { Metadata } from "next";

export const metadata: Metadata = { title: "Book a meeting" };

/** Public booking pages: no dashboard chrome. Each page draws its own frame (embed mode drops it). */
export default function BookLayout({ children }: { children: React.ReactNode }) {
  return children;
}
