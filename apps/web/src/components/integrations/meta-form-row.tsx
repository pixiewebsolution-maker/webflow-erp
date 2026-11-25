"use client";

import {
  META_BASE_TARGETS,
  META_QUESTION_DEFAULTS,
  META_TARGET_LABELS,
  type CustomFieldResponse,
  type MetaFormResponse,
  type MetaQuestion,
  type PipelineResponse,
} from "@wtflo/shared";
import { ArrowRightIcon, HistoryIcon, SlidersHorizontalIcon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { StageSelect } from "@/components/crm/pickers";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useCustomFields, usePipelines } from "@/lib/crm-queries";
import { useMetaMutations } from "@/lib/meta-queries";
import { cn } from "@/lib/utils";
import { relativeTime, useNow } from "./meta-time";

const DEFAULT_DESTINATION = "Default pipeline, first stage";

/** "Sales · New", or the default when no stage is chosen (or it no longer exists). */
function destinationLabel(pipelines: PipelineResponse[] | undefined, stageId: string | null): string {
  if (!stageId) return DEFAULT_DESTINATION;
  if (!pipelines) return "…";
  for (const p of pipelines) {
    const s = p.stages.find((x) => x.id === stageId);
    if (s) return `${p.name} · ${s.name}`;
  }
  return DEFAULT_DESTINATION;
}

/** The saved target for a question, falling back to Meta's standard question types. */
function currentTarget(form: MetaFormResponse, q: MetaQuestion): string {
  return form.fieldMapping[q.key] ?? META_QUESTION_DEFAULTS[q.type] ?? "ignore";
}

