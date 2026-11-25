"use client";

import { LOCATION_LABELS, type EventTypeResponse } from "@wtflo/shared";
import {
  ClockIcon,
  CodeIcon,
  CopyIcon,
  ExternalLinkIcon,
  MapPinIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PhoneIcon,
  Trash2Icon,
  UsersIcon,
  VideoIcon,
} from "lucide-react";
import { useId } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { formatDuration, useOrigin } from "./time";

export async function copyText(text: string, success: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(success);
  } catch {
    toast.error("Couldn't copy. Select the text and copy it yourself.");
  }
}

/** Full public URL; call in event handlers (needs window). */
export const publicUrl = (path: string) => `${window.location.origin}${path}`;

export function embedSnippet(origin: string, path: string) {
  return `<iframe src="${origin}${path}?embed=1" style="width:100%;min-height:700px;border:0" loading="lazy"></iframe>`;
}

export function EventTypeCard({
  eventType: et,
  isAdmin,
  togglePending,
  onToggleActive,
  onEdit,
  onDelete,
  onEmbed,
}: {
  eventType: EventTypeResponse;
  isAdmin: boolean;
  togglePending: boolean;
  onToggleActive: (active: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
  onEmbed: () => void;
}) {
  const origin = useOrigin();
  const switchId = useId();
  const LocationIcon = et.locationType === "PHONE" ? PhoneIcon : et.locationType === "IN_PERSON" ? MapPinIcon : VideoIcon;
  const hostNames = et.hosts.map((h) => h.name);

  return (
    <Card className={cn("relative gap-0 overflow-hidden py-0", !et.active && "bg-muted/30")}>
      <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ backgroundColor: et.color }} />
      <div className="flex flex-col gap-3 p-4 pl-5">
        <div className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h3 className={cn("truncate font-medium", !et.active && "text-muted-foreground")}>{et.title}</h3>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <ClockIcon className="size-3.5" />
                {formatDuration(et.durationMin)}
              </span>
              <span className="inline-flex items-center gap-1">
                <LocationIcon className="size-3.5" />
                {LOCATION_LABELS[et.locationType]}
              </span>
              <span className="inline-flex min-w-0 items-center gap-1" title={hostNames.join(", ")}>
                <UsersIcon className="size-3.5 shrink-0" />
                <span className="truncate">
                  {hostNames.length <= 2 ? hostNames.join(", ") : `${hostNames[0]} +${hostNames.length - 1}`}
                </span>
              </span>
              {et.questions.length > 0 && (
                <span>
                  {et.questions.length} {et.questions.length === 1 ? "question" : "questions"}
                </span>
              )}
            </div>
          </div>
          {isAdmin ? (
            <div className="flex shrink-0 items-center gap-1">
              <label htmlFor={switchId} className="sr-only">
                Accept bookings on {et.title}
              </label>
              <Switch
                id={switchId}
                checked={et.active}
                disabled={togglePending}
                onCheckedChange={onToggleActive}
                title={et.active ? "Accepting bookings" : "Turned off"}
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${et.title}`}>
                    <MoreHorizontalIcon />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={onEdit}>
                    <PencilIcon />
                    Edit
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={onEmbed}>
                    <CodeIcon />
                    Embed on a website
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                    <Trash2Icon />
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ) : (
            !et.active && <Badge variant="outline">Off</Badge>
          )}
        </div>

        {et.description && <p className="line-clamp-2 text-sm text-muted-foreground">{et.description}</p>}

        {!et.active && isAdmin && (
          <p className="text-xs text-muted-foreground">Turned off: the page shows that it isn&apos;t taking bookings.</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t bg-muted/30 px-4 py-2.5 pl-5">
        <span className="min-w-0 flex-1 basis-full truncate font-mono text-xs text-muted-foreground sm:basis-0" title={origin + et.bookingPath}>
          {origin ? origin.replace(/^https?:\/\//, "") : ""}
          {et.bookingPath}
        </span>
        <div className="flex gap-1.5">
          <Button size="sm" variant="outline" onClick={() => void copyText(publicUrl(et.bookingPath), "Link copied")}>
            <CopyIcon />
            Copy link
          </Button>
          <Button size="sm" variant="ghost" asChild>
            <a href={et.bookingPath} target="_blank" rel="noopener noreferrer">
              <ExternalLinkIcon />
              Open
            </a>
          </Button>
          <Button size="sm" variant="ghost" onClick={onEmbed}>
            <CodeIcon />
            Embed
          </Button>
        </div>
      </div>
    </Card>
  );
}

export function EmbedDialog({
  eventType,
  open,
  onOpenChange,
}: {
  eventType: EventTypeResponse | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const origin = useOrigin();
  const codeId = useId();
  const snippet = eventType ? embedSnippet(origin, eventType.bookingPath) : "";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Embed {eventType?.title ?? "booking page"}</DialogTitle>
          <DialogDescription>
            Paste this code into your website (or a client&apos;s landing page) where the booking calendar should appear.
          </DialogDescription>
        </DialogHeader>
        <label htmlFor={codeId} className="sr-only">
          Embed code
        </label>
        <Textarea
          id={codeId}
          readOnly
          rows={4}
          value={snippet}
          onFocus={(e) => e.currentTarget.select()}
          className="font-mono text-xs break-all"
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button
            disabled={!eventType}
            onClick={() => eventType && void copyText(embedSnippet(window.location.origin, eventType.bookingPath), "Embed code copied")}
          >
            <CopyIcon />
            Copy code
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
