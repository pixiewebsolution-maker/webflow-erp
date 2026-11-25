"use client";

import type { EventTypeResponse } from "@wtflo/shared";
import { CalendarCheckIcon, Clock3Icon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { EmbedDialog, EventTypeCard } from "@/components/scheduling/event-type-card";
import { EventTypeSheet } from "@/components/scheduling/event-type-form";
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
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useEventTypeMutations, useEventTypes } from "@/lib/scheduling-queries";

type Dialogs = {
  edit: { open: boolean; eventType: EventTypeResponse | null; key: number };
  embed: { open: boolean; eventType: EventTypeResponse | null };
  remove: { open: boolean; eventType: EventTypeResponse | null };
};

export default function BookingPagesPage() {
  const eventTypes = useEventTypes();
  const isAdmin = useIsAdmin();
  const { update, remove } = useEventTypeMutations();
  const [dialogs, setDialogs] = useState<Dialogs>({
    edit: { open: false, eventType: null, key: 0 },
    embed: { open: false, eventType: null },
    remove: { open: false, eventType: null },
  });
  const [toggling, setToggling] = useState<string | null>(null);

  const openEditor = (eventType: EventTypeResponse | null) =>
    setDialogs((d) => ({ ...d, edit: { open: true, eventType, key: d.edit.key + 1 } }));

  function toggleActive(et: EventTypeResponse, active: boolean) {
    setToggling(et.id);
    update.mutate(
      { id: et.id, active },
      {
        onSuccess: () => toast.success(active ? `${et.title} is taking bookings` : `${et.title} is turned off`),
        onError: (e) => toast.error(e.message),
        onSettled: () => setToggling(null),
      },
    );
  }

  async function deleteEventType() {
    const et = dialogs.remove.eventType;
    if (!et) return;
    try {
      await remove.mutateAsync(et.id);
      toast.success(`${et.title} was deleted`);
      setDialogs((d) => ({ ...d, remove: { ...d.remove, open: false } }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't delete the booking page");
    }
  }

  const list = eventTypes.data ?? [];

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        title="Booking pages"
        description={
          isAdmin
            ? "Share a link and let leads book a call. Each booking creates the lead and the meeting for you."
            : "Share these links with leads so they can book a call. Only owners and admins can change them."
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/app/calendar/availability">
                <Clock3Icon />
                Working hours
              </Link>
            </Button>
            {isAdmin && list.length > 0 && (
              <Button size="sm" onClick={() => openEditor(null)}>
                <PlusIcon />
                New booking page
              </Button>
            )}
          </div>
        }
      />

      {eventTypes.isError ? (
        <Card>
          <CardContent className="flex flex-col items-start gap-3">
            <p className="text-sm text-muted-foreground">{eventTypes.error.message}</p>
            <Button variant="outline" size="sm" onClick={() => eventTypes.refetch()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : !eventTypes.data ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-36 w-full rounded-2xl" />
          <Skeleton className="h-36 w-full rounded-2xl" />
        </div>
      ) : list.length === 0 ? (
        <EmptyState isAdmin={isAdmin} onCreate={() => openEditor(null)} />
      ) : (
        <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          {list.map((et) => (
            <li key={et.id} className="min-w-0">
              <EventTypeCard
                eventType={et}
                isAdmin={isAdmin}
                togglePending={toggling === et.id}
                onToggleActive={(active) => toggleActive(et, active)}
                onEdit={() => openEditor(et)}
                onEmbed={() => setDialogs((d) => ({ ...d, embed: { open: true, eventType: et } }))}
                onDelete={() => setDialogs((d) => ({ ...d, remove: { open: true, eventType: et } }))}
              />
            </li>
          ))}
        </ul>
      )}

      {isAdmin && (
        <EventTypeSheet
          key={dialogs.edit.key}
          open={dialogs.edit.open}
          eventType={dialogs.edit.eventType}
          onOpenChange={(open) => setDialogs((d) => ({ ...d, edit: { ...d.edit, open } }))}
        />
      )}

      <EmbedDialog
        eventType={dialogs.embed.eventType}
        open={dialogs.embed.open}
        onOpenChange={(open) => setDialogs((d) => ({ ...d, embed: { ...d.embed, open } }))}
      />

      <AlertDialog
        open={dialogs.remove.open}
        onOpenChange={(open) => setDialogs((d) => ({ ...d, remove: { ...d.remove, open } }))}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="break-words">Delete {dialogs.remove.eventType?.title}?</AlertDialogTitle>
            <AlertDialogDescription>
              The link stops working. Meetings already booked stay in the calendar. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={(e) => {
                e.preventDefault(); // keep the dialog open until the request finishes
                void deleteEventType();
              }}
            >
              {remove.isPending ? "Deleting…" : "Delete booking page"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function EmptyState({ isAdmin, onCreate }: { isAdmin: boolean; onCreate: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed bg-card p-10 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft">
        <CalendarCheckIcon className="size-6 text-primary" />
      </span>
      <p className="font-medium">No booking pages yet</p>
      <p className="max-w-md text-sm text-muted-foreground">
        A booking page is a link you share in ads, emails or WhatsApp. Leads pick a time inside your team&apos;s working
        hours, the meeting lands in your calendar, and the lead is added to your pipeline automatically.
      </p>
      {isAdmin ? (
        <Button className="mt-2" onClick={onCreate}>
          <PlusIcon />
          Create your first booking page
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">Ask an owner or admin to create one.</p>
      )}
    </div>
  );
}