export function MetaFormRow({ form, isAdmin }: { form: MetaFormResponse; isAdmin: boolean }) {
  const { updateForm } = useMetaMutations();
  const pipelines = usePipelines();
  const now = useNow();
  const activeId = useId();
  const [mappingOpen, setMappingOpen] = useState(false);
  const [backfillOpen, setBackfillOpen] = useState(false);

  const toggleActive = (active: boolean) =>
    updateForm.mutate(
      { id: form.id, active },
      {
        onSuccess: () => toast.success(active ? `Importing leads from “${form.name}”` : `Paused “${form.name}”`),
        onError: (e) => toast.error(e.message),
      },
    );

  const lastLead = form.lastLeadAt ? relativeTime(form.lastLeadAt, now) : null;

  return (
    <li className="flex flex-col gap-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="min-w-0 font-medium break-words">{form.name}</span>
            {form.formStatus && (
              <Badge variant={form.formStatus === "ACTIVE" ? "secondary" : "outline"}>{form.formStatus}</Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {form.leadCount === 1 ? "1 lead received" : `${form.leadCount.toLocaleString()} leads received`}
            {lastLead && <> · last lead {lastLead}</>}
          </p>
        </div>
        {isAdmin ? (
          <div className="flex items-center gap-2">
            <Label htmlFor={activeId} className="font-normal">
              Import leads
            </Label>
            <Switch
              id={activeId}
              checked={form.active}
              onCheckedChange={toggleActive}
              disabled={updateForm.isPending}
            />
          </div>
        ) : (
          <Badge variant={form.active ? "secondary" : "outline"}>{form.active ? "Importing leads" : "Paused"}</Badge>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
          <ArrowRightIcon className="size-3.5 shrink-0" aria-hidden />
          <span className="sr-only">New leads go to</span>
          <span className="min-w-0 break-words">{destinationLabel(pipelines.data, form.stageId)}</span>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setMappingOpen(true)}>
            <SlidersHorizontalIcon />
            {isAdmin ? "Edit mapping" : "View mapping"}
          </Button>
          {isAdmin && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setBackfillOpen(true)}
              disabled={!form.active}
              title={form.active ? undefined : "Turn on Import leads first"}
            >
              <HistoryIcon />
              Import past leads
            </Button>
          )}
        </div>
      </div>

      <Dialog open={mappingOpen} onOpenChange={setMappingOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
          {/* Mounted only while open, so the editor starts from the latest saved values every time. */}
          <MappingEditor form={form} isAdmin={isAdmin} onDone={() => setMappingOpen(false)} />
        </DialogContent>
      </Dialog>

      {isAdmin && (
        <AlertDialog open={backfillOpen} onOpenChange={setBackfillOpen}>
          <AlertDialogContent>
            <BackfillConfirm form={form} onDone={() => setBackfillOpen(false)} />
          </AlertDialogContent>
        </AlertDialog>
      )}
    </li>
  );
}

// ---------------------------------------------------------------- Mapping dialog

function MappingEditor({ form, isAdmin, onDone }: { form: MetaFormResponse; isAdmin: boolean; onDone: () => void }) {
  const { updateForm } = useMetaMutations();
  const pipelines = usePipelines();
  const fields = useCustomFields();
  const stageFieldId = useId();
  const [stageId, setStageId] = useState<string | null>(form.stageId);
  const [mapping, setMapping] = useState<Record<string, string>>(() =>
    Object.fromEntries(form.questions.map((q) => [q.key, currentTarget(form, q)])),
  );

  const save = () => {
    const pipelineId = stageId ? (pipelines.data?.find((p) => p.stages.some((s) => s.id === stageId))?.id ?? null) : null;
    updateForm.mutate(
      { id: form.id, fieldMapping: mapping, stageId: pipelineId ? stageId : null, pipelineId },
      {
        onSuccess: () => {
          toast.success("Mapping saved");
          onDone();
        },
        onError: (e) => toast.error(e.message),
      },
    );
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="leading-snug">{form.name}</DialogTitle>
        <DialogDescription>
          {isAdmin
            ? "Choose where new leads from this form land and which lead fields each answer fills."
            : "Where new leads from this form land and which lead fields each answer fills."}
        </DialogDescription>
      </DialogHeader>

      <Field>
        <FieldLabel htmlFor={stageFieldId}>Destination stage</FieldLabel>
        {pipelines.isPending ? (
          <Skeleton className="h-8" />
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <StageSelect
              id={stageFieldId}
              pipelines={pipelines.data ?? []}
              value={stageId}
              onChange={setStageId}
              disabled={!isAdmin}
              placeholder={DEFAULT_DESTINATION}
              className="min-w-0 flex-1 sm:max-w-72"
            />
            {isAdmin && stageId && (
              <Button variant="ghost" size="sm" onClick={() => setStageId(null)}>
                Use default
              </Button>
            )}
          </div>
        )}
        <FieldDescription>Leave empty to use the default pipeline&apos;s first stage.</FieldDescription>
      </Field>

      <section aria-labelledby={`${stageFieldId}-mapping`} className="flex flex-col gap-2">
        <h3 id={`${stageFieldId}-mapping`} className="text-sm font-medium">
          Field mapping
        </h3>
        {form.questions.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No questions found on this form yet. Refresh forms on the Page to load them.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-border/70 rounded-xl border border-border/70">
            {form.questions.map((q) => (
              <MappingRow
                key={q.key}
                question={q}
                value={mapping[q.key] ?? "ignore"}
                onChange={(v) => setMapping((prev) => ({ ...prev, [q.key]: v }))}
                customFields={fields.data ?? []}
                disabled={!isAdmin}
              />
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">Every answer is also saved on the lead&apos;s timeline, mapped or not.</p>
      </section>

      {isAdmin ? (
        <DialogFooter>
          <Button variant="outline" onClick={onDone}>
            Cancel
          </Button>
          <Button onClick={save} disabled={updateForm.isPending || pipelines.isPending}>
            {updateForm.isPending ? "Saving…" : "Save mapping"}
          </Button>
        </DialogFooter>
      ) : (
        <DialogFooter showCloseButton />
      )}
    </>
  );
}

function MappingRow({
  question,
  value,
  onChange,
  customFields,
  disabled,
}: {
  question: MetaQuestion;
  value: string;
  onChange: (v: string) => void;
  customFields: CustomFieldResponse[];
  disabled: boolean;
}) {
  const id = useId();
  const isKnown =
    (META_BASE_TARGETS as readonly string[]).includes(value) || customFields.some((f) => `custom:${f.key}` === value);

  return (
    <li className="grid gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_14rem] sm:items-center">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Label htmlFor={id} className="min-w-0 leading-snug font-normal break-words">
          {question.label}
        </Label>
        <Badge variant="outline" className="font-mono text-[0.65rem]">
          {question.type}
        </Badge>
      </div>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectLabel>Lead fields</SelectLabel>
            {META_BASE_TARGETS.filter((t) => t !== "ignore").map((t) => (
              <SelectItem key={t} value={t}>
                {META_TARGET_LABELS[t]}
              </SelectItem>
            ))}
          </SelectGroup>
          {customFields.length > 0 && (
            <SelectGroup>
              <SelectLabel>Custom fields</SelectLabel>
              {customFields.map((f) => (
                <SelectItem key={f.id} value={`custom:${f.key}`}>
                  {f.label}
                </SelectItem>
              ))}
            </SelectGroup>
          )}
          {!isKnown && (
            // A custom field that was deleted (or not loaded yet): keep the value selectable.
            <SelectItem value={value}>{value.replace(/^custom:/, "")}</SelectItem>
          )}
          <SelectGroup>
            <SelectItem value="ignore">{META_TARGET_LABELS.ignore}</SelectItem>
          </SelectGroup>
        </SelectContent>
      </Select>
    </li>
  );
}

// ---------------------------------------------------------------- Backfill

const BACKFILL_DAYS = [7, 30, 90] as const;

function BackfillConfirm({ form, onDone }: { form: MetaFormResponse; onDone: () => void }) {
  const { backfill } = useMetaMutations();
  const daysId = useId();
  const [days, setDays] = useState("30");

  const start = () =>
    backfill.mutate(
      { id: form.id, days: Number(days) },
      {
        onSuccess: ({ queued }) => {
          if (queued) toast.success(`Importing ${queued} lead${queued === 1 ? "" : "s"}. They'll be on your board in a few seconds.`);
          else toast.info(`No new leads on “${form.name}” in the last ${days} days. Every lead from this form is already in Wtflo.`);
          onDone();
        },
        onError: (e) => toast.error(e.message),
      },
    );

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Import past leads?</AlertDialogTitle>
        <AlertDialogDescription>
          Leads already submitted on “{form.name}” are imported with the current mapping. Leads already in Wtflo are skipped;
          leads you deleted are brought back.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <Field>
        <FieldLabel htmlFor={daysId}>Import leads from the last</FieldLabel>
        <Select value={days} onValueChange={setDays}>
          <SelectTrigger id={daysId} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {BACKFILL_DAYS.map((d) => (
              <SelectItem key={d} value={String(d)}>
                {d} days
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <AlertDialogFooter>
        <AlertDialogCancel disabled={backfill.isPending}>Cancel</AlertDialogCancel>
        <Button onClick={start} disabled={backfill.isPending} className={cn(backfill.isPending && "cursor-wait")}>
          {backfill.isPending ? "Checking Facebook…" : "Import leads"}
        </Button>
      </AlertDialogFooter>
    </>
  );
}
