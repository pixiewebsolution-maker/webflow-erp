"use client";

import { LEAD_SOURCE_LABELS, type ActivityResponse, type LeadSource } from "@wtflo/shared";
import {
  ArrowRightIcon,
  CalendarCheckIcon,
  CalendarClockIcon,
  CalendarXIcon,
  CheckSquareIcon,
  CopyIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusCircleIcon,
  SparklesIcon,
  StickyNoteIcon,
  TagIcon,
  UserIcon,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { formatDateTime, timeAgoLabel } from "@/components/crm/bits";
import { useIsAdmin } from "@/components/workspace-context";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useLeadActivities, useNoteMutations } from "@/lib/crm-queries";
import { useMe, useMembers } from "@/lib/queries";

const FIELD_LABELS: Record<string, string> = {
  firstName: "first name",
  lastName: "last name",
  email: "email",
  phone: "phone",
  company: "company",
  value: "deal value",
  lostReason: "lost reason",
};

const ICONS: Record<string, LucideIcon> = {
  LEAD_CREATED: SparklesIcon,
  NOTE: StickyNoteIcon,
  STAGE_CHANGED: ArrowRightIcon,
  ASSIGNED: UserIcon,
  UPDATED: PencilIcon,
  TAGS_CHANGED: TagIcon,
  DUPLICATE_SUBMISSION: CopyIcon,
  TASK_CREATED: PlusCircleIcon,
  TASK_COMPLETED: CheckSquareIcon,
  BOOKING_CREATED: CalendarCheckIcon,
  BOOKING_RESCHEDULED: CalendarClockIcon,
  BOOKING_CANCELLED: CalendarXIcon,
};

export function LeadTimeline({ leadId }: { leadId: string }) {
  const activities = useLeadActivities(leadId);
  const notes = useNoteMutations(leadId);
  const [draft, setDraft] = useState("");

  async function addNote() {
    const body = draft.trim();
    if (!body) return;
    try {
      await notes.add.mutateAsync(body);
      setDraft("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't add note");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Textarea
          placeholder="Add a note… (Ctrl+Enter to save)"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void addNote();
            }
          }}
          rows={3}
          aria-label="New note"
        />
        <Button size="sm" className="self-end" onClick={addNote} disabled={!draft.trim() || notes.add.isPending}>
          {notes.add.isPending ? "Saving…" : "Add note"}
        </Button>
      </div>

      {activities.isPending ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      ) : (
        <ol className="flex flex-col">
          {activities.data?.map((a, i) => (
            <TimelineItem key={a.id} activity={a} leadId={leadId} last={i === activities.data.length - 1} />
          ))}
        </ol>
      )}
    </div>
  );
}

