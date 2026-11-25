"use client";

import { useId, type ComponentProps, type ReactNode } from "react";
import type { FieldError as RHFFieldError, UseFormRegisterReturn } from "react-hook-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/** Label + input + error message, wired to react-hook-form's `register`. */
export function TextField({
  label,
  description,
  error,
  registration,
  trailing,
  ...inputProps
}: {
  label: string;
  description?: string;
  error?: RHFFieldError;
  registration: UseFormRegisterReturn;
  /** Shown inside the input on the right, e.g. a tick when passwords match. */
  trailing?: ReactNode;
} & Omit<ComponentProps<typeof Input>, "name" | "onChange" | "onBlur" | "ref">) {
  // Unique per instance: Next.js keeps recently visited pages mounted (hidden), so ids like
  // "email" would otherwise collide across pages and break label/input pairing.
  const id = useId();
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {trailing ? (
        <div className="relative">
          <Input id={id} aria-invalid={!!error} {...inputProps} {...registration} className={`pr-10 ${inputProps.className ?? ""}`} />
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center">{trailing}</span>
        </div>
      ) : (
        <Input id={id} aria-invalid={!!error} {...inputProps} {...registration} />
      )}
      {description && !error && <FieldDescription>{description}</FieldDescription>}
      <FieldError errors={error ? [error] : undefined} />
    </Field>
  );
}

/** Form-level error (e.g. "Wrong email or password"). */
export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}
