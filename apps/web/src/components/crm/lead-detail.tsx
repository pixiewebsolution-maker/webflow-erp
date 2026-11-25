"use client";

import type { CustomFieldResponse, LeadDetail, PipelineResponse } from "@wtflo/shared";
import { MailIcon, MoreHorizontalIcon, PhoneIcon, TrashIcon } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { ScoreBadge, SourceLabel, useMoney } from "@/components/crm/bits";
import {
  CustomFieldInput,
  toApiValue,
  toFormValue,
  type CustomFieldFormValue,
} from "@/components/crm/custom-field-input";
import { LeadMeetings } from "@/components/crm/lead-meetings";
import { LeadTasks } from "@/components/crm/lead-tasks";
import { LeadTimeline } from "@/components/crm/lead-timeline";
import { MemberSelect, StageSelect, TagList, TagPicker } from "@/components/crm/pickers";
import { useIsAdmin } from "@/components/workspace-context";
import { useIsLimited } from "@/lib/billing-queries";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  useCustomFields,
  useDeleteLead,
  useLead,
  useMoveLead,
  usePipelines,
  useSetLeadTags,
  useUpdateLead,
} from "@/lib/crm-queries";

/** Full view of one lead. Used in the side panel and on /app/leads/[id]. */
export function LeadDetailView({ leadId, onDeleted }: { leadId: string; onDeleted?: () => void }) {
  const lead = useLead(leadId);
  const pipelines = usePipelines();
  const fields = useCustomFields();
  const limited = useIsLimited();

  if (lead.isError) {
    return <p className="p-6 text-sm text-muted-foreground">{lead.error.message}</p>;
  }
  // Trial over and unpaid: only the contact details, nothing to edit.
  if (limited && lead.data) return <LimitedLeadView lead={lead.data} />;
  if (!lead.data || !pipelines.data || !fields.data) {
    return (
      <div className="flex flex-col gap-4 p-1">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-24" />
        <Skeleton className="h-64" />
      </div>
    );
  }
  return (
    <LeadDetailBody
      key={lead.data.id}
      lead={lead.data}
      pipelines={pipelines.data}
      fields={fields.data}
      onDeleted={onDeleted}
    />
  );
}

function LimitedLeadView({ lead }: { lead: LeadDetail }) {
  const rows = [
    { label: "Full name", value: lead.name },
    { label: "Phone", value: lead.phone },
    { label: "Email", value: lead.email },
  ];
  return (
    <div className="flex flex-col gap-5 p-1">
      <h2 className="text-xl font-semibold">{lead.name}</h2>
      <dl className="flex flex-col divide-y divide-border/70 rounded-xl border border-border/70">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
            <dt className="text-muted-foreground">{r.label}</dt>
            <dd className="truncate font-medium">{r.value || "—"}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col items-start gap-3 rounded-xl border border-primary/20 bg-primary-soft/60 p-4">
        <p className="text-sm">
          Your free trial has ended. Subscribe to see this lead&apos;s full details, form answers, timeline and notes,
          and to move, edit or book a meeting with them.
        </p>
        <Button asChild>
          <Link href="/app/settings/billing">Choose a plan</Link>
        </Button>
      </div>
    </div>
  );
}

function LeadDetailBody({
  lead,
  pipelines,
  fields,
  onDeleted,
}: {
  lead: LeadDetail;
  pipelines: PipelineResponse[];
  fields: CustomFieldResponse[];
  onDeleted?: () => void;
}) {
  const isAdmin = useIsAdmin();
  const money = useMoney();
  const move = useMoveLead();
  const update = useUpdateLead(lead.id);
  const setTags = useSetLeadTags(lead.id);
  const remove = useDeleteLead();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const ids = { stage: useId(), owner: useId() };

  const stage = pipelines.flatMap((p) => p.stages).find((s) => s.id === lead.stageId);
  const pipeline = pipelines.find((p) => p.id === lead.pipelineId);

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-xl font-semibold tracking-tight">{lead.name}</h2>
            <SourceLabel source={lead.source} />
            {/* The score only shows once rules have given it points. */}
            {lead.score !== 0 && <ScoreBadge score={lead.score} />}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            {lead.company && <span>{lead.company}</span>}
            {lead.value !== null && <span className="font-medium text-foreground">{money(lead.value)}</span>}
          </div>
          {(lead.phone || lead.email) && (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
              {lead.phone && (
                <a
                  href={`tel:${lead.phone.replace(/[^\d+]/g, "")}`}
                  className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-border/70 px-2.5 py-1 hover:border-primary/40 hover:bg-primary-soft/50"
                >
                  <PhoneIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate tabular-nums">{lead.phone}</span>
                </a>
              )}
              {lead.email && (
                <a
                  href={`mailto:${lead.email}`}
                  className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border border-border/70 px-2.5 py-1 hover:border-primary/40 hover:bg-primary-soft/50"
                >
                  <MailIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{lead.email}</span>
                </a>
              )}
            </div>
          )}
        </div>
        {isAdmin && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon" variant="ghost" aria-label="Lead actions">
                <MoreHorizontalIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete(true)}>
                <TrashIcon />
                Delete lead
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {/* Stage, owner, tags */}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={ids.stage}>Stage{pipelines.length > 1 && pipeline ? ` · ${pipeline.name}` : ""}</FieldLabel>
          <StageSelect
            id={ids.stage}
            pipelines={pipelines}
            value={lead.stageId}
            onChange={(stageId) =>
              move.mutate(
                { id: lead.id, stageId },
                { onError: (e) => toast.error(e.message) },
              )
            }
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={ids.owner}>Owner</FieldLabel>
          <MemberSelect
            id={ids.owner}
            value={lead.owner?.id ?? null}
            onChange={(ownerId) =>
              update.mutate({ ownerId }, { onError: (e) => toast.error(e.message) })
            }
          />
        </Field>
        {stage?.kind === "LOST" && (
          <Field className="sm:col-span-2">
            <FieldLabel>Lost reason</FieldLabel>
            <Input
              defaultValue={lead.lostReason ?? ""}
              placeholder="Why was this lead lost?"
              onBlur={(e) => {
                const v = e.target.value.trim() || null;
                if (v !== lead.lostReason) update.mutate({ lostReason: v }, { onError: (err) => toast.error(err.message) });
              }}
            />
          </Field>
        )}
        <div className="flex flex-col gap-2 sm:col-span-2">
          <span className="text-sm font-medium">Tags</span>
          <div className="flex flex-wrap items-center gap-2">
            <TagList tags={lead.tags} />
            <TagPicker
              value={lead.tags.map((t) => t.id)}
              onChange={(tagIds) => setTags.mutate(tagIds, { onError: (e) => toast.error(e.message) })}
            />
          </div>
        </div>
      </div>

      <Tabs defaultValue="activity">
        <TabsList>
          <TabsTrigger value="activity">Activity</TabsTrigger>
          <TabsTrigger value="meetings">Meetings</TabsTrigger>
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="tasks">Tasks{lead.openTaskCount > 0 ? ` (${lead.openTaskCount})` : ""}</TabsTrigger>
        </TabsList>
        <TabsContent value="activity" className="pt-4">
          <LeadTimeline leadId={lead.id} />
        </TabsContent>
        <TabsContent value="meetings" className="pt-4">
          <LeadMeetings lead={lead} />
        </TabsContent>
        <TabsContent value="details" className="pt-4">
          <LeadFieldsForm lead={lead} fields={fields} />
        </TabsContent>
        <TabsContent value="tasks" className="pt-4">
          <LeadTasks leadId={lead.id} />
        </TabsContent>
      </Tabs>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {lead.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              The lead and its timeline will be removed from the board and lists.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() =>
                remove.mutate(lead.id, {
                  onSuccess: () => {
                    toast.success("Lead deleted");
                    onDeleted?.();
                  },
                  onError: (e) => toast.error(e.message),
                })
              }
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

type FieldsValues = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  company: string;
  value: string;
  custom: Record<string, CustomFieldFormValue>;
};

