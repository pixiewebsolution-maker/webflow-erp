"use client";

import {
  LEAD_SOURCE_LABELS,
  LEAD_SOURCES,
  scoringRuleSchema,
  VALUELESS_OPERATORS,
  SCORING_OPERATOR_LABELS,
  type CustomFieldResponse,
  type LeadSource,
  type ScoringOperator,
  type ScoringRuleResponse,
} from "@wtflo/shared";
import { GaugeIcon, MoreHorizontalIcon, PlusIcon } from "lucide-react";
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
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useCustomFields, useScoringRuleMutations, useScoringRules, useTags } from "@/lib/crm-queries";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------- Field metadata

/** How a field's value is entered and compared. */
type ValueKind = "source" | "tag" | "text" | "number" | "date" | "select" | "boolean";

type FieldDef = { value: string; label: string; kind: ValueKind; options?: string[]; missing?: boolean };

const BASE_FIELDS: FieldDef[] = [
  { value: "source", label: "Source", kind: "source" },
  { value: "email", label: "Email", kind: "text" },
  { value: "phone", label: "Phone", kind: "text" },
  { value: "company", label: "Company", kind: "text" },
  { value: "value", label: "Deal value", kind: "number" },
  { value: "tag", label: "Tag", kind: "tag" },
];

// Operators that make sense for each kind (the API compares numbers only for GT/LT).
const OPERATORS_BY_KIND: Record<ValueKind, ScoringOperator[]> = {
  source: ["EQUALS", "NOT_EQUALS"],
  tag: ["EQUALS", "NOT_EQUALS", "IS_SET", "IS_NOT_SET"],
  text: ["EQUALS", "NOT_EQUALS", "CONTAINS", "IS_SET", "IS_NOT_SET"],
  number: ["EQUALS", "NOT_EQUALS", "GT", "LT", "IS_SET", "IS_NOT_SET"],
  date: ["EQUALS", "NOT_EQUALS", "IS_SET", "IS_NOT_SET"],
  select: ["EQUALS", "NOT_EQUALS", "IS_SET", "IS_NOT_SET"],
  boolean: ["EQUALS", "IS_SET", "IS_NOT_SET"],
};

// Tags read better as "Lead has tag VIP" than "Tag is VIP".
const TAG_OPERATOR_LABELS: Partial<Record<ScoringOperator, string>> = {
  EQUALS: "has tag",
  NOT_EQUALS: "doesn't have tag",
  IS_SET: "has any tag",
  IS_NOT_SET: "has no tags",
};

function customKind(f: CustomFieldResponse): ValueKind {
  switch (f.type) {
    case "NUMBER":
      return "number";
    case "DATE":
      return "date";
    case "SELECT":
      return "select";
    case "BOOLEAN":
      return "boolean";
    default:
      return "text";
  }
}

function buildFields(custom: CustomFieldResponse[] | undefined): FieldDef[] {
  return [
    ...BASE_FIELDS,
    ...(custom ?? []).map((f) => ({ value: `custom:${f.key}`, label: f.label, kind: customKind(f), options: f.options })),
  ];
}

function findField(fields: FieldDef[], value: string): FieldDef {
  return (
    fields.find((f) => f.value === value) ?? {
      value,
      label: value.startsWith("custom:") ? `Deleted field (${value.slice(7)})` : value,
      kind: "text",
      missing: true,
    }
  );
}

function operatorLabel(kind: ValueKind, op: ScoringOperator) {
  return (kind === "tag" && TAG_OPERATOR_LABELS[op]) || SCORING_OPERATOR_LABELS[op];
}

function valueLabel(kind: ValueKind, value: string | null) {
  if (value === null || value === "") return "";
  if (kind === "source") return LEAD_SOURCE_LABELS[value as LeadSource] ?? value;
  if (kind === "boolean") return value === "true" ? "Yes" : "No";
  if (kind === "number") return Number.isFinite(Number(value)) ? Number(value).toLocaleString() : value;
  return `“${value}”`;
}

/** "Phone is filled in", "Lead has tag “VIP”", "Budget is greater than 50,000". */
function describeCondition(field: FieldDef, operator: ScoringOperator, value: string | null) {
  const subject = field.kind === "tag" ? "Lead" : field.label;
  const parts = [subject, operatorLabel(field.kind, operator)];
  if (!VALUELESS_OPERATORS.includes(operator)) parts.push(valueLabel(field.kind, value));
  return parts.filter(Boolean).join(" ");
}

