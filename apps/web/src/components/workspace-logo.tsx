"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/** The company's logo, or its initials on blue when there is none (or the link doesn't load). */
export function WorkspaceLogo({ name, logoUrl, className }: { name: string; logoUrl: string | null; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join("") || "W";
  return (
    <span
      className={cn(
        "flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-primary text-sm font-bold text-primary-foreground",
        className,
      )}
    >
      {logoUrl && broken !== logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- user logo, any host or a data: URL
        <img src={logoUrl} alt="" className="size-full bg-white object-contain" onError={() => setBroken(logoUrl)} />
      ) : (
        initials
      )}
    </span>
  );
}
