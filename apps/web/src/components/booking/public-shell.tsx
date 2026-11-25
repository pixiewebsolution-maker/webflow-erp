"use client";

import Link from "next/link";
import { useRef } from "react";
import { cn } from "@/lib/utils";
import { useEmbedMode } from "./booking-hooks";

/**
 * Page frame for the public booking pages: centered content and a small "Powered by" footer.
 * In embed mode (inside an iframe) the frame is dropped so only the card shows.
 */
export function PublicShell({ embed = false, children }: { embed?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEmbedMode(embed, ref);

  return (
    <div ref={ref} className={cn("flex w-full flex-col", !embed && "min-h-svh")}>
      <main className={cn("flex flex-1 justify-center", embed ? "p-2" : "px-4 py-6 sm:items-center sm:py-12")}>
        {children}
      </main>
      {!embed && <PoweredBy />}
    </div>
  );
}

export function PoweredBy({ className }: { className?: string }) {
  return (
    <footer className={cn("px-4 pb-6 text-center text-xs text-muted-foreground", className)}>
      Powered by{" "}
      <Link
        href="/"
        target="_blank"
        rel="noopener"
        className="font-medium text-foreground/80 underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        Wtflo CRM
      </Link>
    </footer>
  );
}
