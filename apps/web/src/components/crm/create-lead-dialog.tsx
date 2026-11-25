"use client";

import type { DuplicateLeadError, PipelineResponse } from "@wtflo/shared";
import { useId, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { CustomFieldInput, toApiValue, type CustomFieldFormValue } from "@/components/crm/custom-field-input";
import { StageSelect, TagList, TagPicker } from "@/components/crm/pickers";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiError } from "@/lib/api";
import { useCreateLead, useCustomFields, useTags } from "@/lib/crm-queries";
import { useMembers } from "@/lib/queries";

const AUTO = "__auto__";
const NONE = "__none__";

type Values = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  company: string;
  value: string;
  stageId: string;
  owner: string;
  tagIds: string[];
  custom: Record<string, CustomFieldFormValue>;
};

export function CreateLeadDialog({
  open,
  onOpenChange,
  pipelines,
  pipelineId,
  stageId,
  onCreated,
  onOpenLead,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pipelines: PipelineResponse[];
  /** Pipeline whose stages are offered first (e.g. the board's current pipeline). */
  pipelineId?: string;
  stageId?: string;
  onCreated?: (leadId: string) => void;
  onOpenLead?: (leadId: string) => void;
}) {
  const create = useCreateLead();
  const fields = useCustomFields();
  const members = useMembers();
  const tags = useTags();
  const baseId = useId();
  const [duplicate, setDuplicate] = useState<DuplicateLeadError["duplicateOf"] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pipeline = pipelines.find((p) => p.id === pipelineId) ?? pipelines.find((p) => p.isDefault) ?? pipelines[0];
  const defaultStage = stageId ?? pipeline?.stages.find((s) => s.kind === "OPEN")?.id ?? pipeline?.stages[0]?.id ?? "";
  const defaults: Values = {
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    company: "",
    value: "",
    stageId: defaultStage,
    owner: AUTO,
    tagIds: [],
    custom: {},
  };
  // Callers should remount the dialog (key) when pipelineId/stageId change.
  const form = useForm<Values>({ defaultValues: defaults });

  const close = (next: boolean) => {
    if (!next) {
      form.reset(defaults);
      setDuplicate(null);
      setError(null);
    }
    onOpenChange(next);
  };

  const selectedStage = useWatch({ control: form.control, name: "stageId" });
  const targetPipeline = pipelines.find((p) => p.stages.some((s) => s.id === selectedStage)) ?? pipeline;
  const autoLabel =
    targetPipeline?.assignmentMode === "ROUND_ROBIN" ? "Automatic (round-robin)" : "Automatic (unassigned)";

  const onSubmit = form.handleSubmit(async (v) => {
    setDuplicate(null);
    setError(null);
    if (!v.firstName.trim() && !v.lastName.trim() && !v.email.trim() && !v.phone.trim()) {
      setError("Enter at least a name, email or phone.");
      return;
    }
    const value = v.value.trim() ? Number(v.value) : null;
    const customFields = Object.fromEntries(
      (fields.data ?? []).map((f) => [f.key, toApiValue(f, v.custom[f.key])]).filter(([, val]) => val !== null && val !== false),
    );
    try {
      const lead = await create.mutateAsync({
        firstName: v.firstName,
        lastName: v.lastName,
        email: v.email,
        phone: v.phone,
        company: v.company,
        value,
        stageId: v.stageId || undefined,
        ownerId: v.owner === AUTO ? undefined : v.owner === NONE ? null : v.owner,
        tagIds: v.tagIds,
        customFields,
      });
      toast.success(`${lead.name} added`);
      close(false);
      onCreated?.(lead.id);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setDuplicate((e.body as DuplicateLeadError).duplicateOf);
      } else {
        setError(e instanceof Error ? e.message : "Couldn't add lead");
      }
    }
  });

  const text = (name: "firstName" | "lastName" | "email" | "phone" | "company" | "value", label: string, type = "text") => (
    <Field>
      <FieldLabel htmlFor={`${baseId}-${name}`}>{label}</FieldLabel>
      <Input id={`${baseId}-${name}`} type={type} {...form.register(name)} />
    </Field>
  );

  const selectedTagIds = useWatch({ control: form.control, name: "tagIds" });

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>Add lead</DialogTitle>
            <DialogDescription>Phone numbers without a country code use your workspace country.</DialogDescription>
          </DialogHeader>

          {duplicate && (
            <Alert>
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>{duplicate.name}</strong> already has this email or phone.
                </span>
                {onOpenLead && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      close(false);
                      onOpenLead(duplicate.id);
                    }}
                  >
                    Open existing lead
                  </Button>
                )}
              </AlertDescription>
            </Alert>
          )}
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            {text("firstName", "First name")}
            {text("lastName", "Last name")}
            {text("email", "Email", "email")}
            {text("phone", "Phone", "tel")}
            {text("company", "Company")}
            {text("value", "Deal value", "number")}
            <Field>
              <FieldLabel htmlFor={`${baseId}-stage`}>Stage</FieldLabel>
              <Controller
                control={form.control}
                name="stageId"
                render={({ field }) => (
                  <StageSelect id={`${baseId}-stage`} pipelines={pipelines} value={field.value} onChange={field.onChange} />
                )}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${baseId}-owner`}>Owner</FieldLabel>
              <Controller
                control={form.control}
                name="owner"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id={`${baseId}-owner`} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={AUTO}>{autoLabel}</SelectItem>
                      <SelectItem value={NONE}>Unassigned</SelectItem>
                      {members.data?.map((m) => (
                        <SelectItem key={m.userId} value={m.userId}>
                          {m.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            {fields.data?.map((f) => (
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
            <div className="flex flex-col gap-2 sm:col-span-2">
              <span className="text-sm font-medium">Tags</span>
              <div className="flex flex-wrap items-center gap-2">
                <TagList tags={(tags.data ?? []).filter((t) => selectedTagIds.includes(t.id))} />
                <TagPicker value={selectedTagIds} onChange={(ids) => form.setValue("tagIds", ids, { shouldDirty: true })} />
              </div>
            </div>
          </FieldGroup>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => close(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? "Adding…" : "Add lead"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
