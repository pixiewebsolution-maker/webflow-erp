"use client";

import type { CustomFieldResponse } from "@wtflo/shared";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

/** Form value for a custom field: strings for text-like fields, boolean for yes/no. */
export type CustomFieldFormValue = string | boolean;

const EMPTY = "__empty__";

export function CustomFieldInput({
  field,
  id,
  value,
  onChange,
  disabled,
}: {
  field: CustomFieldResponse;
  id: string;
  value: CustomFieldFormValue | undefined;
  onChange: (v: CustomFieldFormValue) => void;
  disabled?: boolean;
}) {
  switch (field.type) {
    case "BOOLEAN":
      return (
        <div className="flex h-9 items-center">
          <Switch id={id} checked={value === true} onCheckedChange={onChange} disabled={disabled} />
        </div>
      );
    case "SELECT":
      return (
        <Select
          value={typeof value === "string" && value ? value : EMPTY}
          onValueChange={(v) => onChange(v === EMPTY ? "" : v)}
          disabled={disabled}
        >
          <SelectTrigger id={id} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={EMPTY}>
              <span className="text-muted-foreground">Not set</span>
            </SelectItem>
            {field.options.map((o) => (
              <SelectItem key={o} value={o}>
                {o}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    default:
      return (
        <Input
          id={id}
          type={field.type === "NUMBER" ? "number" : field.type === "DATE" ? "date" : field.type === "URL" ? "url" : "text"}
          inputMode={field.type === "NUMBER" ? "decimal" : undefined}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
        />
      );
  }
}

/** Stored value -> form value. */
export function toFormValue(field: CustomFieldResponse, stored: unknown): CustomFieldFormValue {
  if (field.type === "BOOLEAN") return stored === true;
  return stored === null || stored === undefined ? "" : String(stored);
}

/** Form value -> API value (null clears the field). */
export function toApiValue(field: CustomFieldResponse, v: CustomFieldFormValue | undefined): string | number | boolean | null {
  if (field.type === "BOOLEAN") return v === true;
  if (typeof v !== "string" || v.trim() === "") return null;
  return field.type === "NUMBER" ? Number(v) : v.trim();
}

/** Human-readable stored value for read-only display. */
export function displayValue(field: CustomFieldResponse, stored: unknown): string {
  if (stored === null || stored === undefined || stored === "") return "—";
  if (field.type === "BOOLEAN") return stored ? "Yes" : "No";
  if (field.type === "DATE") return new Date(String(stored)).toLocaleDateString();
  return String(stored);
}
