"use client";

import { TrashIcon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { UserAvatar, formatDateTime } from "@/components/crm/bits";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useTaskMutations, useTasks } from "@/lib/crm-queries";
import { cn } from "@/lib/utils";

function isOverdue(t: { completedAt: string | null; dueAt: string | null }) {
  return !t.completedAt && !!t.dueAt && new Date(t.dueAt).getTime() < Date.now();
}

/** Open and recently done tasks for one lead, with a quick-add row. */
export function LeadTasks({ leadId }: { leadId: string }) {
  const open = useTasks({ leadId, status: "open" });
  const done = useTasks({ leadId, status: "done" });
  const { create, update, remove } = useTaskMutations();
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const ids = { title: useId(), due: useId() };

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await create.mutateAsync({ title: title.trim(), leadId, dueAt: due ? new Date(due).toISOString() : null });
      setTitle("");
      setDue("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't add task");
    }
  }

  const all = [...(open.data ?? []), ...(done.data ?? []).slice(0, 10)];

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={add} className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor={ids.title} className="sr-only">Task</label>
        <Input
          id={ids.title}
          placeholder="Add a follow-up, e.g. Call back"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="flex-1"
        />
        <label htmlFor={ids.due} className="sr-only">Due</label>
        <Input
          id={ids.due}
          type="datetime-local"
          value={due}
          onChange={(e) => setDue(e.target.value)}
          className="sm:w-52"
        />
        <Button type="submit" disabled={!title.trim() || create.isPending}>
          Add
        </Button>
      </form>

      {open.isPending ? (
        <Skeleton className="h-16" />
      ) : all.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No tasks for this lead yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border/70 rounded-xl border border-border/70">
          {all.map((t) => {
            const overdue = isOverdue(t);
            return (
              <li key={t.id} className="flex items-center gap-3 px-3 py-2">
                <Checkbox
                  checked={!!t.completedAt}
                  aria-label={t.completedAt ? `Mark "${t.title}" not done` : `Mark "${t.title}" done`}
                  onCheckedChange={(c) =>
                    update.mutate({ id: t.id, completed: c === true }, { onError: (e) => toast.error(e.message) })
                  }
                />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className={cn("truncate text-sm", t.completedAt && "text-muted-foreground line-through")}>
                    {t.title}
                  </span>
                  {t.dueAt && (
                    <span className={cn("text-xs", overdue ? "font-medium text-destructive" : "text-muted-foreground")}>
                      {overdue ? "Overdue · " : "Due "}
                      {formatDateTime(t.dueAt)}
                    </span>
                  )}
                </div>
                <UserAvatar user={t.assignee} />
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-7"
                  aria-label={`Delete task "${t.title}"`}
                  onClick={() => remove.mutate({ id: t.id, leadId }, { onError: (e) => toast.error(e.message) })}
                >
                  <TrashIcon className="size-3.5" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
