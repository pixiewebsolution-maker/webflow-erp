"use client";

import { useQueryClient } from "@tanstack/react-query";
import type { TaskResponse } from "@wtflo/shared";
import { CalendarClockIcon, CheckCheckIcon, ListChecksIcon, MoreHorizontalIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { useId, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { formatDateTime, initialsOf, UserAvatar } from "@/components/crm/bits";
import { LeadPicker, type PickedLead } from "@/components/crm/lead-picker";
import { MemberSelect } from "@/components/crm/pickers";
import { PageHeader } from "@/components/page-header";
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useTaskMutations, useTasks } from "@/lib/crm-queries";
import { cn } from "@/lib/utils";

type Scope = "mine" | "all";
type Status = "open" | "done";

// ---------------------------------------------------------------- Date helpers

function subscribeMinute(onTick: () => void) {
  const t = setInterval(onTick, 60_000);
  return () => clearInterval(t);
}
// Rounded to the minute so repeated reads return the same value between ticks.
const currentMinute = () => Math.floor(Date.now() / 60_000) * 60_000;

/**
 * Current time, refreshed every minute so "Overdue" stays correct while the page is open.
 * Read only in the browser (0 during server prerender, when no tasks are shown anyway).
 */
function useNow() {
  return useSyncExternalStore(subscribeMinute, currentMinute, () => 0);
}

function startOfDay(ms: number, addDays = 0) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + addDays);
  return d.getTime();
}

/** "Today, 3:00 PM", "Tomorrow, 9:30 AM", "Yesterday, …" or "12 Nov, 3:00 PM". */
function formatDue(iso: string, now: number) {
  const t = Date.parse(iso);
  const time = new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (t >= startOfDay(now) && t < startOfDay(now, 1)) return `Today, ${time}`;
  if (t >= startOfDay(now, 1) && t < startOfDay(now, 2)) return `Tomorrow, ${time}`;
  if (t >= startOfDay(now, -1) && t < startOfDay(now)) return `Yesterday, ${time}`;
  return formatDateTime(iso);
}

/** ISO string → value for <input type="datetime-local"> in the user's timezone. */
function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** datetime-local value (local time) → ISO string the API accepts. */
function fromLocalInput(value: string) {
  return value ? new Date(value).toISOString() : null;
}

type Group = { key: string; title: string; tasks: TaskResponse[]; danger?: boolean };

function groupOpenTasks(tasks: TaskResponse[], now: number): Group[] {
  const endOfToday = startOfDay(now, 1);
  const byDue = [...tasks].sort((a, b) => (a.dueAt ?? "").localeCompare(b.dueAt ?? ""));
  const groups: Group[] = [
    { key: "overdue", title: "Overdue", tasks: [], danger: true },
    { key: "today", title: "Today", tasks: [] },
    { key: "upcoming", title: "Upcoming", tasks: [] },
    { key: "none", title: "No due date", tasks: [] },
  ];
  for (const t of byDue) {
    const due = t.dueAt ? Date.parse(t.dueAt) : null;
    if (due === null) groups[3]!.tasks.push(t);
    else if (due < now) groups[0]!.tasks.push(t);
    else if (due < endOfToday) groups[1]!.tasks.push(t);
    else groups[2]!.tasks.push(t);
  }
  return groups.filter((g) => g.tasks.length > 0);
}

// ---------------------------------------------------------------- Page

