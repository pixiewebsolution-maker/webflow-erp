"use client";

import type { BookingResponse } from "@wtflo/shared";
import {
  CalendarDaysIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  Clock3Icon,
  GlobeIcon,
  Link2Icon,
  PlusIcon,
  UsersIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { BookMeetingDialog } from "@/components/scheduling/book-meeting-dialog";
import { BookingDetailsSheet } from "@/components/scheduling/booking-details-sheet";
import { AgendaList, TimeGrid } from "@/components/scheduling/calendar-views";
import { hostColor, startOfDay, startOfWeek, useBrowserTimezone, useNow } from "@/components/scheduling/time";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent } from "@/components/ui/card";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsMobile } from "@/hooks/use-mobile";
import { useMembers } from "@/lib/queries";
import { useCalendar } from "@/lib/scheduling-queries";
import { cn } from "@/lib/utils";

type View = "week" | "day" | "agenda";
const AGENDA_DAYS = 14;

const VIEWS: { value: View; label: string }[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "agenda", label: "List" },
];

export default function CalendarPage() {
  // Dates depend on the visitor's clock and timezone: render them in the browser only.
  const now = useNow();
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader
        title="Calendar"
        description="Meetings booked by your leads and your team."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/app/calendar/availability">
                <Clock3Icon />
                Working hours
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/app/booking-pages">
                <Link2Icon />
                Booking pages
              </Link>
            </Button>
          </div>
        }
      />
      {now === 0 ? <CalendarSkeleton /> : <CalendarScreen now={now} />}
    </div>
  );
}

/** The white panel that holds the toolbar and the calendar, like the dashboard's panels. */
const PANEL = "flex min-w-0 flex-col gap-4 rounded-2xl border border-border/70 bg-card p-4 shadow-card sm:p-5";

function CalendarSkeleton() {
  return (
    <div className={PANEL}>
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="ml-auto h-8 w-56" />
      </div>
      <Skeleton className="h-[min(46rem,calc(100svh-15rem))] min-h-96 w-full rounded-xl" />
    </div>
  );
}

function rangeOf(view: View, anchor: number): { from: number; to: number; days: number[] } {
  if (view === "day") {
    const from = startOfDay(anchor);
    return { from, to: startOfDay(from, 1), days: [from] };
  }
  if (view === "week") {
    const from = startOfWeek(anchor);
    return { from, to: startOfDay(from, 7), days: Array.from({ length: 7 }, (_, i) => startOfDay(from, i)) };
  }
  const from = startOfDay(anchor);
  return { from, to: startOfDay(from, AGENDA_DAYS), days: [] };
}

function rangeLabel(view: View, from: number, to: number) {
  if (view === "day") {
    return new Date(from).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  }
  const last = new Date(startOfDay(to, -1));
  try {
    return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).formatRange(
      new Date(from),
      last,
    );
  } catch {
    return `${new Date(from).toLocaleDateString()} – ${last.toLocaleDateString()}`;
  }
}

