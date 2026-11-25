"use client";

import {
  createCustomFieldSchema,
  CUSTOM_FIELD_TYPES,
  type CustomFieldResponse,
  type CustomFieldType,
} from "@wtflo/shared";
import { MoreHorizontalIcon, PlusIcon, TextCursorInputIcon, XIcon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useIsAdmin } from "@/components/workspace-context";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useCustomFieldMutations, useCustomFields } from "@/lib/crm-queries";

const FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
  TEXT: "Text",
  NUMBER: "Number",
  SELECT: "Dropdown",
  DATE: "Date",
  BOOLEAN: "Yes / No",
  URL: "Link",
};

export default function CustomFieldsPage() {
  const fields = useCustomFields();
  const isAdmin = useIsAdmin();
  // The dialog keeps showing the last field while it animates closed; `formKey` resets the form on open.
  const [dialog, setDialog] = useState<{ open: boolean; field: CustomFieldResponse | null; formKey: number }>({
    open: false,
    field: null,
    formKey: 0,
  });
  const [deleting, setDeleting] = useState<{ open: boolean; field: CustomFieldResponse | null }>({
    open: false,
    field: null,
  });

  const openDialog = (field: CustomFieldResponse | null) =>
    setDialog((d) => ({ open: true, field, formKey: d.formKey + 1 }));
  const closeDialog = () => setDialog((d) => ({ ...d, open: false }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Custom fields</CardTitle>
        <CardDescription>
          {isAdmin
            ? "Extra details you track on every lead, like budget or service. Use them in imports and scoring rules."
            : "Extra details tracked on every lead. Only owners and admins can change them."}
        </CardDescription>
        {isAdmin && (
          <CardAction>
            <Button size="sm" onClick={() => openDialog(null)}>
              <PlusIcon />
              Add field
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {fields.isError ? (
          <p className="text-sm text-muted-foreground">{fields.error.message}</p>
        ) : !fields.data ? (
          <Skeleton className="h-32 w-full" />
        ) : fields.data.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed bg-canvas/50 p-8 text-center">
            <TextCursorInputIcon className="size-6 text-muted-foreground" />
            <p className="font-medium">No custom fields yet</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              Add fields like &ldquo;Budget&rdquo;, &ldquo;Service&rdquo; or &ldquo;Website&rdquo; to capture what
              matters to your agency.
            </p>
            {isAdmin && (
              <Button size="sm" variant="outline" className="mt-2" onClick={() => openDialog(null)}>
                <PlusIcon />
                Add your first field
              </Button>
            )}
          </div>
        ) : (
          <ul className="flex flex-col divide-y divide-border/70 rounded-xl border border-border/70">
            {fields.data.map((f) => (
              <li key={f.id} className="flex items-start gap-3 px-3 py-2.5">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-medium">{f.label}</span>
                    <Badge variant="secondary">{FIELD_TYPE_LABELS[f.type]}</Badge>
                  </div>
                  <code className="truncate text-xs text-muted-foreground">{f.key}</code>
                  {f.type === "SELECT" && f.options.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {f.options.slice(0, 6).map((o) => (
                        <Badge key={o} variant="outline" className="max-w-40 truncate font-normal">
                          {o}
                        </Badge>
                      ))}
                      {f.options.length > 6 && (
                        <span className="text-xs text-muted-foreground">+{f.options.length - 6} more</span>
                      )}
                    </div>
                  )}
                </div>
                {isAdmin && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="icon-sm" variant="ghost" aria-label={`Actions for ${f.label}`}>
                        <MoreHorizontalIcon />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => openDialog(f)}>Edit</DropdownMenuItem>
                      <DropdownMenuItem variant="destructive" onSelect={() => setDeleting({ open: true, field: f })}>
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <Dialog open={dialog.open} onOpenChange={(open) => (open ? undefined : closeDialog())}>
        <DialogContent>
          <FieldForm key={dialog.formKey} field={dialog.field} onDone={closeDialog} />
        </DialogContent>
      </Dialog>

      <DeleteFieldDialog
        field={deleting.field}
        open={deleting.open}
        onOpenChange={(open) => setDeleting((d) => ({ ...d, open }))}
      />
    </Card>
  );
}

function FieldForm({ field, onDone }: { field: CustomFieldResponse | null; onDone: () => void }) {
  const { create, update } = useCustomFieldMutations();
  const labelId = useId();
  const typeId = useId();
  const optionId = useId();
  const [label, setLabel] = useState(field?.label ?? "");
  const [type, setType] = useState<CustomFieldType>(field?.type ?? "TEXT");
  const [options, setOptions] = useState<string[]>(field?.options ?? []);
  const [newOption, setNewOption] = useState("");
  const [error, setError] = useState<{ label?: string; options?: string }>({});
  const pending = create.isPending || update.isPending;

  function addOption() {
    const o = newOption.trim();
    if (!o) return;
    if (options.some((x) => x.toLowerCase() === o.toLowerCase())) {
      setError((e) => ({ ...e, options: `"${o}" is already in the list` }));
      return;
    }
    setOptions([...options, o]);
    setNewOption("");
    setError((e) => ({ ...e, options: undefined }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // A typed-but-not-added option still counts.
    const pendingOption = newOption.trim();
    const allOptions = pendingOption && !options.includes(pendingOption) ? [...options, pendingOption] : options;
    const input = { label: label.trim(), type, options: type === "SELECT" ? allOptions : [] };
    const parsed = createCustomFieldSchema.safeParse(input);
    if (!parsed.success) {
      const issues = parsed.error.issues;
      setError({
        label: issues.find((i) => i.path[0] === "label")?.message,
        options: issues.find((i) => i.path[0] === "options")?.message,
      });
      return;
    }
    try {
      if (field) {
        await update.mutateAsync({
          id: field.id,
          label: input.label,
          ...(field.type === "SELECT" ? { options: input.options } : {}),
        });
        toast.success(`${input.label} saved`);
      } else {
        await create.mutateAsync(input);
        toast.success(`${input.label} added`);
      }
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save field");
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <DialogHeader>
        <DialogTitle>{field ? `Edit ${field.label}` : "Add custom field"}</DialogTitle>
        <DialogDescription>
          {field ? "The type can't be changed after the field is created." : "Shown on every lead in this workspace."}
        </DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field data-invalid={!!error.label}>
          <FieldLabel htmlFor={labelId}>Label</FieldLabel>
          <Input
            id={labelId}
            autoFocus
            value={label}
            maxLength={60}
            placeholder="e.g. Monthly budget"
            aria-invalid={!!error.label}
            onChange={(e) => {
              setLabel(e.target.value);
              setError((x) => ({ ...x, label: undefined }));
            }}
          />
          {field ? (
            <FieldDescription>
              Key: <code>{field.key}</code> (used in CSV imports and scoring rules)
            </FieldDescription>
          ) : (
            <FieldDescription>A key for imports and scoring rules is created from the label.</FieldDescription>
          )}
          <FieldError>{error.label}</FieldError>
        </Field>
        <Field>
          <FieldLabel htmlFor={typeId}>Type</FieldLabel>
          <Select value={type} onValueChange={(v) => setType(v as CustomFieldType)} disabled={!!field}>
            <SelectTrigger id={typeId} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CUSTOM_FIELD_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {FIELD_TYPE_LABELS[t]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {type === "SELECT" && (
          <Field data-invalid={!!error.options}>
            <FieldLabel htmlFor={optionId}>Options</FieldLabel>
            {options.length > 0 && (
              <ul className="flex flex-col gap-1">
                {options.map((o, i) => (
                  <li key={o} className="flex items-center gap-2 rounded-md border px-2 py-1 text-sm">
                    <span className="min-w-0 flex-1 truncate">{o}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Remove option ${o}`}
                      onClick={() => setOptions(options.filter((_, j) => j !== i))}
                    >
                      <XIcon />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex gap-2">
              <Input
                id={optionId}
                value={newOption}
                maxLength={60}
                placeholder="Add an option and press Enter"
                onChange={(e) => setNewOption(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addOption();
                  }
                }}
                className="min-w-0 flex-1"
              />
              <Button type="button" variant="outline" onClick={addOption} disabled={!newOption.trim()}>
                Add
              </Button>
            </div>
            <FieldError>{error.options}</FieldError>
          </Field>
        )}
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : field ? "Save changes" : "Add field"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function DeleteFieldDialog({
  field,
  open,
  onOpenChange,
}: {
  field: CustomFieldResponse | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { remove } = useCustomFieldMutations();

  async function confirm() {
    if (!field) return;
    try {
      await remove.mutateAsync(field.id);
      toast.success(`${field.label} was deleted`);
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't delete field");
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {field?.label}?</AlertDialogTitle>
          <AlertDialogDescription>
            Its value is removed from every lead, and scoring rules that use it stop matching. This can&apos;t be
            undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={remove.isPending}
            onClick={(e) => {
              e.preventDefault();
              void confirm();
            }}
          >
            {remove.isPending ? "Deleting…" : "Delete field"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