function TimelineItem({ activity: a, leadId, last }: { activity: ActivityResponse; leadId: string; last: boolean }) {
  const Icon = ICONS[a.type] ?? SparklesIcon;
  const me = useMe();
  const isAdmin = useIsAdmin();
  const members = useMembers();
  const notes = useNoteMutations(leadId);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");

  const nameOf = (id: unknown) =>
    typeof id === "string" ? (members.data?.find((m) => m.userId === id)?.name ?? "a former teammate") : "nobody";
  const p = a.payload;
  const isMine = a.actor?.id === me.data?.id;

  let summary: React.ReactNode;
  switch (a.type) {
    case "LEAD_CREATED":
      summary = (
        <>
          Added <span title={formatDateTime(a.createdAt)}>{timeAgoLabel(a.createdAt)}</span> from{" "}
          {LEAD_SOURCE_LABELS[p.source as LeadSource] ?? "an unknown source"}
          {typeof p.formName === "string" && <> · form <strong>{p.formName}</strong></>}
          {p.platform === "ig" && <> (Instagram)</>}
          {p.platform === "fb" && <> (Facebook)</>}
        </>
      );
      break;
    case "STAGE_CHANGED": {
      const from = p.from as { name?: string } | undefined;
      const to = p.to as { name?: string } | undefined;
      summary = (
        <>
          Moved from <strong>{from?.name}</strong> to <strong>{to?.name}</strong>
        </>
      );
      break;
    }
    case "ASSIGNED":
      summary = p.to ? <>Assigned to <strong>{nameOf(p.to)}</strong></> : <>Unassigned</>;
      break;
    case "UPDATED": {
      const fields = (p.fields as string[] | undefined) ?? [];
      summary = <>Updated {fields.map((f) => FIELD_LABELS[f] ?? f.replace(/^custom:/, "")).join(", ")}</>;
      break;
    }
    case "TAGS_CHANGED": {
      const added = (p.added as string[] | undefined) ?? [];
      const removed = (p.removed as string[] | undefined) ?? [];
      summary = (
        <>
          {added.length > 0 && <>Added {added.join(", ")}</>}
          {added.length > 0 && removed.length > 0 && "; "}
          {removed.length > 0 && <>Removed {removed.join(", ")}</>}
        </>
      );
      break;
    }
    case "DUPLICATE_SUBMISSION": {
      const filled = (p.filled as string[] | undefined) ?? [];
      summary = (
        <>
          Submitted again via {LEAD_SOURCE_LABELS[p.source as LeadSource] ?? "another source"}
          {typeof p.formName === "string" && <> · form <strong>{p.formName}</strong></>}
          {filled.length > 0 && <> (filled in {filled.map((f) => FIELD_LABELS[f] ?? f.replace(/^custom:/, "")).join(", ")})</>}
        </>
      );
      break;
    }
    case "TASK_CREATED":
      summary = <>Task added: {String(p.title ?? "")}</>;
      break;
    case "TASK_COMPLETED":
      summary = <>Task completed: {String(p.title ?? "")}</>;
      break;
    case "BOOKING_CREATED":
      summary = <>Meeting booked: {String(p.title ?? "")}, {formatDateTime(String(p.startAt))}</>;
      break;
    case "BOOKING_RESCHEDULED":
      summary = <>Meeting moved to {formatDateTime(String(p.to))}</>;
      break;
    case "BOOKING_CANCELLED":
      summary = (
        <>
          Meeting cancelled{p.by === "invitee" ? " by the lead" : ""}: {String(p.title ?? "")}
          {p.reason ? <> ({String(p.reason)})</> : null}
        </>
      );
      break;
    case "NOTE":
      summary = <>Note</>;
      break;
    default:
      summary = a.type;
  }

  async function saveEdit() {
    try {
      await notes.update.mutateAsync({ noteId: a.id, body: text.trim() });
      setEditing(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save note");
    }
  }

  return (
    <li className="relative flex gap-3 pb-4">
      {!last && <span className="absolute top-7 bottom-0 left-3.5 w-px bg-border" aria-hidden />}
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full border bg-background">
        <Icon className="size-3.5 text-muted-foreground" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1 pt-0.5">
        <div className="flex items-start gap-2 text-sm">
          <span className="flex-1">
            {a.type === "NOTE" ? <strong>{a.actor?.name ?? "Someone"}</strong> : summary}
            {a.type !== "NOTE" && a.actor && <span className="text-muted-foreground"> · {a.actor.name}</span>}
          </span>
          <time className="shrink-0 text-xs text-muted-foreground" dateTime={a.createdAt}>
            {formatDateTime(a.createdAt)}
          </time>
          {a.type === "NOTE" && (isMine || isAdmin) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" variant="ghost" className="-mt-1 size-6" aria-label="Note actions">
                  <MoreHorizontalIcon />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {isMine && (
                  <DropdownMenuItem
                    onSelect={() => {
                      setText(String(p.body ?? ""));
                      setEditing(true);
                    }}
                  >
                    Edit
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() =>
                    notes.remove.mutate(a.id, { onError: (e) => toast.error(e.message) })
                  }
                >
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        {a.type === "NOTE" &&
          (editing ? (
            <div className="flex flex-col gap-2">
              <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} aria-label="Edit note" />
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="outline" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
                <Button size="sm" onClick={saveEdit} disabled={!text.trim() || notes.update.isPending}>
                  Save
                </Button>
              </div>
            </div>
          ) : (
            <p className="rounded-md bg-muted/60 px-3 py-2 text-sm whitespace-pre-wrap">
              {String(p.body ?? "")}
              {p.edited === true && <span className="ml-1 text-xs text-muted-foreground">(edited)</span>}
            </p>
          ))}
        {Array.isArray(p.answers) && p.answers.length > 0 && <FormAnswers answers={p.answers as FormAnswer[]} />}
      </div>
    </li>
  );
}

type FormAnswer = { label: string; value: string };

/** Every answer from a lead form (Meta), mapped to a field or not. */
function FormAnswers({ answers }: { answers: FormAnswer[] }) {
  return (
    <dl className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-md bg-muted/60 px-3 py-2 text-sm">
      {answers.map((a, i) => (
        <div key={`${a.label}-${i}`} className="contents">
          <dt className="text-muted-foreground">{a.label}</dt>
          <dd className="break-words">{a.value}</dd>
        </div>
      ))}
    </dl>
  );
}
