"use client";

import {
  WEEKDAY_LABELS,
  WEEKDAYS,
  type AvailabilityResponse,
  type TimeInterval,
  type UpdateAvailabilityInput,
  type Weekday,
} from "@wtflo/shared";
import { ArrowLeftIcon, CalendarOffIcon, CalendarPlusIcon, CopyIcon, InfoIcon, PencilIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { toast } from "sonner";
import { MemberSelect } from "@/components/crm/pickers";
import { PageHeader } from "@/components/page-header";
import { nextRange, RangesEditor, rangesProblem } from "@/components/scheduling/hours-editor";
import { formatClock, fromDateInput, startOfDay, toDateInput, useNow } from "@/components/scheduling/time";
import { TimezoneSelect } from "@/components/timezone-select";
import { useIsAdmin } from "@/components/workspace-context";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useMe } from "@/lib/queries";
import { useAvailability, useUpdateAvailability } from "@/lib/scheduling-queries";
import { cn } from "@/lib/utils";

type DayState = { on: boolean; ranges: TimeInterval[] };
type Override = AvailabilityResponse["overrides"][number];

const MON_FRI: Weekday[] = ["mon", "tue", "wed", "thu", "fri"];

function errorText(e: unknown, fallback: string) {
  return e instanceof Error ? e.message : fallback;
}

function formatRanges(ranges: TimeInterval[]) {
  return ranges.map((r) => `${formatClock(r.start)} – ${formatClock(r.end)}`).join(", ");
}