function valuesFrom(lead: LeadDetail, fields: CustomFieldResponse[]): FieldsValues {
  return {
    firstName: lead.firstName ?? "",
    lastName: lead.lastName ?? "",
    email: lead.email ?? "",
    phone: lead.phone ?? "",
    company: lead.company ?? "",
    value: lead.value === null ? "" : String(lead.value),
    custom: Object.fromEntries(fields.map((f) => [f.key, toFormValue(f, lead.customFields[f.key])])),
  };
}

function LeadFieldsForm({ lead, fields }: { lead: LeadDetail; fields: CustomFieldResponse[] }) {
  const update = useUpdateLead(lead.id);
  const baseId = useId();
  const form = useForm<FieldsValues>({ defaultValues: valuesFrom(lead, fields) });
  const { isDirty } = form.formState;

  const onSubmit = form.handleSubmit(async (v) => {
    const value = v.value.trim() === "" ? null : Number(v.value);
    if (value !== null && (!Number.isFinite(value) || value < 0)) {
      form.setError("value", { message: "Enter a positive number" });
      return;
    }
    try {
      const saved = await update.mutateAsync({
        firstName: v.firstName,
        lastName: v.lastName,
        email: v.email,
        phone: v.phone,
        company: v.company,
        value,
        customFields: Object.fromEntries(fields.map((f) => [f.key, toApiValue(f, v.custom[f.key])])),
      });
      form.reset(valuesFrom(saved, fields));
      toast.success("Lead saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save");
    }
  });

  const text = (name: Exclude<keyof FieldsValues, "custom">, label: string, type = "text") => (
    <Field>
      <FieldLabel htmlFor={`${baseId}-${name}`}>{label}</FieldLabel>
      <Input id={`${baseId}-${name}`} type={type} {...form.register(name)} />
      {form.formState.errors[name] && (
        <p className="text-sm text-destructive">{form.formState.errors[name]?.message}</p>
      )}
    </Field>
  );

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        {text("firstName", "First name")}
        {text("lastName", "Last name")}
        {text("email", "Email", "email")}
        {text("phone", "Phone", "tel")}
        {text("company", "Company")}
        {text("value", "Deal value", "number")}
        {fields.map((f) => (
          <Field key={f.id}>
            <FieldLabel htmlFor={`${baseId}-c-${f.key}`}>{f.label}</FieldLabel>
            <Controller
              control={form.control}
              name={`custom.${f.key}`}
              render={({ field }) => (
                <CustomFieldInput field={f} id={`${baseId}-c-${f.key}`} value={field.value} onChange={field.onChange} />
              )}
            />
          </Field>
        ))}
      </FieldGroup>
      {(lead.metaCampaignId || lead.utm) && (
        <div className="rounded-md border p-3 text-xs text-muted-foreground">
          {lead.metaCampaignId && <div>Meta campaign: {lead.metaCampaignId}</div>}
          {lead.metaAdId && <div>Meta ad: {lead.metaAdId}</div>}
          {lead.utm && Object.entries(lead.utm).map(([k, v]) => <div key={k}>{k}: {v}</div>)}
        </div>
      )}
      <div className="flex justify-end gap-2">
        {isDirty && (
          <Button type="button" variant="outline" onClick={() => form.reset(valuesFrom(lead, fields))}>
            Discard
          </Button>
        )}
        <Button type="submit" disabled={!isDirty || update.isPending}>
          {update.isPending ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
