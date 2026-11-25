"use client";

import { PASSWORD_RULES } from "@wtflo/shared";
import { CheckIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Green tick for the right side of a "Confirm password" field: shows once both match. Pass it to
 * TextField's `trailing`.
 */
export function PasswordMatchTick({ value, confirm }: { value: string; confirm: string }) {
  const ok = value.length > 0 && value === confirm;
  return (
    <span
      role="status"
      aria-label={ok ? "Passwords match" : undefined}
      className={cn(
        "flex size-5 items-center justify-center rounded-full bg-success text-white transition-all duration-200",
        ok ? "scale-100 opacity-100" : "scale-50 opacity-0",
      )}
    >
      <CheckIcon className="size-3.5" strokeWidth={3} />
    </span>
  );
}

/** Live checklist under a new-password field: each rule is grey until the password meets it, then green. */
export function PasswordRules({ value }: { value: string }) {
  const items: { id: string; label: string; ok: boolean }[] = PASSWORD_RULES.map((r) => ({ id: r.id, label: r.label, ok: r.test(value) }));
  // Two columns only when the form itself is wide enough (sign up), one column in narrow cards.
  return (
    <div className="@container">
    <ul aria-label="Password rules" className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-sm @md:grid-cols-2">
      {items.map((item) => (
        <li
          key={item.id}
          className={cn("flex items-center gap-2 transition-colors", item.ok ? "text-success" : "text-muted-foreground")}
        >
          <span
            aria-hidden
            className={cn(
              "flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors",
              item.ok ? "border-success bg-success text-white" : "border-muted-foreground/40",
            )}
          >
            {item.ok && <CheckIcon className="size-3" strokeWidth={3} />}
          </span>
          {item.label}
          <span className="sr-only">{item.ok ? "(met)" : "(not met yet)"}</span>
        </li>
      ))}
    </ul>
    </div>
  );
}