function formatOverrideDate(date: string) {
  return new Date(fromDateInput(date)).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function AvailabilityPage() {
  const isAdmin = useIsAdmin();
  const me = useMe();
  const memberId = useId();
  // null = my own hours.
  const [userId, setUserId] = useState<string | null>(null);
  const availability = useAvailability(userId);
  const myId = me.data?.id ?? null;

  return (
    <div className="flex max-w-3xl min-w-0 flex-col gap-6">
      <PageHeader
        title="Working hours"
        description="When people can book meetings with you."
        actions={
          <Button variant="ghost" size="sm" asChild>
            <Link href="/app/calendar">
              <ArrowLeftIcon />
              Calendar
            </Link>
          </Button>
        }
      />

      <Alert>
        <InfoIcon />
        <AlertDescription>
          Booking pages only offer times inside these hours, minus meetings that are already booked and busy times from a
          connected Google Calendar.
        </AlertDescription>
      </Alert>

      {isAdmin && (
        <Field className="max-w-xs">
          <FieldLabel htmlFor={memberId}>Whose hours</FieldLabel>
          <MemberSelect
            id={memberId}
            value={userId ?? myId}
            allowUnassigned={false}
            placeholder="Me"
            onChange={(id) => setUserId(id && id !== myId ? id : null)}
          />
        </Field>
      )}

      {availability.isError ? (
        <Card>
          <CardContent className="flex flex-col items-start gap-3">
            <p className="text-sm text-muted-foreground">{availability.error.message}</p>
            <Button variant="outline" size="sm" onClick={() => availability.refetch()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : !availability.data ? (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-96 w-full rounded-xl" />
          <Skeleton className="h-40 w-full rounded-xl" />
        </div>
      ) : (
        <AvailabilityEditor key={availability.data.userId} data={availability.data} userId={userId} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Editor

function toDays(data: AvailabilityResponse): Record<Weekday, DayState> {
  return Object.fromEntries(
    WEEKDAYS.map((d) => {
      const ranges = data.weeklyHours[d] ?? [];
      return [d, { on: ranges.length > 0, ranges }];
    }),
  ) as Record<Weekday, DayState>;
}

function toPayload(timezone: string, days: Record<Weekday, DayState>, overrides: Override[]): UpdateAvailabilityInput {
  const sortRanges = (r: TimeInterval[]) => [...r].sort((a, b) => a.start.localeCompare(b.start));
  return {
    timezone,
    weeklyHours: Object.fromEntries(
      WEEKDAYS.map((d) => [d, days[d].on ? sortRanges(days[d].ranges) : []]),
    ) as UpdateAvailabilityInput["weeklyHours"],
    overrides: [...overrides]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((o) => ({ date: o.date, intervals: sortRanges(o.intervals) })),
  };
}

function AvailabilityEditor({ data, userId }: { data: AvailabilityResponse; userId: string | null }) {
  const save = useUpdateAvailability(userId);
  const tzId = useId();
  const [timezone, setTimezone] = useState(data.timezone);
  const [days, setDays] = useState(() => toDays(data));
  const [overrides, setOverrides] = useState<Override[]>(data.overrides);
  const [overrideDialog, setOverrideDialog] = useState<{ open: boolean; initial: Override | null; key: number }>({
    open: false,
    initial: null,
    key: 0,
  });

  const payload = toPayload(timezone, days, overrides);
  const dirty = JSON.stringify(payload) !== JSON.stringify(toPayload(data.timezone, toDays(data), data.overrides));
  const problems = WEEKDAYS.some((d) => days[d].on && rangesProblem(days[d].ranges));

  function setDay(day: Weekday, next: DayState) {
    // Removing the last range switches the day off.
    setDays((all) => ({ ...all, [day]: next.ranges.length ? next : { on: false, ranges: [] } }));
  }

  function toggleDay(day: Weekday, on: boolean) {
    setDays((all) => {
      const cur = all[day];
      const ranges = on && !cur.ranges.length ? [nextRange([])!] : cur.ranges;
      return { ...all, [day]: { on, ranges } };
    });
  }

  function copyDay(from: Weekday, targets: Weekday[]) {
    setDays((all) => {
      const src = all[from];
      const next = { ...all };
      for (const d of targets) next[d] = { on: src.on, ranges: src.ranges.map((r) => ({ ...r })) };
      return next;
    });
    toast.success(`Copied ${WEEKDAY_LABELS[from]}'s hours`);
  }

  function upsertOverride(o: Override) {
    setOverrides((list) => [...list.filter((x) => x.date !== o.date), o].sort((a, b) => a.date.localeCompare(b.date)));
    setOverrideDialog((s) => ({ ...s, open: false }));
  }

  async function submit() {
    try {
      await save.mutateAsync(payload);
      toast.success("Working hours saved");
    } catch (e) {
      toast.error(errorText(e, "Couldn't save working hours"));
    }
  }

  function reset() {
    setTimezone(data.timezone);
    setDays(toDays(data));
    setOverrides(data.overrides);
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Weekly hours</CardTitle>
          <CardDescription>Turn a day off, or add more than one range for a break.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <Field className="max-w-sm">
            <FieldLabel htmlFor={tzId}>Timezone</FieldLabel>
            <TimezoneSelect id={tzId} value={timezone} onChange={setTimezone} />
            <FieldDescription>Hours below are in this timezone.</FieldDescription>
          </Field>
          <ul className="flex flex-col divide-y divide-border/70 rounded-xl border border-border/70">
            {WEEKDAYS.map((d) => (
              <DayRow
                key={d}
                day={d}
                value={days[d]}
                onToggle={(on) => toggleDay(d, on)}
                onChange={(ranges) => setDay(d, { on: true, ranges })}
                onCopy={(targets) => copyDay(d, targets)}
              />
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Date overrides</CardTitle>
          <CardDescription>Days off or different hours on specific dates, like holidays.</CardDescription>
          <CardAction>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setOverrideDialog((s) => ({ open: true, initial: null, key: s.key + 1 }))}
            >
              <CalendarPlusIcon />
              Add a date
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          {overrides.length === 0 ? (
            <p className="rounded-xl border border-dashed bg-canvas/50 p-6 text-center text-sm text-muted-foreground">
              No overrides. Your weekly hours apply every week.
            </p>
          ) : (
            <OverrideList
              overrides={overrides}
              onEdit={(o) => setOverrideDialog((s) => ({ open: true, initial: o, key: s.key + 1 }))}
              onRemove={(date) => setOverrides((list) => list.filter((o) => o.date !== date))}
            />
          )}
        </CardContent>
      </Card>

      {/* Sticky so the save button stays in reach on long pages and phones. */}
      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-end gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur md:-mx-6 md:px-6">
        {dirty && <span className="mr-auto text-sm text-muted-foreground">You have unsaved changes</span>}
        <Button variant="ghost" disabled={!dirty || save.isPending} onClick={reset}>
          Discard
        </Button>
        <Button disabled={!dirty || problems || save.isPending} onClick={() => void submit()}>
          {save.isPending ? "Saving…" : "Save hours"}
        </Button>
      </div>

      <Dialog open={overrideDialog.open} onOpenChange={(open) => setOverrideDialog((s) => ({ ...s, open }))}>
        <DialogContent className="sm:max-w-md">
          <OverrideForm
            key={overrideDialog.key}
            initial={overrideDialog.initial}
            onCancel={() => setOverrideDialog((s) => ({ ...s, open: false }))}
            onSave={upsertOverride}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

function DayRow({
  day,
  value,
  onToggle,
  onChange,
  onCopy,
}: {
  day: Weekday;
  value: DayState;
  onToggle: (on: boolean) => void;
  onChange: (ranges: TimeInterval[]) => void;
  onCopy: (targets: Weekday[]) => void;
}) {
  const switchId = useId();
  const label = WEEKDAY_LABELS[day];
  return (
    <li className="flex flex-col gap-3 px-3 py-3 sm:flex-row sm:items-start">
      <div className="flex h-7 items-center gap-3 sm:w-36 sm:shrink-0">
        <Switch id={switchId} checked={value.on} onCheckedChange={onToggle} />
        <label htmlFor={switchId} className={cn("text-sm font-medium", !value.on && "text-muted-foreground")}>
          {label}
        </label>
      </div>
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <div className="min-w-0 flex-1">
          {value.on ? (
            <RangesEditor ranges={value.ranges} onChange={onChange} label={label} />
          ) : (
            <p className="flex h-7 items-center text-sm text-muted-foreground">Unavailable</p>
          )}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="shrink-0 text-muted-foreground"
              aria-label={`Copy ${label}'s hours to other days`}
              title="Copy to other days"
            >
              <CopyIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onCopy(MON_FRI.filter((d) => d !== day))}>
              Copy to all weekdays (Mon–Fri)
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onCopy(WEEKDAYS.filter((d) => d !== day))}>
              Copy to every day
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}

function OverrideList({
  overrides,
  onEdit,
  onRemove,
}: {
  overrides: Override[];
  onEdit: (o: Override) => void;
  onRemove: (date: string) => void;
}) {
  const now = useNow();
  const today = now ? toDateInput(now) : "";
  return (
    <ul className="flex flex-col divide-y divide-border/70 rounded-xl border border-border/70">
      {overrides.map((o) => {
        const past = !!today && o.date < today;
        return (
          <li key={o.date} className={cn("flex items-center gap-3 px-3 py-2.5 text-sm", past && "text-muted-foreground")}>
            {o.intervals.length === 0 ? (
              <CalendarOffIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            ) : (
              <CalendarPlusIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            )}
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="font-medium">
                {formatOverrideDate(o.date)}
                {past && <span className="ml-2 text-xs font-normal">(past)</span>}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {o.intervals.length === 0 ? "Unavailable all day" : formatRanges(o.intervals)}
              </span>
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              className="shrink-0 text-muted-foreground"
              aria-label={`Edit ${formatOverrideDate(o.date)}`}
              onClick={() => onEdit(o)}
            >
              <PencilIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="shrink-0 text-muted-foreground hover:text-destructive"
              aria-label={`Remove ${formatOverrideDate(o.date)}`}
              onClick={() => onRemove(o.date)}
            >
              <Trash2Icon />
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

function OverrideForm({
  initial,
  onCancel,
  onSave,
}: {
  initial: Override | null;
  onCancel: () => void;
  onSave: (o: Override) => void;
}) {
  const now = useNow();
  const radioId = useId();
  const [date, setDate] = useState<string | null>(initial?.date ?? null);
  const [mode, setMode] = useState<"off" | "custom">(initial && initial.intervals.length > 0 ? "custom" : "off");
  const [ranges, setRanges] = useState<TimeInterval[]>(
    initial?.intervals.length ? initial.intervals : [{ start: "09:00", end: "17:00" }],
  );
  const problem = mode === "custom" ? (ranges.length ? rangesProblem(ranges) : "Add at least one range") : null;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!date || problem) return;
    onSave({ date, intervals: mode === "off" ? [] : ranges });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <DialogHeader>
        <DialogTitle>{initial ? "Edit date override" : "Add a date override"}</DialogTitle>
        <DialogDescription>
          Pick a date, then make it a day off or set different hours. Remember to save your hours afterwards.
        </DialogDescription>
      </DialogHeader>
      <div className="flex justify-center rounded-lg border">
        <Calendar
          mode="single"
          weekStartsOn={1}
          selected={date ? new Date(fromDateInput(date)) : undefined}
          defaultMonth={date ? new Date(fromDateInput(date)) : undefined}
          disabled={now ? { before: new Date(startOfDay(now)) } : undefined}
          onSelect={(d) => setDate(d ? toDateInput(d.getTime()) : null)}
        />
      </div>
      <RadioGroup value={mode} onValueChange={(v) => setMode(v as "off" | "custom")} className="gap-3">
        <div className="flex items-center gap-2">
          <RadioGroupItem id={`${radioId}-off`} value="off" />
          <label htmlFor={`${radioId}-off`} className="text-sm">
            Unavailable all day
          </label>
        </div>
        <div className="flex items-center gap-2">
          <RadioGroupItem id={`${radioId}-custom`} value="custom" />
          <label htmlFor={`${radioId}-custom`} className="text-sm">
            Different hours
          </label>
        </div>
      </RadioGroup>
      {mode === "custom" && (
        <div className="flex flex-col gap-2">
          <RangesEditor ranges={ranges} onChange={setRanges} label={date ? formatOverrideDate(date) : "this date"} />
          {ranges.length === 0 && (
            <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setRanges([nextRange([])!])}>
              Add hours
            </Button>
          )}
        </div>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={!date || !!problem}>
          {initial ? "Update date" : "Add date"}
        </Button>
      </DialogFooter>
    </form>
  );
}
