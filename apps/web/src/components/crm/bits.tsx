"use client";

import { LEAD_SOURCE_LABELS, type LeadSource, type TagResponse, type UserRef } from "@wtflo/shared";
import {
  CalendarCheckIcon,
  FileSpreadsheetIcon,
  MegaphoneIcon,
  MessageCircleIcon,
  PencilLineIcon,
  PlugIcon,
  type LucideIcon,
} from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useWorkspace } from "@/lib/queries";
import { cn } from "@/lib/utils";

export const SOURCE_ICONS: Record<LeadSource, LucideIcon> = {
  META: MegaphoneIcon,
  BOOKING: CalendarCheckIcon,
  MANUAL: PencilLineIcon,
  IMPORT: FileSpreadsheetIcon,
  WHATSAPP: MessageCircleIcon,
  API: PlugIcon,
};

export function SourceIcon({ source, className }: { source: LeadSource; className?: string }) {
  const Icon = SOURCE_ICONS[source];
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn("inline-flex text-muted-foreground", className)} aria-label={LEAD_SOURCE_LABELS[source]}>
          <Icon className="size-3.5" />
        </span>
      </TooltipTrigger>
      <TooltipContent>{LEAD_SOURCE_LABELS[source]}</TooltipContent>
    </Tooltip>
  );
}

export function SourceLabel({ source }: { source: LeadSource }) {
  const Icon = SOURCE_ICONS[source];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-muted/70 px-2 py-0.5 text-xs font-medium">
      <Icon className="size-3.5 text-muted-foreground" />
      {LEAD_SOURCE_LABELS[source]}
    </span>
  );
}

/** Score pill: grey at 0, green when positive, red when negative. */
export function ScoreBadge({ score, className }: { score: number; className?: string }) {
  return (
    <span
      title="Lead score"
      className={cn(
        "inline-flex h-5 min-w-7 items-center justify-center rounded-full px-1.5 text-xs font-medium tabular-nums",
        // Same colours as the dashboard's up/down pills.
        score > 0 && "bg-success-soft text-success",
        score < 0 && "bg-destructive-soft text-destructive",
        score === 0 && "bg-muted text-muted-foreground",
        className,
      )}
    >
      {score}
    </span>
  );
}

export function initialsOf(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export function UserAvatar({ user, className }: { user: UserRef | null; className?: string }) {
  if (!user) {
    return (
      <Avatar className={cn("size-6 border border-dashed", className)} title="Unassigned">
        <AvatarFallback className="bg-transparent text-[10px] text-muted-foreground">?</AvatarFallback>
      </Avatar>
    );
  }
  return (
    <Avatar className={cn("size-6", className)} title={user.name}>
      <AvatarFallback className="text-[10px]">{initialsOf(user.name)}</AvatarFallback>
    </Avatar>
  );
}

export function TagChip({ tag, className }: { tag: TagResponse; className?: string }) {
  return (
    <span
      className={cn("inline-flex max-w-32 items-center gap-1 truncate rounded-md border px-1.5 py-0.5 text-xs", className)}
    >
      <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: tag.color }} />
      <span className="truncate">{tag.name}</span>
    </span>
  );
}

export function StageDot({ color, className }: { color: string; className?: string }) {
  return <span className={cn("inline-block size-2 shrink-0 rounded-full", className)} style={{ backgroundColor: color }} />;
}

/** Money in the workspace currency. `compact` gives "₹1.2L" / "$12K" style for tight spaces. */
export function useMoney() {
  const currency = useWorkspace().data?.currency ?? "USD";
  return (value: number | null | undefined, compact = false) => {
    if (value === null || value === undefined) return "";
    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency,
        notation: compact ? "compact" : "standard",
        maximumFractionDigits: compact ? 1 : 0,
      }).format(value);
    } catch {
      return String(value);
    }
  };
}

/** "5m", "3h", "2d", "4mo" */
export function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d`;
  if (s < 86400 * 365) return `${Math.floor(s / (86400 * 30))}mo`;
  return `${Math.floor(s / (86400 * 365))}y`;
}

/** "just now", "5m ago", "2d ago" */
export function timeAgoLabel(iso: string): string {
  const t = timeAgo(iso);
  return t === "now" ? "just now" : `${t} ago`;
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