export default function TasksPage() {
  const [status, setStatus] = useState<Status>("open");
  const [scope, setScope] = useState<Scope>("mine");

  return (
    <div className="flex flex-col gap-6 [contain:inline-size]">
      <PageHeader title="Tasks" description="Follow-ups for you and your team." />
      <Card>
        <CardContent>
          <QuickAddTask />
        </CardContent>
      </Card>
      <Tabs value={status} onValueChange={(v) => setStatus(v as Status)} className="gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="open" className="px-3">
              Open
            </TabsTrigger>
            <TabsTrigger value="done" className="px-3">
              Done
            </TabsTrigger>
          </TabsList>
          <ScopeToggle value={scope} onChange={setScope} />
        </div>
        <TabsContent value="open">
          <TaskList status="open" scope={scope} />
        </TabsContent>
        <TabsContent value="done">
          <TaskList status="done" scope={scope} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ScopeToggle({ value, onChange }: { value: Scope; onChange: (s: Scope) => void }) {
  const options: { value: Scope; label: string }[] = [
    { value: "mine", label: "Mine" },
    { value: "all", label: "Everyone" },
  ];
  return <Segmented value={value} onChange={onChange} options={options} label="Whose tasks to show" />;
}

function QuickAddTask() {
  const { create } = useTaskMutations();
  const titleId = useId();
  const dueId = useId();
  const assigneeId = useId();
  const leadId = useId();
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [assignee, setAssignee] = useState<string | null>(null);
  const [lead, setLead] = useState<PickedLead | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    try {
      await create.mutateAsync({
        title: trimmed,
        dueAt: fromLocalInput(due),
        // Leaving it empty assigns the task to me.
        ...(assignee ? { assigneeId: assignee } : {}),
        leadId: lead?.id ?? null,
      });
      setTitle("");
      setDue("");
      setLead(null);
      toast.success(lead ? `Task added for ${lead.name}` : "Task added");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't add task");
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2 xl:flex-row xl:items-center">
      <label htmlFor={titleId} className="sr-only">
        Task
      </label>
      <Input
        id={titleId}
        value={title}
        maxLength={200}
        placeholder="Add a task, e.g. Call back about the proposal"
        onChange={(e) => setTitle(e.target.value)}
        className="min-w-0 xl:flex-1"
      />
      <div className="flex flex-wrap gap-2">
        <label htmlFor={dueId} className="sr-only">
          Due date and time
        </label>
        <Input
          id={dueId}
          type="datetime-local"
          value={due}
          onChange={(e) => setDue(e.target.value)}
          className="min-w-0 flex-1 sm:w-52 sm:flex-none"
        />
        <label htmlFor={assigneeId} className="sr-only">
          Assignee
        </label>
        <MemberSelect
          id={assigneeId}
          value={assignee}
          onChange={setAssignee}
          allowUnassigned={false}
          placeholder="Me"
          className="w-32 shrink-0 sm:w-40"
        />
        <label htmlFor={leadId} className="sr-only">
          Lead (client)
        </label>
        <LeadPicker id={leadId} value={lead} onChange={setLead} placeholder="Link a lead" clearable className="min-w-0 flex-1 sm:w-52 sm:flex-none" />
      </div>
      <Button type="submit" className="self-start xl:self-auto" disabled={!title.trim() || create.isPending}>
        <PlusIcon />
        {create.isPending ? "Adding…" : "Add task"}
      </Button>
    </form>
  );
}

// ---------------------------------------------------------------- List

function TaskList({ status, scope }: { status: Status; scope: Scope }) {
  const tasks = useTasks({ status, scope });
  const { update, remove } = useTaskMutations();
  const qc = useQueryClient();
  const now = useNow();
  const headingId = useId();
  const [editing, setEditing] = useState<{ open: boolean; task: TaskResponse | null; formKey: number }>({
    open: false,
    task: null,
    formKey: 0,
  });
  const [deleting, setDeleting] = useState<{ open: boolean; task: TaskResponse | null }>({ open: false, task: null });

  function setCompleted(task: TaskResponse, completed: boolean) {
    // Show the change at once; the list refetches after the save and the task moves tabs.
    qc.setQueriesData<TaskResponse[]>({ queryKey: ["tasks"] }, (old) =>
      old?.map((t) => (t.id === task.id ? { ...t, completedAt: completed ? new Date().toISOString() : null } : t)),
    );
    update.mutate(
      { id: task.id, completed },
      {
        onSuccess: () =>
          completed
            ? toast.success("Task completed", { action: { label: "Undo", onClick: () => setCompleted(task, false) } })
            : toast.success("Task reopened"),
        onError: (e) => {
          toast.error(e.message);
          void qc.invalidateQueries({ queryKey: ["tasks"] });
        },
      },
    );
  }

  async function deleteTask() {
    const task = deleting.task;
    if (!task) return;
    try {
      await remove.mutateAsync({ id: task.id, leadId: task.lead?.id });
      toast.success("Task deleted");
      setDeleting((d) => ({ ...d, open: false }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't delete task");
    }
  }

  if (tasks.isError) {
    return (
      <Card>
        <CardContent className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted-foreground">{tasks.error.message}</p>
          <Button variant="outline" size="sm" onClick={() => tasks.refetch()}>
            Try again
          </Button>
        </CardContent>
      </Card>
    );
  }
  if (!tasks.data) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-36 w-full rounded-2xl" />
        <Skeleton className="h-24 w-full rounded-2xl" />
      </div>
    );
  }
  if (tasks.data.length === 0) return <EmptyState status={status} scope={scope} />;

  const groups: Group[] =
    status === "open"
      ? groupOpenTasks(tasks.data, now)
      : [
          {
            key: "done",
            title: "Completed",
            tasks: [...tasks.data].sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? "")),
          },
        ];

  const rowProps = (task: TaskResponse) => ({
    task,
    now,
    showAssignee: scope === "all",
    onToggle: (completed: boolean) => setCompleted(task, completed),
    onEdit: () => setEditing((s) => ({ open: true, task, formKey: s.formKey + 1 })),
    onDelete: () => setDeleting({ open: true, task }),
  });

  return (
    <div className="flex flex-col gap-4">
      {groups.map((g) => (
        // Each group is a white panel, like the dashboard's.
        <section
          key={g.key}
          aria-labelledby={status === "open" ? `${headingId}-${g.key}` : undefined}
          className="flex flex-col gap-2 rounded-2xl border border-border/70 bg-card px-2 py-3 shadow-card sm:px-3 sm:py-4"
        >
          {status === "open" && (
            <h2
              id={`${headingId}-${g.key}`}
              className={cn("flex items-center gap-2 px-3 text-[15px] font-semibold", g.danger && "text-destructive")}
            >
              {g.title}
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
                  g.danger ? "bg-destructive-soft text-destructive" : "bg-primary-soft text-primary",
                )}
              >
                {g.tasks.length}
              </span>
            </h2>
          )}
          <ul className="flex flex-col gap-0.5" aria-label={status === "done" ? "Completed tasks" : undefined}>
            {g.tasks.map((t) => (
              <TaskRow key={t.id} {...rowProps(t)} />
            ))}
          </ul>
        </section>
      ))}

      <Dialog open={editing.open} onOpenChange={(open) => setEditing((s) => ({ ...s, open }))}>
        <DialogContent className="flex max-h-[calc(100svh-2rem)] flex-col gap-0 overflow-hidden rounded-2xl p-0 shadow-pop sm:max-w-lg">
          {editing.task && (
            <EditTaskForm
              key={editing.formKey}
              task={editing.task}
              onDone={() => setEditing((s) => ({ ...s, open: false }))}
            />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleting.open} onOpenChange={(open) => setDeleting((d) => ({ ...d, open }))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this task?</AlertDialogTitle>
            <AlertDialogDescription className="break-words">
              &ldquo;{deleting.task?.title}&rdquo; will be removed. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={(e) => {
                e.preventDefault();
                void deleteTask();
              }}
            >
              {remove.isPending ? "Deleting…" : "Delete task"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function TaskRow({
  task,
  now,
  showAssignee,
  onToggle,
  onEdit,
  onDelete,
}: {
  task: TaskResponse;
  now: number;
  showAssignee: boolean;
  onToggle: (completed: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const done = !!task.completedAt;
  const due = task.dueAt ? Date.parse(task.dueAt) : null;
  const overdue = !done && due !== null && due < now;
  const today = !done && due !== null && !overdue && due < startOfDay(now, 1);
  // Clicks on the checkbox, the lead link and the menu do their own thing, not open the task.
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <li
      tabIndex={0}
      aria-label={`Open task: ${task.title}`}
      onClick={onEdit}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onEdit();
        }
      }}
      className="group flex cursor-pointer items-center gap-3 rounded-xl px-3 py-3 transition-colors outline-none hover:bg-canvas focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <span onClick={stop} onKeyDown={stop} className="flex">
        <Checkbox
          className="size-5 rounded-full"
          checked={done}
          onCheckedChange={(c) => onToggle(c === true)}
          aria-label={done ? `Mark "${task.title}" as not done` : `Mark "${task.title}" as done`}
        />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className={cn("text-sm font-medium break-words", done && "text-muted-foreground line-through")}>{task.title}</span>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {task.dueAt && !done && (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium",
                overdue
                  ? "bg-destructive-soft text-destructive"
                  : today
                    ? "bg-primary-soft text-primary"
                    : "bg-muted/80 text-muted-foreground",
              )}
            >
              <CalendarClockIcon className="size-3.5" />
              {overdue ? "Overdue · " : ""}
              {formatDue(task.dueAt, now)}
            </span>
          )}
          {task.completedAt && (
            <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 font-medium text-success">
              <CheckCheckIcon className="size-3.5" />
              Done {formatDue(task.completedAt, now)}
            </span>
          )}
          {task.lead && (
            <Link
              href={`/app/leads/${task.lead.id}`}
              onClick={stop}
              className="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full border border-border/70 bg-card py-0.5 pr-2 pl-0.5 font-medium text-foreground hover:border-primary/40 hover:bg-primary-soft/50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[8px] font-semibold text-primary">
                {initialsOf(task.lead.name)}
              </span>
              <span className="truncate">{task.lead.name}</span>
            </Link>
          )}
          {showAssignee && task.assignee && <span className="truncate text-muted-foreground sm:hidden">{task.assignee.name}</span>}
        </div>
      </div>
      <UserAvatar user={task.assignee} className={cn("shrink-0", !showAssignee && "hidden sm:flex")} />
      <span onClick={stop} onKeyDown={stop} className="flex">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="icon-sm"
              variant="ghost"
              className="shrink-0 rounded-full opacity-60 group-hover:opacity-100"
              aria-label={`Actions for ${task.title}`}
            >
              <MoreHorizontalIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onEdit}>Edit</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onToggle(!done)}>{done ? "Mark as not done" : "Mark as done"}</DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={onDelete}>
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </span>
    </li>
  );
}

