"use client";

import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

/**
 * Platform admin area: separate from the agency app. Renders right away (the page checks who is
 * signed in); the API itself only answers PLATFORM_ADMIN_EMAILS.
 */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col bg-canvas">
      <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-border/70 bg-background/90 px-4 backdrop-blur md:px-8">
        <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
          W
        </span>
        <span className="font-semibold tracking-tight">Wtflo</span>
        <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary">Admin</span>
        <Button asChild variant="ghost" size="sm" className="ml-auto">
          <Link href="/app">
            <ArrowLeftIcon />
            Back to app
          </Link>
        </Button>
      </header>
      <main className="mx-auto flex w-full max-w-7xl min-w-0 flex-1 flex-col gap-6 px-4 py-6 md:px-8 md:py-8">
        {children}
      </main>
    </div>
  );
}