function CalendarScreen({ now }: { now: number }) {
  const isMobile = useIsMobile();
  const timezone = useBrowserTimezone();
  const members = useMembers();
  const [viewChoice, setViewChoice] = useState<View | null>(null);
  // Phones open on the list; wider screens on the week.
  const view: View = viewChoice ?? (isMobile ? "agenda" : "week");
  const [anchor, setAnchor] = useState(() => startOfDay(now));
  const [people, setPeople] = useState<string[]>([]);
  const [selected, setSelected] = useState<{ open: boolean; booking: BookingResponse | null }>({
    open: false,
    booking: null,
  });
  // "Book a meeting" pop-up, opened by clicking an empty slot (start time) or the New meeting button.
  const [creating, setCreating] = useState<{ open: boolean; start: number | null }>({ open: false, start: null });

  const { from, to, days } = rangeOf(view, anchor);
  const calendar = useCalendar(new Date(from).toISOString(), new Date(to).toISOString(), people);

  const memberNames = new Map((members.data ?? []).map((m) => [m.userId, m.name]));
  const showOwner = people.length !== 1;
  const bookings = calendar.data?.bookings ?? [];
  const busy = calendar.data?.busy ?? [];

  // Keep the open sheet in sync with refetched data (falls back to the last copy we had).
  const openBooking = selected.booking
    ? (bookings.find((b) => b.id === selected.booking?.id) ?? selected.booking)
    : null;

  function step(dir: -1 | 1) {
    const n = view === "day" ? 1 : view === "week" ? 7 : AGENDA_DAYS;
    setAnchor((a) => startOfDay(a, dir * n));
  }

  const select = (booking: BookingResponse) => setSelected({ open: true, booking });

  return (
    <section className={PANEL} aria-label="Calendar">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" onClick={() => setAnchor(startOfDay(Date.now()))}>
            Today
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Previous" onClick={() => step(-1)}>
            <ChevronLeftIcon />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Next" onClick={() => step(1)}>
            <ChevronRightIcon />
          </Button>
        </div>
        <JumpToDate label={rangeLabel(view, from, to)} anchor={anchor} onPick={setAnchor} />
        {calendar.isPlaceholderData && (
          <span className="text-xs text-muted-foreground" aria-live="polite">
            Updating…
          </span>
        )}
        <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
          <PeopleFilter value={people} onChange={setPeople} />
          <ViewSwitch value={view} onChange={setViewChoice} />
          <Button size="sm" onClick={() => setCreating({ open: true, start: null })}>
            <PlusIcon />
            New meeting
          </Button>
        </div>
      </div>

      {calendar.isError && !calendar.data ? (
        <Card>
          <CardContent className="flex flex-col items-start gap-3">
            <p className="text-sm text-muted-foreground">{calendar.error.message}</p>
            <Button variant="outline" size="sm" onClick={() => calendar.refetch()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : !calendar.data ? (
        <Skeleton className="h-[min(46rem,calc(100svh-15rem))] min-h-96 w-full rounded-xl" />
      ) : view === "agenda" ? (
        <AgendaList
          from={from}
          days={AGENDA_DAYS}
          bookings={bookings}
          busy={busy}
          now={now}
          memberNames={memberNames}
          showBusyOwner={showOwner}
          onSelect={select}
        />
      ) : (
        <TimeGrid
          days={days}
          bookings={bookings}
          busy={busy}
          now={now}
          memberNames={memberNames}
          showBusyOwner={showOwner}
          onSelect={select}
          onCreate={(start) => setCreating({ open: true, start })}
        />
      )}

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <GlobeIcon className="size-3.5" />
        Times are shown in your timezone{timezone ? `: ${timezone.replaceAll("_", " ")}` : ""}.
      </p>

      <BookingDetailsSheet
        booking={openBooking}
        open={selected.open}
        onOpenChange={(open) => setSelected((s) => ({ ...s, open }))}
        onChanged={(booking) => setSelected((s) => ({ ...s, booking }))}
      />
      <BookMeetingDialog
        start={creating.start}
        open={creating.open}
        onOpenChange={(open) => setCreating((c) => ({ ...c, open }))}
      />
    </section>
  );
}

function JumpToDate({ label, anchor, onPick }: { label: string; anchor: number; onPick: (day: number) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="px-2 text-base font-semibold" aria-label={`${label}. Pick a date`}>
          {label}
          <ChevronDownIcon className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={new Date(anchor)}
          defaultMonth={new Date(anchor)}
          weekStartsOn={1}
          onSelect={(d) => {
            if (!d) return;
            onPick(startOfDay(d.getTime()));
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

function ViewSwitch({ value, onChange }: { value: View; onChange: (v: View) => void }) {
  return <Segmented value={value} onChange={onChange} options={VIEWS} label="Calendar view" />;
}

/** Multi-select of members; nobody selected = everyone the API lets me see. */
function PeopleFilter({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const members = useMembers();
  const [open, setOpen] = useState(false);
  const selected = new Set(value);
  const names = (members.data ?? []).filter((m) => selected.has(m.userId)).map((m) => m.name);
  const label =
    value.length === 0 ? "Everyone" : value.length === 1 ? (names[0] ?? "1 person") : `${value.length} people`;

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange([...next]);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="max-w-56 min-w-0" aria-label={`People shown: ${label}`}>
          <UsersIcon />
          <span className="truncate">{label}</span>
          <ChevronDownIcon className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-0" align="end">
        <Command>
          <CommandInput placeholder="Search people…" />
          <CommandList>
            <CommandEmpty>No one found</CommandEmpty>
            <CommandGroup>
              <CommandItem value="__everyone__ Everyone" onSelect={() => onChange([])}>
                <CalendarDaysIcon />
                <span className="flex-1">Everyone</span>
                <CheckIcon className={cn("size-4", value.length === 0 ? "opacity-100" : "opacity-0")} />
              </CommandItem>
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup heading="People">
              {members.data?.map((m) => (
                <CommandItem key={m.userId} value={`${m.name} ${m.email}`} onSelect={() => toggle(m.userId)}>
                  <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: hostColor(m.userId) }} />
                  <span className="flex-1 truncate">{m.name}</span>
                  <CheckIcon className={cn("size-4", selected.has(m.userId) ? "opacity-100" : "opacity-0")} />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
