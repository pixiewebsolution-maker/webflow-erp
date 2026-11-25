import { CalendarDaysIcon, KanbanSquareIcon, MegaphoneIcon, MessageCircleIcon } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";

const FEATURES = [
  {
    icon: MegaphoneIcon,
    title: "Meta leads, instantly",
    body: "Facebook and Instagram lead ads flow straight into your CRM, and qualified leads are sent back to Meta to improve your ads.",
  },
  {
    icon: KanbanSquareIcon,
    title: "Qualify on a board",
    body: "Drag leads through your own pipeline stages, with scoring and automatic assignment to your team.",
  },
  {
    icon: CalendarDaysIcon,
    title: "Bookings without clashes",
    body: "A booking page that creates leads, syncs with Google Calendar and never double-books.",
  },
  {
    icon: MessageCircleIcon,
    title: "WhatsApp built in",
    body: "Message leads and send booking confirmations on WhatsApp, right from the lead.",
  },
];

// Not routed for now: "/" sends visitors to sign in (see proxy.ts). Render this from app/page.tsx to bring it back.
export function LandingPage() {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-4">
        <Logo />
        <nav className="flex items-center gap-2">
          <Button asChild variant="ghost">
            <Link href="/login">Sign in</Link>
          </Button>
          <Button asChild>
            <Link href="/signup">Get started</Link>
          </Button>
        </nav>
      </header>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-16 px-4 py-16 md:py-24">
        <section className="flex max-w-3xl flex-col gap-6">
          <h1 className="text-4xl font-semibold tracking-tight text-balance md:text-5xl">
            The CRM built for marketing agencies
          </h1>
          <p className="text-lg text-pretty text-muted-foreground">
            Capture every lead from Meta ads and your booking page, qualify them on one board, book meetings without
            clashes, and follow up on WhatsApp.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/signup">Create your workspace</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/login">Sign in</Link>
            </Button>
          </div>
        </section>
        <section className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f) => (
            <div key={f.title} className="flex flex-col gap-3 rounded-xl border p-5">
              <f.icon className="size-5" />
              <h2 className="font-medium">{f.title}</h2>
              <p className="text-sm text-muted-foreground">{f.body}</p>
            </div>
          ))}
        </section>
      </main>
      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-sm text-muted-foreground">
          <span>© Wtflo CRM</span>
          <nav className="flex gap-4">
            <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
            <Link href="/terms" className="hover:text-foreground">Terms</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
