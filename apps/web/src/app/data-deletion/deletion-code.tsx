"use client";

import { CircleCheckIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";

export function DeletionCode() {
  const code = useSearchParams().get("code");
  if (!code) return null;
  return (
    <div className="flex items-start gap-3 rounded-lg border p-4">
      <CircleCheckIcon className="mt-0.5 size-5 shrink-0 text-green-600" />
      <div className="flex flex-col gap-1">
        <p className="font-medium">Your deletion request has been completed.</p>
        <p className="text-muted-foreground">
          Confirmation code: <code className="rounded bg-muted px-1.5 py-0.5">{code}</code>
        </p>
      </div>
    </div>
  );
}