function EmptyState({ status, scope }: { status: Status; scope: Scope }) {
  const [title, text] =
    status === "done"
      ? ["No completed tasks yet", "Tasks you check off show up here."]
      : scope === "mine"
        ? ["You're all caught up", "Add a task above, or from a lead, to plan your next follow-up."]
        : ["No open tasks for the team", "Add a task above, or from a lead, to plan the next follow-up."];
  const Icon = status === "done" ? CheckCheckIcon : ListChecksIcon;
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed bg-card p-10 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-primary-soft">
        <Icon className="size-5 text-primary" />
      </span>
      <p className="font-medium">{title}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

function EditTaskForm({ task, onDone }: { task: TaskResponse; onDone: () => void }) {
  const { update } = useTaskMutations();
  const titleId = useId();
  const dueId = useId();
  const assigneeId = useId();
  const [title, setTitle] = useState(task.title);
  const [due, setDue] = useState(toLocalInput(task.dueAt));
  const [assignee, setAssignee] = useState<string | null>(task.assignee?.id ?? null);
  const leadFieldId = useId();
  const [lead, setLead] = useState<PickedLead | null>(
    task.lead ? { id: task.lead.id, name: task.lead.name, email: null, phone: null } : null,
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    try {
      await update.mutateAsync({
        id: task.id,
        title: trimmed,
        dueAt: fromLocalInput(due),
        assigneeId: assignee,
        leadId: lead?.id ?? null,
        previousLeadId: task.lead?.id ?? null,
      });
      toast.success("Task saved");
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save task");
    }
  }

  const done = !!task.completedAt;
  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      {/* Same pop-up layout as booking a meeting: icon header, scrolling body, grey footer. */}
      <div className="flex items-start gap-3 border-b border-border/70 py-4 pr-12 pl-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <ListChecksIcon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <DialogTitle className="text-base font-semibold">Edit task</DialogTitle>
          <DialogDescription className="truncate text-xs">{lead ? `For ${lead.name}` : "Not linked to a lead"}</DialogDescription>
          <span
            className={cn(
              "mt-1 inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
              done ? "bg-success-soft text-success" : "bg-primary-soft text-primary",
            )}
          >
            {done ? <CheckCheckIcon className="size-3.5" /> : <CalendarClockIcon className="size-3.5" />}
            {done ? "Done" : "Open"}
          </span>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
        <Field>
          <FieldLabel htmlFor={titleId}>Task</FieldLabel>
          <Input id={titleId} autoFocus value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field>
          <FieldLabel htmlFor={dueId}>Due</FieldLabel>
          <div className="flex gap-2">
            <Input id={dueId} type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className="min-w-0 flex-1" />
            {due && (
              <Button type="button" variant="ghost" onClick={() => setDue("")}>
                Clear
              </Button>
            )}
          </div>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={assigneeId}>Assigned to</FieldLabel>
            <MemberSelect id={assigneeId} value={assignee} onChange={setAssignee} />
          </Field>
          <Field>
            <FieldLabel htmlFor={leadFieldId}>Lead (client)</FieldLabel>
            <LeadPicker id={leadFieldId} value={lead} onChange={setLead} placeholder="Link a lead" clearable />
          </Field>
        </div>
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-border/70 bg-canvas/60 px-5 py-3.5">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={!title.trim() || update.isPending}>
          {update.isPending ? "Saving…" : "Save task"}
        </Button>
      </div>
    </form>
  );
}
