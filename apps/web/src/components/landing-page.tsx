import { CalendarDaysIcon, KanbanSquareIcon, ListChecksIcon, MegaphoneIcon } from "lucide-react";
import Link from "next/link";
import { COMPANY } from "@/components/legal-page";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";

// Describe only what the product does today: Google and Meta reviewers compare this page with the app.
const FEATURES = [
  {
    icon: MegaphoneIcon,
    title: "Meta leads, instantly",
    body: "Leads from your Facebook and Instagram lead ads arrive in your CRM within seconds, ready to follow up.",
  },
  {
    icon: KanbanSquareIcon,
    title: "Qualify on a board",
    body: "Drag leads through your own pipeline stages, score them and assign them to your team.",
  },
  {
    icon: CalendarDaysIcon,
    title: "Bookings without clashes",
    body: "A booking page that creates leads, offers only the times you are free and adds each meeting to your Google Calendar.",
  },
  {
    icon: ListChecksIcon,
    title: "Follow-ups that happen",
    body: "Tasks and reminders on every lead, so no enquiry is forgotten.",
  },
];

/** Public homepage at "/" for signed-out visitors (see app/page.tsx and proxy.ts). */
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
            clashes, and follow up on time.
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
        <section className="flex max-w-3xl flex-col gap-3">
          <h2 className="text-xl font-semibold">How {COMPANY.product} uses your Google account</h2>
          <p className="text-pretty text-muted-foreground">
            You can sign in with Google, which shares your name and email address with us. If you choose to connect Google
            Calendar, {COMPANY.product} reads when you are busy so your booking page only offers free times, and adds
            booked meetings to your calendar. We do not use your Google data for advertising, and
            you can disconnect at any time. Read the details in our{" "}
            <Link href="/privacy" className="text-foreground underline underline-offset-4">
              Privacy Policy
            </Link>
            .
          </p>
        </section>
      </main>
      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-sm text-muted-foreground">
          <span>
            © {COMPANY.legalName}. {COMPANY.product} is a product of {COMPANY.legalName}.
          </span>
          <nav className="flex gap-4">
            <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
            <Link href="/terms" className="hover:text-foreground">Terms</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