function formatPoints(points: number) {
  return points > 0 ? `+${points}` : String(points);
}

// ---------------------------------------------------------------- Page

export default function ScoringPage() {
  const rules = useScoringRules();
  const customFields = useCustomFields();
  const isAdmin = useIsAdmin();
  const { update } = useScoringRuleMutations();
  const [dialog, setDialog] = useState<{ open: boolean; rule: ScoringRuleResponse | null; formKey: number }>({
    open: false,
    rule: null,
    formKey: 0,
  });
  const [deleting, setDeleting] = useState<{ open: boolean; rule: ScoringRuleResponse | null }>({
    open: false,
    rule: null,
  });

  const fields = buildFields(customFields.data);
  const openDialog = (rule: ScoringRuleResponse | null) =>
    setDialog((d) => ({ open: true, rule, formKey: d.formKey + 1 }));
  const closeDialog = () => setDialog((d) => ({ ...d, open: false }));
  const list = rules.data ? [...rules.data].sort((a, b) => a.position - b.position) : undefined;

  function toggleActive(rule: ScoringRuleResponse, active: boolean) {
    update.mutate(
      { id: rule.id, active },
      {
        onSuccess: () => toast.success(active ? "Rule turned on" : "Rule turned off"),
        onError: (e) => toast.error(e.message),
      },
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Lead scoring</CardTitle>
        <CardDescription>
          A lead&apos;s score is the total points of the rules it matches, so your team can spot the best leads
          first. Scores update automatically for all leads whenever rules change.
          {!isAdmin && " Only owners and admins can change rules."}
        </CardDescription>
        {isAdmin && (
          <CardAction>
            <Button size="sm" onClick={() => openDialog(null)}>
              <PlusIcon />
              Add rule
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {rules.isError ? (
          <p className="text-sm text-muted-foreground">{rules.error.message}</p>
        ) : !list ? (
          <Skeleton className="h-32 w-full" />
        ) : list.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed bg-canvas/50 p-8 text-center">
            <GaugeIcon className="size-6 text-muted-foreground" />
            <p className="font-medium">No scoring rules yet</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              For example: &ldquo;Phone is filled in → +10&rdquo;, &ldquo;Source is Meta ads → +5&rdquo; or
              &ldquo;Email is empty → −10&rdquo;.
            </p>
            {isAdmin && (
              <Button size="sm" variant="outline" className="mt-2" onClick={() => openDialog(null)}>
                <PlusIcon />
                Add your first rule
              </Button>
            )}
          </div>
        ) : (
          <ul className="flex flex-col divide-y divide-border/70 rounded-xl border border-border/70">
            {list.map((r) => {
              const field = findField(fields, r.field);
              const sentence = describeCondition(field, r.operator, r.value);
              return (
                <li key={r.id} className={cn("flex items-center gap-3 px-3 py-2.5", !r.active && "opacity-60")}>
                  <Switch
                    checked={r.active}
                    disabled={!isAdmin}
                    onCheckedChange={(c) => toggleActive(r, c)}
                    aria-label={`${r.active ? "Turn off" : "Turn on"} rule ${r.name}`}
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-sm font-medium">{r.name}</span>
                    {/* Only repeat the condition when the name says something different. */}
                    {r.name !== sentence && <span className="truncate text-xs text-muted-foreground">{sentence}</span>}
                    {field.missing && (
                      <span className="text-xs text-amber-700 dark:text-amber-400">
                        This field was deleted, so the rule never matches.
                      </span>
                    )}
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums",
                      r.points > 0 && "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
                      r.points < 0 && "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
                      r.points === 0 && "bg-muted text-muted-foreground",
                    )}
                  >
                    {formatPoints(r.points)}
                  </span>
                  {isAdmin && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="icon-sm" variant="ghost" aria-label={`Actions for ${r.name}`}>
                          <MoreHorizontalIcon />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => openDialog(r)}>Edit</DropdownMenuItem>
                        <DropdownMenuItem variant="destructive" onSelect={() => setDeleting({ open: true, rule: r })}>
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>

      <Dialog open={dialog.open} onOpenChange={(open) => (open ? undefined : closeDialog())}>
        <DialogContent className="sm:max-w-md">
          <RuleForm key={dialog.formKey} rule={dialog.rule} fields={fields} onDone={closeDialog} />
        </DialogContent>
      </Dialog>

      <DeleteRuleDialog
        rule={deleting.rule}
        open={deleting.open}
        onOpenChange={(open) => setDeleting((d) => ({ ...d, open }))}
      />
    </Card>
  );
}

// ---------------------------------------------------------------- Rule form

function RuleForm({
  rule,
  fields,
  onDone,
}: {
  rule: ScoringRuleResponse | null;
  fields: FieldDef[];
  onDone: () => void;
}) {
  const { create, update } = useScoringRuleMutations();
  const ids = { name: useId(), field: useId(), operator: useId(), value: useId(), points: useId(), active: useId() };
  const [name, setName] = useState(rule?.name ?? "");
  const [fieldValue, setFieldValue] = useState(rule?.field ?? "phone");
  const [operator, setOperator] = useState<ScoringOperator>(rule?.operator ?? "IS_SET");
  const [value, setValue] = useState(rule?.value ?? "");
  const [points, setPoints] = useState(String(rule?.points ?? 10));
  const [active, setActive] = useState(rule?.active ?? true);
  const [errors, setErrors] = useState<{ value?: string; points?: string; name?: string }>({});
  const pending = create.isPending || update.isPending;

  const field = findField(fields, fieldValue);
  const operators = OPERATORS_BY_KIND[field.kind];
  const needsValue = !VALUELESS_OPERATORS.includes(operator);
  const preview = describeCondition(field, operator, needsValue ? value || "…" : null);
  const customFields = fields.filter((f) => f.value.startsWith("custom:"));

  function changeField(next: string) {
    const nextField = findField(fields, next);
    setFieldValue(next);
    // Keep the operator if it still applies; the old value rarely does.
    if (!OPERATORS_BY_KIND[nextField.kind].includes(operator)) setOperator(OPERATORS_BY_KIND[nextField.kind][0]!);
    if (nextField.kind !== field.kind || nextField.kind === "select") setValue("");
    setErrors({});
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const pts = Number(points);
    const nextErrors: typeof errors = {};
    if (needsValue && !value.trim()) nextErrors.value = "Enter a value to compare with";
    if (needsValue && field.kind === "number" && !Number.isFinite(Number(value))) nextErrors.value = "Enter a number";
    if (!Number.isInteger(pts) || pts < -100 || pts > 100) nextErrors.points = "Use a whole number from -100 to 100";
    if (nextErrors.value || nextErrors.points) return setErrors(nextErrors);

    const condition = describeCondition(field, operator, needsValue ? value.trim() : null);
    const input = {
      name: (name.trim() || condition).slice(0, 80),
      field: fieldValue,
      operator,
      value: needsValue ? value.trim() : null,
      points: pts,
      active,
    };
    const parsed = scoringRuleSchema.safeParse(input);
    if (!parsed.success) {
      setErrors({ name: parsed.error.issues[0]?.message });
      return;
    }
    try {
      if (rule) {
        await update.mutateAsync({ id: rule.id, ...input });
        toast.success("Rule saved. Scores are updating.");
      } else {
        await create.mutateAsync(input);
        toast.success("Rule added. Scores are updating.");
      }
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save rule");
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <DialogHeader>
        <DialogTitle>{rule ? "Edit rule" : "Add scoring rule"}</DialogTitle>
        <DialogDescription>When a lead matches the condition, the points are added to its score.</DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={ids.field}>When</FieldLabel>
            <Select value={fieldValue} onValueChange={changeField}>
              <SelectTrigger id={ids.field} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectLabel>Lead fields</SelectLabel>
                  {BASE_FIELDS.map((f) => (
                    <SelectItem key={f.value} value={f.value}>
                      {f.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
                {customFields.length > 0 && (
                  <SelectGroup>
                    <SelectLabel>Custom fields</SelectLabel>
                    {customFields.map((f) => (
                      <SelectItem key={f.value} value={f.value}>
                        {f.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
                {field.missing && <SelectItem value={field.value}>{field.label}</SelectItem>}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor={ids.operator}>Condition</FieldLabel>
            <Select value={operator} onValueChange={(v) => setOperator(v as ScoringOperator)}>
              <SelectTrigger id={ids.operator} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {operators.map((op) => (
                  <SelectItem key={op} value={op}>
                    {operatorLabel(field.kind, op)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>

        {needsValue && (
          <Field data-invalid={!!errors.value}>
            <FieldLabel htmlFor={ids.value}>Value</FieldLabel>
            <ValueInput
              id={ids.value}
              field={field}
              value={value}
              invalid={!!errors.value}
              onChange={(v) => {
                setValue(v);
                setErrors((x) => ({ ...x, value: undefined }));
              }}
            />
            {field.kind === "text" && !errors.value && (
              <FieldDescription>Not case-sensitive.</FieldDescription>
            )}
            <FieldError>{errors.value}</FieldError>
          </Field>
        )}

        <Field data-invalid={!!errors.points}>
          <FieldLabel htmlFor={ids.points}>Points</FieldLabel>
          <Input
            id={ids.points}
            type="number"
            inputMode="numeric"
            min={-100}
            max={100}
            step={1}
            value={points}
            aria-invalid={!!errors.points}
            onChange={(e) => {
              setPoints(e.target.value);
              setErrors((x) => ({ ...x, points: undefined }));
            }}
            className="w-32"
          />
          {!errors.points && <FieldDescription>From -100 to 100. Use negative points for a poor fit.</FieldDescription>}
          <FieldError>{errors.points}</FieldError>
        </Field>

        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor={ids.name}>Name (optional)</FieldLabel>
          <Input
            id={ids.name}
            value={name}
            maxLength={80}
            placeholder={preview}
            onChange={(e) => setName(e.target.value)}
          />
          <FieldError>{errors.name}</FieldError>
        </Field>

        <Field orientation="horizontal">
          <FieldContent>
            <FieldLabel htmlFor={ids.active}>Active</FieldLabel>
            <FieldDescription>Inactive rules are kept but don&apos;t count.</FieldDescription>
          </FieldContent>
          <Switch id={ids.active} checked={active} onCheckedChange={setActive} />
        </Field>

        <div className="rounded-lg bg-muted px-3 py-2 text-sm">
          <span className="text-muted-foreground">Rule: </span>
          {preview} → <span className="font-medium tabular-nums">{formatPoints(Number(points) || 0)}</span>
        </div>
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : rule ? "Save rule" : "Add rule"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** The right input for the chosen field: a dropdown when the choices are known, otherwise a text box. */
function ValueInput({
  id,
  field,
  value,
  invalid,
  onChange,
}: {
  id: string;
  field: FieldDef;
  value: string;
  invalid: boolean;
  onChange: (v: string) => void;
}) {
  const tags = useTags();

  let choices: { value: string; label: string }[] | null = null;
  if (field.kind === "source") choices = LEAD_SOURCES.map((s) => ({ value: s, label: LEAD_SOURCE_LABELS[s] }));
  else if (field.kind === "boolean")
    choices = [
      { value: "true", label: "Yes" },
      { value: "false", label: "No" },
    ];
  else if (field.kind === "select") choices = (field.options ?? []).map((o) => ({ value: o, label: o }));
  else if (field.kind === "tag" && tags.data?.length) choices = tags.data.map((t) => ({ value: t.name, label: t.name }));

  if (choices) {
    // Keep a saved value visible even if it's no longer one of the choices (e.g. a renamed tag).
    if (value && !choices.some((c) => c.value === value)) choices = [{ value, label: value }, ...choices];
    return (
      <Select value={value || undefined} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full" aria-invalid={invalid}>
          <SelectValue placeholder="Choose…" />
        </SelectTrigger>
        <SelectContent>
          {choices.map((c) => (
            <SelectItem key={c.value} value={c.value}>
              {c.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  return (
    <Input
      id={id}
      type={field.kind === "number" ? "number" : field.kind === "date" ? "date" : "text"}
      inputMode={field.kind === "number" ? "decimal" : undefined}
      value={value}
      maxLength={200}
      aria-invalid={invalid}
      placeholder={field.kind === "tag" ? "Tag name" : undefined}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function DeleteRuleDialog({
  rule,
  open,
  onOpenChange,
}: {
  rule: ScoringRuleResponse | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { remove } = useScoringRuleMutations();

  async function confirm() {
    if (!rule) return;
    try {
      await remove.mutateAsync(rule.id);
      toast.success("Rule deleted. Scores are updating.");
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't delete rule");
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this rule?</AlertDialogTitle>
          <AlertDialogDescription>
            {rule ? <Badge variant="secondary" className="mr-1 max-w-full truncate">{rule.name}</Badge> : null}
            Its points are removed from every lead&apos;s score. To pause it instead, turn it off.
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
            {remove.isPending ? "Deleting…" : "Delete rule"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
