"use client";

import {
  LOCATION_LABELS,
  LOCATION_TYPES,
  STAGE_COLORS,
  type CreateEventTypeInput,
  type EventTypeResponse,
  type LocationType,
} from "@wtflo/shared";
import { CheckIcon, InfoIcon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { StageSelect } from "@/components/crm/pickers";
import { useWorkspaceContext } from "@/components/workspace-context";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldSet, FieldLegend } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { usePipelines } from "@/lib/crm-queries";
import { useMe, useMembers } from "@/lib/queries";
import { useEventTypeMutations } from "@/lib/scheduling-queries";
import { cn } from "@/lib/utils";
import { fromDraft, QuestionsEditor, questionsProblem, toDraft, type QuestionDraft } from "./questions-editor";
import { COLOR_NAMES } from "./time";

const DURATION_PRESETS = [15, 30, 45, 60];
const SLOT_STEPS = [5, 10, 15, 20, 30, 45, 60, 90, 120];
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function slugify(text: string) {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

type FormState = {
  title: string;
  slug: string;
  /** Once the slug is edited by hand it stops following the title. */
  slugTouched: boolean;
  description: string;
  duration: string;
  customDuration: boolean;
  locationType: LocationType;
  locationValue: string;
  hostIds: string[];
  bufferBefore: string;
  bufferAfter: string;
  minNoticeHours: string;
  maxDaysAhead: string;
  slotStep: string;
  pipelineId: string | null;
  stageId: string | null;
  questions: QuestionDraft[];
  color: string;
  active: boolean;
};

function initialState(et: EventTypeResponse | null, myId: string | null): FormState {
  if (!et) {
    return {
      title: "",
      slug: "",
      slugTouched: false,
      description: "",
      duration: "30",
      customDuration: false,
      locationType: "GOOGLE_MEET",
      locationValue: "",
      hostIds: myId ? [myId] : [],
      bufferBefore: "0",
      bufferAfter: "0",
      minNoticeHours: "4",
      maxDaysAhead: "30",
      slotStep: "30",
      pipelineId: null,
      stageId: null,
      questions: [],
      color: STAGE_COLORS[1],
      active: true,
    };
  }
  return {
    title: et.title,
    slug: et.slug,
    slugTouched: true,
    description: et.description ?? "",
    duration: String(et.durationMin),
    customDuration: !DURATION_PRESETS.includes(et.durationMin),
    locationType: et.locationType,
    locationValue: et.locationValue ?? "",
    hostIds: et.hosts.map((h) => h.id),
    bufferBefore: String(et.bufferBeforeMin),
    bufferAfter: String(et.bufferAfterMin),
    minNoticeHours: String(Math.round((et.minNoticeMin / 60) * 100) / 100),
    maxDaysAhead: String(et.maxDaysAhead),
    slotStep: String(et.slotStepMin),
    pipelineId: et.pipelineId,
    stageId: et.stageId,
    questions: et.questions.map(toDraft),
    color: et.color,
    active: et.active,
  };
}

const int = (s: string) => (s.trim() === "" ? NaN : Number(s));
const intIn = (s: string, min: number, max: number) => {
  const n = int(s);
  return Number.isInteger(n) && n >= min && n <= max;
};

type Errors = Partial<Record<keyof FormState, string>>;

function validate(f: FormState): Errors {
  const e: Errors = {};
  if (!f.title.trim()) e.title = "Give the booking page a title";
  if (f.slug && !SLUG_RE.test(f.slug)) e.slug = "Use lowercase letters, numbers and single dashes";
  if (!intIn(f.duration, 5, 480)) e.duration = "Between 5 and 480 minutes";
  if (f.locationType === "CUSTOM_LINK" && !/^https?:\/\/\S+$/i.test(f.locationValue.trim()))
    e.locationValue = "Paste the full meeting link, starting with https://";
  if (f.hostIds.length === 0) e.hostIds = "Pick at least one host";
  if (!intIn(f.bufferBefore, 0, 240)) e.bufferBefore = "0–240 minutes";
  if (!intIn(f.bufferAfter, 0, 240)) e.bufferAfter = "0–240 minutes";
  const notice = int(f.minNoticeHours);
  if (!(notice >= 0 && notice <= 720)) e.minNoticeHours = "0–720 hours";
  if (!intIn(f.maxDaysAhead, 1, 365)) e.maxDaysAhead = "1–365 days";
  const q = questionsProblem(f.questions);
  if (q) e.questions = q;
  return e;
}

function toInput(f: FormState): CreateEventTypeInput {
  const value = f.locationValue.trim();
  return {
    title: f.title.trim(),
    ...(f.slug ? { slug: f.slug } : {}),
    description: f.description.trim() || null,
    durationMin: int(f.duration),
    bufferBeforeMin: int(f.bufferBefore),
    bufferAfterMin: int(f.bufferAfter),
    minNoticeMin: Math.round(int(f.minNoticeHours) * 60),
    maxDaysAhead: int(f.maxDaysAhead),
    slotStepMin: int(f.slotStep),
    locationType: f.locationType,
    locationValue: f.locationType === "GOOGLE_MEET" ? null : value || null,
    questions: f.questions.map(fromDraft),
    hostIds: f.hostIds,
    pipelineId: f.stageId ? f.pipelineId : null,
    stageId: f.stageId,
    color: f.color,
    active: f.active,
  };
}

/** Create or edit a booking page in a side sheet. Re-mount (key) to reset the form. */
export function EventTypeSheet({
  open,
  onOpenChange,
  eventType,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventType: EventTypeResponse | null;
}) {
  const me = useMe();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 p-0 data-[side=right]:sm:max-w-xl">
        {me.data ? (
          <EventTypeForm eventType={eventType} myId={me.data.id} onDone={() => onOpenChange(false)} />
        ) : (
          <>
            <SheetHeader>
              <SheetTitle>{eventType ? "Edit booking page" : "New booking page"}</SheetTitle>
              <SheetDescription>Loading…</SheetDescription>
            </SheetHeader>
            <div className="p-4">
              <Skeleton className="h-96 w-full" />
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function EventTypeForm({
  eventType,
  myId,
  onDone,
}: {
  eventType: EventTypeResponse | null;
  myId: string;
  onDone: () => void;
}) {
  const { create, update } = useEventTypeMutations();
  const members = useMembers();
  const pipelines = usePipelines();
  const { workspace } = useWorkspaceContext();
  const ids = {
    title: useId(),
    slug: useId(),
    description: useId(),
    duration: useId(),
    location: useId(),
    locationValue: useId(),
    hosts: useId(),
    bufferBefore: useId(),
    bufferAfter: useId(),
    notice: useId(),
    ahead: useId(),
    step: useId(),
    stage: useId(),
    active: useId(),
  };
  const [f, setF] = useState(() => initialState(eventType, myId));
  const [submitted, setSubmitted] = useState(false);
  const errors = validate(f);
  const shown: Errors = submitted ? errors : {};
  const pending = create.isPending || update.isPending;
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setF((s) => ({ ...s, [key]: value }));

  // Workspace part of the public URL (from an existing page, else the workspace slug).
  const pathPrefix = eventType
    ? eventType.bookingPath.slice(0, eventType.bookingPath.length - eventType.slug.length)
    : `/book/${workspace?.slug ?? "your-workspace"}/`;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    const first = Object.values(errors)[0];
    if (first) {
      toast.error(first);
      return;
    }
    const input = toInput(f);
    try {
      if (eventType) {
        await update.mutateAsync({ id: eventType.id, ...input });
        toast.success("Booking page saved");
      } else {
        const created = await create.mutateAsync(input);
        toast.success(`${created.title} is live`);
      }
      onDone();
    } catch (err) {
      // 409: the URL is taken by another booking page.
      toast.error(err instanceof Error ? err.message : "Couldn't save the booking page");
    }
  }

  const toggleHost = (id: string, on: boolean) =>
    set("hostIds", on ? [...new Set([...f.hostIds, id])] : f.hostIds.filter((h) => h !== id));

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <SheetHeader className="border-b pr-12">
        <SheetTitle>{eventType ? "Edit booking page" : "New booking page"}</SheetTitle>
        <SheetDescription>Leads pick a time that suits them; the meeting and the lead are created for you.</SheetDescription>
      </SheetHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto p-4">
        {/* ------------------------------------------------ Basics */}
        <FieldGroup>
          <Field data-invalid={!!shown.title}>
            <FieldLabel htmlFor={ids.title}>Title</FieldLabel>
            <Input
              id={ids.title}
              autoFocus
              value={f.title}
              maxLength={80}
              placeholder="e.g. Free strategy call"
              aria-invalid={!!shown.title}
              onChange={(e) => {
                const title = e.target.value;
                setF((s) => ({ ...s, title, ...(s.slugTouched ? {} : { slug: slugify(title) }) }));
              }}
            />
            <FieldError>{shown.title}</FieldError>
          </Field>
          <Field data-invalid={!!shown.slug}>
            <FieldLabel htmlFor={ids.slug}>Page URL</FieldLabel>
            <div className="flex min-w-0 items-center rounded-lg border bg-muted/40 focus-within:ring-3 focus-within:ring-ring/50">
              <span className="hidden max-w-[55%] shrink-0 truncate pl-2.5 text-sm text-muted-foreground sm:block">
                {pathPrefix}
              </span>
              <Input
                id={ids.slug}
                value={f.slug}
                maxLength={60}
                placeholder="free-strategy-call"
                aria-invalid={!!shown.slug}
                className="min-w-0 flex-1 border-0 bg-transparent shadow-none focus-visible:ring-0 sm:pl-0.5 dark:bg-transparent"
                onChange={(e) =>
                  setF((s) => ({
                    ...s,
                    slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 60),
                    slugTouched: true,
                  }))
                }
                onBlur={() => set("slug", f.slug.replace(/-+/g, "-").replace(/^-|-$/g, ""))}
              />
            </div>
            {shown.slug ? (
              <FieldError>{shown.slug}</FieldError>
            ) : (
              <FieldDescription>
                {eventType ? "Changing it breaks links you've already shared." : "Made from the title. You can change it."}
              </FieldDescription>
            )}
          </Field>
          <Field>
            <FieldLabel htmlFor={ids.description}>Description</FieldLabel>
            <Textarea
              id={ids.description}
              value={f.description}
              maxLength={2000}
              rows={3}
              placeholder="What the call is about and what to prepare."
              onChange={(e) => set("description", e.target.value)}
            />
          </Field>
        </FieldGroup>

        {/* ------------------------------------------------ Duration & location */}
        <FieldGroup>
          <Field data-invalid={!!shown.duration}>
            <FieldLabel htmlFor={ids.duration}>Duration</FieldLabel>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Duration presets">
              {DURATION_PRESETS.map((m) => {
                const on = !f.customDuration && f.duration === String(m);
                return (
                  <Button
                    key={m}
                    type="button"
                    size="sm"
                    variant={on ? "default" : "outline"}
                    aria-pressed={on}
                    onClick={() => setF((s) => ({ ...s, duration: String(m), customDuration: false }))}
                  >
                    {m} min
                  </Button>
                );
              })}
              <Button
                type="button"
                size="sm"
                variant={f.customDuration ? "default" : "outline"}
                aria-pressed={f.customDuration}
                onClick={() => set("customDuration", true)}
              >
                Custom
              </Button>
              {f.customDuration && (
                <div className="flex items-center gap-2">
                  <Input
                    id={ids.duration}
                    type="number"
                    inputMode="numeric"
                    min={5}
                    max={480}
                    step={5}
                    value={f.duration}
                    aria-invalid={!!shown.duration}
                    className="h-7 w-20"
                    onChange={(e) => set("duration", e.target.value)}
                  />
                  <span className="text-sm text-muted-foreground">minutes</span>
                </div>
              )}
            </div>
            <FieldError>{shown.duration}</FieldError>
          </Field>

          <Field>
            <FieldLabel htmlFor={ids.location}>Location</FieldLabel>
            <Select value={f.locationType} onValueChange={(v) => set("locationType", v as LocationType)}>
              <SelectTrigger id={ids.location} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LOCATION_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {LOCATION_LABELS[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {f.locationType === "GOOGLE_MEET" && (
              <FieldDescription className="flex items-start gap-1.5">
                <InfoIcon className="mt-0.5 size-3.5 shrink-0" />
                Meet links are created when the host has connected Google Calendar.
              </FieldDescription>
            )}
          </Field>

          {f.locationType !== "GOOGLE_MEET" && (
            <Field data-invalid={!!shown.locationValue}>
              <FieldLabel htmlFor={ids.locationValue}>
                {f.locationType === "IN_PERSON"
                  ? "Address"
                  : f.locationType === "PHONE"
                    ? "Phone number (optional)"
                    : "Meeting link"}
              </FieldLabel>
              {f.locationType === "IN_PERSON" ? (
                <Textarea
                  id={ids.locationValue}
                  rows={2}
                  maxLength={500}
                  value={f.locationValue}
                  placeholder="Office address, floor, how to find you"
                  onChange={(e) => set("locationValue", e.target.value)}
                />
              ) : (
                <Input
                  id={ids.locationValue}
                  type={f.locationType === "PHONE" ? "tel" : "url"}
                  maxLength={500}
                  value={f.locationValue}
                  aria-invalid={!!shown.locationValue}
                  placeholder={f.locationType === "PHONE" ? "+1 555 010 0000" : "https://zoom.us/j/…"}
                  onChange={(e) => set("locationValue", e.target.value)}
                />
              )}
              {shown.locationValue ? (
                <FieldError>{shown.locationValue}</FieldError>
              ) : f.locationType === "PHONE" ? (
                <FieldDescription>Leave empty if you call the lead on the number they give.</FieldDescription>
              ) : null}
            </Field>
          )}
        </FieldGroup>

        {/* ------------------------------------------------ Hosts */}
        <FieldSet data-invalid={!!shown.hostIds}>
          <FieldLegend variant="label">Hosts</FieldLegend>
          <FieldDescription>
            With several hosts, each booking goes to a host who is free then, shared out so nobody gets them all.
          </FieldDescription>
          {!members.data ? (
            <Skeleton className="h-20 w-full" />
          ) : (
            <ul className="flex flex-col divide-y divide-border/70 rounded-xl border border-border/70">
              {members.data.map((m) => {
                const id = `${ids.hosts}-${m.userId}`;
                return (
                  <li key={m.userId} className="flex items-center gap-3 px-3 py-2">
                    <Checkbox
                      id={id}
                      checked={f.hostIds.includes(m.userId)}
                      onCheckedChange={(c) => toggleHost(m.userId, c === true)}
                    />
                    <label htmlFor={id} className="flex min-w-0 flex-1 flex-col text-sm">
                      <span className="truncate font-medium">{m.name}</span>
                      <span className="truncate text-xs text-muted-foreground">{m.email}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          <FieldError>{shown.hostIds}</FieldError>
        </FieldSet>

        {/* ------------------------------------------------ Scheduling rules */}
        <FieldSet>
          <FieldLegend variant="label">Scheduling rules</FieldLegend>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <NumberField
              id={ids.bufferBefore}
              label="Buffer before"
              unit="min"
              value={f.bufferBefore}
              error={shown.bufferBefore}
              onChange={(v) => set("bufferBefore", v)}
              hint="Free time kept before each meeting."
            />
            <NumberField
              id={ids.bufferAfter}
              label="Buffer after"
              unit="min"
              value={f.bufferAfter}
              error={shown.bufferAfter}
              onChange={(v) => set("bufferAfter", v)}
              hint="Free time kept after each meeting."
            />
            <NumberField
              id={ids.notice}
              label="Minimum notice"
              unit="hours"
              step="0.5"
              value={f.minNoticeHours}
              error={shown.minNoticeHours}
              onChange={(v) => set("minNoticeHours", v)}
              hint="No bookings sooner than this."
            />
            <NumberField
              id={ids.ahead}
              label="Book up to"
              unit="days ahead"
              value={f.maxDaysAhead}
              error={shown.maxDaysAhead}
              onChange={(v) => set("maxDaysAhead", v)}
              hint="How far in the future people can book."
            />
            <Field>
              <FieldLabel htmlFor={ids.step}>Start times every</FieldLabel>
              <Select value={f.slotStep} onValueChange={(v) => set("slotStep", v)}>
                <SelectTrigger id={ids.step} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[...new Set([...SLOT_STEPS, Number(f.slotStep)])]
                    .sort((a, b) => a - b)
                    .map((m) => (
                      <SelectItem key={m} value={String(m)}>
                        {m} minutes
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <FieldDescription>e.g. 30 offers 9:00, 9:30, 10:00…</FieldDescription>
            </Field>
          </div>
        </FieldSet>

        {/* ------------------------------------------------ Questions */}
        <FieldSet data-invalid={!!shown.questions}>
          <FieldLegend variant="label">Questions</FieldLegend>
          <QuestionsEditor value={f.questions} onChange={(q) => set("questions", q)} />
          <FieldError>{shown.questions}</FieldError>
        </FieldSet>

        {/* ------------------------------------------------ CRM & look */}
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor={ids.stage}>New leads go to</FieldLabel>
            <div className="flex gap-2">
              {pipelines.data ? (
                <StageSelect
                  id={ids.stage}
                  pipelines={pipelines.data}
                  value={f.stageId}
                  placeholder="Default pipeline, first stage"
                  className="min-w-0 flex-1"
                  onChange={(stageId) => {
                    const pipelineId = pipelines.data.find((p) => p.stages.some((s) => s.id === stageId))?.id ?? null;
                    setF((s) => ({ ...s, stageId, pipelineId }));
                  }}
                />
              ) : (
                <Skeleton className="h-8 flex-1" />
              )}
              {f.stageId && (
                <Button type="button" variant="ghost" onClick={() => setF((s) => ({ ...s, stageId: null, pipelineId: null }))}>
                  Clear
                </Button>
              )}
            </div>
            <FieldDescription>Leads that book through this page land in this stage. Existing leads stay where they are.</FieldDescription>
          </Field>

          <FieldSet className="gap-2">
            <FieldLegend variant="label" className="mb-0">
              Color
            </FieldLegend>
            <div className="flex flex-wrap gap-1.5">
              {STAGE_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={COLOR_NAMES[c] ?? c}
                  aria-pressed={c === f.color}
                  onClick={() => set("color", c)}
                  className={cn(
                    "flex size-7 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                    c === f.color && "ring-2 ring-foreground/20 ring-offset-2 ring-offset-background",
                  )}
                  style={{ backgroundColor: c }}
                >
                  {c === f.color && <CheckIcon className="size-4 text-white" />}
                </button>
              ))}
            </div>
            <FieldDescription>Used for these meetings in the calendar.</FieldDescription>
          </FieldSet>

          <Field orientation="horizontal">
            <Switch id={ids.active} checked={f.active} onCheckedChange={(v) => set("active", v)} />
            <FieldLabel htmlFor={ids.active}>Accept bookings</FieldLabel>
          </Field>
        </FieldGroup>
      </div>

      <div className="flex flex-col-reverse gap-2 border-t bg-muted/50 p-4 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : eventType ? "Save changes" : "Create booking page"}
        </Button>
      </div>
    </form>
  );
}

function NumberField({
  id,
  label,
  unit,
  value,
  error,
  hint,
  step = "1",
  onChange,
}: {
  id: string;
  label: string;
  unit: string;
  value: string;
  error?: string;
  hint?: string;
  step?: string;
  onChange: (v: string) => void;
}) {
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          min={0}
          step={step}
          value={value}
          aria-invalid={!!error}
          className="w-24"
          onChange={(e) => onChange(e.target.value)}
        />
        <span className="text-sm text-muted-foreground">{unit}</span>
      </div>
      {error ? <FieldError>{error}</FieldError> : hint ? <FieldDescription>{hint}</FieldDescription> : null}
    </Field>
  );
}
