"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { NotificationItem, NotificationType, NotificationsResponse } from "@wtflo/shared";
import { AlarmClockIcon, BellIcon, CalendarCheckIcon, CalendarClockIcon, UserPlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { timeAgoLabel } from "@/components/crm/bits";
import { useWorkspaceId } from "@/components/workspace-context";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

const POLL_MS = 60_000;
/** More new items than this at once become one summary pop-up instead of many. */
const MAX_POPUPS = 3;
/** Notification pop-ups stay a little longer than ordinary messages. */
const POPUP_MS = 8_000;

const ICONS: Record<NotificationType, { icon: typeof BellIcon; className: string }> = {
  lead_new: { icon: UserPlusIcon, className: "bg-primary-soft text-primary" },
  booking_new: { icon: CalendarCheckIcon, className: "bg-success-soft text-success" },
  meeting_soon: { icon: CalendarClockIcon, className: "bg-primary-soft text-primary" },
  task_due: { icon: AlarmClockIcon, className: "bg-warning-soft text-warning" },
  task_overdue: { icon: AlarmClockIcon, className: "bg-destructive-soft text-destructive" },
};

function useNotifications() {
  const ws = useWorkspaceId();
  return useQuery({
    queryKey: ["notifications", ws],
    queryFn: () => api<NotificationsResponse>("/notifications"),
    enabled: !!ws,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: true,
  });
}

/** Bell in the top bar: unread count, the list, and a pop-up whenever something new arrives. */
export function NotificationsBell() {
  const qc = useQueryClient();
  const ws = useWorkspaceId();
  const router = useRouter();
  const { data } = useNotifications();
  const [open, setOpen] = useState(false);
  const markRead = useMutation({
    mutationFn: () => api("/notifications/read", { method: "POST" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["notifications", ws] }),
  });

  // Pop up items that appear after the page loaded (not the backlog already in the list).
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!data) return;
    if (known.current === null) {
      known.current = new Set(data.items.map((i) => i.id));
      return;
    }
    const fresh = data.items.filter((i) => i.unread && !known.current!.has(i.id));
    data.items.forEach((i) => known.current!.add(i.id));
    if (fresh.length === 0) return;
    if (fresh.length > MAX_POPUPS) {
      toast(`${fresh.length} new notifications`, {
        description: fresh[0]!.title,
        duration: POPUP_MS,
        action: { label: "View", onClick: () => setOpen(true) },
      });
      return;
    }
    for (const item of fresh.slice().reverse()) {
      toast(item.title, {
        description: item.body,
        icon: <NotificationIcon type={item.type} small />,
        duration: POPUP_MS,
        action: { label: "Open", onClick: () => router.push(item.href) },
      });
    }
  }, [data, router]);

  const unread = data?.unread ?? 0;

  function onOpenChange(next: boolean) {
    setOpen(next);
    // Closing the panel marks everything as read (items stay highlighted while it's open).
    if (!next && unread > 0) markRead.mutate();
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative size-9 rounded-full text-muted-foreground hover:text-foreground"
          aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        >
          <BellIcon className="size-[18px]" />
          {unread > 0 && (
            <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-semibold text-white ring-2 ring-background tabular-nums">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="w-[min(24rem,calc(100vw-2rem))] gap-0 p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <span className="text-sm font-semibold">Notifications</span>
          {unread > 0 && (
            <button
              type="button"
              onClick={() => markRead.mutate()}
              className="text-xs font-medium text-primary hover:underline"
            >
              Mark all as read
            </button>
          )}
        </div>
        {!data || data.items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
            <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <BellIcon className="size-4" />
            </span>
            <p className="text-sm font-medium">You&apos;re all caught up</p>
            <p className="text-xs text-muted-foreground">New leads, bookings and follow-up reminders show up here.</p>
          </div>
        ) : (
          <ul className="max-h-[min(28rem,70vh)] divide-y overflow-y-auto">
            {data.items.map((item) => (
              <NotificationRow
                key={item.id}
                item={item}
                onOpen={() => {
                  onOpenChange(false);
                  router.push(item.href);
                }}
              />
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}

function NotificationIcon({ type, small }: { type: NotificationType; small?: boolean }) {
  const { icon: Icon, className } = ICONS[type];
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full",
        small ? "size-[18px] bg-transparent" : cn("size-8", className),
        small && className.split(" ").find((c) => c.startsWith("text-")),
      )}
    >
      <Icon className={small ? "size-[18px]" : "size-4"} />
    </span>
  );
}

function NotificationRow({ item, onOpen }: { item: NotificationItem; onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          "flex w-full items-start gap-3 px-4 py-3 text-left transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60",
          item.unread && "bg-primary-soft/40",
        )}
      >
        <NotificationIcon type={item.type} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm leading-snug font-medium">{item.title}</span>
          <span className="truncate text-xs text-muted-foreground">{item.body}</span>
          <span className="text-[11px] text-subtle-foreground">{timeAgoLabel(item.at)}</span>
        </span>
        {item.unread && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
      </button>
    </li>
  );
}
