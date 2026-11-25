"use client";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useQueryClient } from "@tanstack/react-query";
import {
  CAPI_EVENT_NAMES,
  STAGE_COLORS,
  STAGE_KINDS,
  type PipelineResponse,
  type StageKind,
  type StageResponse,
  type UpdatePipelineInput,
  type UpdateStageInput,
} from "@wtflo/shared";
import { CheckIcon, GripVerticalIcon, KanbanSquareIcon, PlusIcon, StarIcon, Trash2Icon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { StageDot } from "@/components/crm/bits";
import { useIsAdmin, useWorkspaceId } from "@/components/workspace-context";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  crmKeys,
  useCreatePipeline,
  useDeletePipeline,
  usePipelines,
  useStageMutations,
  useUpdatePipeline,
} from "@/lib/crm-queries";
import { useMembers } from "@/lib/queries";
import { cn } from "@/lib/utils";

const KIND_LABELS: Record<StageKind, string> = { OPEN: "Open", WON: "Won", LOST: "Lost" };
const COLOR_NAMES: Record<string, string> = {
  "#64748b": "Slate",
  "#3b82f6": "Blue",
  "#8b5cf6": "Violet",
  "#ec4899": "Pink",
  "#f59e0b": "Amber",
  "#10b981": "Emerald",
  "#ef4444": "Red",
  "#06b6d4": "Cyan",
};
const NO_EVENT = "__none__";
const MAX_STAGES = 30;

function errorText(e: unknown, fallback: string) {
  return e instanceof Error ? e.message : fallback;
}

/** Optimistically edit the cached pipeline list (the mutation hooks refetch afterwards). */
function usePatchPipelines() {
  const qc = useQueryClient();
  const ws = useWorkspaceId();
  return {
    patch: (pipelineId: string, fn: (p: PipelineResponse) => PipelineResponse) =>
      qc.setQueryData<PipelineResponse[]>(crmKeys.pipelines(ws), (old) =>
        old?.map((p) => (p.id === pipelineId ? fn(p) : p)),
      ),
    /** Undo optimistic changes after a failed save. */
    reset: () => qc.invalidateQueries({ queryKey: ["pipelines"] }),
  };
}

export default function PipelinesSettingsPage() {
  const pipelines = usePipelines();
  const isAdmin = useIsAdmin();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  if (pipelines.isError) {
    return (
      <Card>
        <CardContent className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted-foreground">{pipelines.error.message}</p>
          <Button variant="outline" size="sm" onClick={() => pipelines.refetch()}>
            Try again
          </Button>
        </CardContent>
      </Card>
    );
  }
  if (!pipelines.data) return <Skeleton className="h-96 w-full rounded-xl" />;

  const list = pipelines.data;
  const selected = list.find((p) => p.id === selectedId) ?? list.find((p) => p.isDefault) ?? list[0];

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Pipelines</CardTitle>
          <CardDescription>
            {isAdmin
              ? "Each pipeline is a board with its own stages. Pick one to edit it."
              : "Only owners and admins can change pipelines."}
          </CardDescription>
          {isAdmin && (
            <CardAction>
              <Button size="sm" onClick={() => setCreating(true)}>
                <PlusIcon />
                New pipeline
              </Button>
            </CardAction>
          )}
        </CardHeader>
        <CardContent>
          {list.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed bg-canvas/50 p-8 text-center">
              <KanbanSquareIcon className="size-6 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">No pipelines yet.</p>
            </div>
          ) : (
            <ul className="flex flex-col divide-y divide-border/70 rounded-xl border border-border/70">
              {list.map((p) => {
                const active = p.id === selected?.id;
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedId(p.id)}
                      className={cn(
                        "flex w-full min-w-0 items-center gap-3 px-3 py-2.5 text-left text-sm transition-colors outline-none first:rounded-t-lg last:rounded-b-lg hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset",
                        active && "bg-muted",
                      )}
                    >
                      <span className="flex shrink-0 -space-x-0.5" aria-hidden>
                        {p.stages.slice(0, 5).map((s) => (
                          <StageDot key={s.id} color={s.color} className="ring-2 ring-background" />
                        ))}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                      {p.isDefault && <Badge variant="secondary">Default</Badge>}
                      <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
                        {p.stages.length} stages · {p.leadCount} {p.leadCount === 1 ? "lead" : "leads"}
                      </span>
                      <CheckIcon className={cn("size-4 shrink-0", active ? "opacity-100" : "opacity-0")} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {selected && <PipelineEditor key={selected.id} pipeline={selected} onDeleted={() => setSelectedId(null)} />}

      <NewPipelineDialog open={creating} onOpenChange={setCreating} onCreated={(p) => setSelectedId(p.id)} />
    </>
  );
}

// ---------------------------------------------------------------- Editor

function PipelineEditor({ pipeline, onDeleted }: { pipeline: PipelineResponse; onDeleted: () => void }) {
  return (
    <>
      <PipelineDetailsCard pipeline={pipeline} onDeleted={onDeleted} />
      <StagesCard pipeline={pipeline} />
      <AssignmentCard pipeline={pipeline} />
    </>
  );
}

function PipelineDetailsCard({ pipeline, onDeleted }: { pipeline: PipelineResponse; onDeleted: () => void }) {
  const isAdmin = useIsAdmin();
  const update = useUpdatePipeline();
  const remove = useDeletePipeline();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const deleteBlocker = pipeline.isDefault
    ? "The default pipeline can't be deleted. Make another pipeline the default first."
    : pipeline.leadCount > 0
      ? `Move or delete its ${pipeline.leadCount} ${pipeline.leadCount === 1 ? "lead" : "leads"} before deleting this pipeline.`
      : null;

  function makeDefault() {
    update.mutate(
      { id: pipeline.id, isDefault: true },
      {
        onSuccess: () => toast.success(`${pipeline.name} is now the default pipeline`),
        onError: (e) => toast.error(e.message),
      },
    );
  }

  async function deletePipeline() {
    try {
      await remove.mutateAsync(pipeline.id);
      toast.success(`${pipeline.name} was deleted`);
      setConfirmDelete(false);
      onDeleted();
    } catch (e) {
      toast.error(errorText(e, "Couldn't delete pipeline"));
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span className="truncate">{pipeline.name}</span>
          {pipeline.isDefault && <Badge variant="secondary">Default</Badge>}
        </CardTitle>
        <CardDescription>
          {pipeline.stages.length} stages · {pipeline.leadCount} {pipeline.leadCount === 1 ? "lead" : "leads"}
        </CardDescription>
      </CardHeader>
      {isAdmin && (
        <CardContent className="flex flex-col gap-5">
          <PipelineNameForm key={`${pipeline.id}:${pipeline.name}`} pipeline={pipeline} />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
            <div className="flex flex-col gap-1.5">
              <Button
                variant="outline"
                size="sm"
                className="w-fit"
                disabled={pipeline.isDefault || update.isPending}
                onClick={makeDefault}
              >
                <StarIcon />
                {pipeline.isDefault ? "Default pipeline" : "Make default"}
              </Button>
              <p className="text-xs text-muted-foreground">New leads go here when no pipeline is chosen.</p>
            </div>
            <div className="flex flex-col gap-1.5 sm:ml-auto sm:items-end">
              <Button
                variant="destructive"
                size="sm"
                className="w-fit"
                disabled={!!deleteBlocker}
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2Icon />
                Delete pipeline
              </Button>
              {deleteBlocker && <p className="text-xs text-muted-foreground sm:max-w-64 sm:text-right">{deleteBlocker}</p>}
            </div>
          </div>
        </CardContent>
      )}

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {pipeline.name}?</AlertDialogTitle>
            <AlertDialogDescription>The pipeline and its stages are removed. This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={(e) => {
                e.preventDefault(); // keep the dialog open until the request finishes
                void deletePipeline();
              }}
            >
              {remove.isPending ? "Deleting…" : "Delete pipeline"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

function PipelineNameForm({ pipeline }: { pipeline: PipelineResponse }) {
  const update = useUpdatePipeline();
  const id = useId();
  const [name, setName] = useState(pipeline.name);
  const trimmed = name.trim();
  const dirty = trimmed !== pipeline.name;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!trimmed || !dirty) return;
    update.mutate(
      { id: pipeline.id, name: trimmed },
      { onSuccess: () => toast.success("Pipeline renamed"), onError: (err) => toast.error(err.message) },
    );
  }

  return (
    <form onSubmit={submit}>
      <Field>
        <FieldLabel htmlFor={id}>Name</FieldLabel>
        <div className="flex gap-2">
          <Input id={id} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className="min-w-0 flex-1" />
          <Button type="submit" variant="outline" disabled={!trimmed || !dirty || update.isPending}>
            {update.isPending ? "Saving…" : "Save"}
          </Button>
        </div>
      </Field>
    </form>
  );
}

// ---------------------------------------------------------------- Stages

function StagesCard({ pipeline }: { pipeline: PipelineResponse }) {
  const isAdmin = useIsAdmin();
  const { update, reorder, remove } = useStageMutations(pipeline.id);
  const { patch, reset } = usePatchPipelines();
  const dndId = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const [deleteState, setDeleteState] = useState<{ open: boolean; stage: StageResponse | null }>({
    open: false,
    stage: null,
  });
  const stages = pipeline.stages;

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = stages.findIndex((s) => s.id === active.id);
    const to = stages.findIndex((s) => s.id === over.id);
    if (from < 0 || to < 0) return;
    const next = arrayMove(stages, from, to).map((s, i) => ({ ...s, position: i }));
    patch(pipeline.id, (p) => ({ ...p, stages: next }));
    reorder.mutate(
      next.map((s) => s.id),
      {
        onError: (e) => {
          toast.error(e.message);
          void reset();
        },
      },
    );
  }

  function saveStage(stage: StageResponse, input: UpdateStageInput, successMessage?: string) {
    patch(pipeline.id, (p) => ({
      ...p,
      stages: p.stages.map((s) => (s.id === stage.id ? ({ ...s, ...input } as StageResponse) : s)),
    }));
    update.mutate(
      { stageId: stage.id, ...input },
      {
        onSuccess: () => successMessage && toast.success(successMessage),
        onError: (e) => {
          toast.error(e.message);
          void reset();
        },
      },
    );
  }

  async function deleteStage(stage: StageResponse, moveToStageId: string | undefined) {
    try {
      await remove.mutateAsync({ stageId: stage.id, moveToStageId });
      toast.success(`${stage.name} was deleted`);
      setDeleteState((d) => ({ ...d, open: false }));
    } catch (e) {
      toast.error(errorText(e, "Couldn't delete stage"));
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Stages</CardTitle>
        <CardDescription>
          {isAdmin
            ? "Drag to reorder. Won and Lost stages close a deal. The Meta event is sent to Meta when a lead reaches the stage (after you connect Meta)."
            : "The columns of this pipeline, in order."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={stages.map((s) => s.id)} strategy={verticalListSortingStrategy}>
            <ul className="flex flex-col gap-2">
              {stages.map((stage) => (
                <StageRow
                  key={stage.id}
                  stage={stage}
                  readOnly={!isAdmin}
                  canDelete={stages.length > 1}
                  onSave={(input, msg) => saveStage(stage, input, msg)}
                  onDelete={() => setDeleteState({ open: true, stage })}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
        {isAdmin && stages.length < MAX_STAGES && <AddStageForm pipeline={pipeline} />}
      </CardContent>

      <Dialog open={deleteState.open} onOpenChange={(open) => setDeleteState((d) => ({ ...d, open }))}>
        <DialogContent>
          {deleteState.stage && (
            <DeleteStageForm
              key={deleteState.stage.id}
              stage={deleteState.stage}
              otherStages={stages.filter((s) => s.id !== deleteState.stage?.id)}
              pending={remove.isPending}
              onCancel={() => setDeleteState((d) => ({ ...d, open: false }))}
              onConfirm={(moveTo) => deleteState.stage && deleteStage(deleteState.stage, moveTo)}
            />
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function StageRow({
  stage,
  readOnly,
  canDelete,
  onSave,
  onDelete,
}: {
  stage: StageResponse;
  readOnly: boolean;
  canDelete: boolean;
  onSave: (input: UpdateStageInput, successMessage?: string) => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: stage.id,
    disabled: readOnly,
  });

  if (readOnly) {
    return (
      <li className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm">
        <StageDot color={stage.color} className="size-2.5" />
        <span className="min-w-0 flex-1 truncate font-medium">{stage.name}</span>
        {stage.kind !== "OPEN" && <Badge variant="outline">{KIND_LABELS[stage.kind]}</Badge>}
        {stage.capiEventName && <Badge variant="secondary">Meta: {stage.capiEventName}</Badge>}
      </li>
    );
  }

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2",
        isDragging && "relative z-10 shadow-lg ring-1 ring-ring/30",
      )}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Reorder ${stage.name}`}
        className="flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 active:cursor-grabbing"
      >
        <GripVerticalIcon className="size-4" />
      </button>
      <ColorPicker
        value={stage.color}
        label={`Color for ${stage.name}`}
        onChange={(color) => onSave({ color })}
      />
      <StageNameInput
        key={`${stage.id}:${stage.name}`}
        name={stage.name}
        onSave={(name) => onSave({ name }, "Stage renamed")}
      />
      {/* On phones the selects drop to their own line below the name. */}
      <div className="order-last flex w-full gap-2 sm:order-none sm:w-auto">
        <Select value={stage.kind} onValueChange={(kind) => onSave({ kind: kind as StageKind })}>
          <SelectTrigger size="sm" className="w-24 shrink-0" aria-label={`Kind of ${stage.name}`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STAGE_KINDS.map((k) => (
              <SelectItem key={k} value={k}>
                {KIND_LABELS[k]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={stage.capiEventName ?? NO_EVENT}
          onValueChange={(v) =>
            onSave({ capiEventName: v === NO_EVENT ? null : (v as (typeof CAPI_EVENT_NAMES)[number]) })
          }
        >
          <SelectTrigger
            size="sm"
            className="min-w-0 flex-1 sm:w-40 sm:flex-none"
            aria-label={`Meta event for ${stage.name}`}
            title="Sent to Meta when a lead reaches this stage (after you connect Meta)"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_EVENT}>No Meta event</SelectItem>
            {CAPI_EVENT_NAMES.map((ev) => (
              <SelectItem key={ev} value={ev}>
                Meta: {ev}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="shrink-0 text-muted-foreground hover:text-destructive"
        aria-label={`Delete ${stage.name}`}
        title={canDelete ? undefined : "A pipeline needs at least one stage"}
        disabled={!canDelete}
        onClick={onDelete}
      >
        <Trash2Icon />
      </Button>
    </li>
  );
}

/** Inline name editor: saves on Enter or blur, Escape cancels. */
function StageNameInput({ name, onSave }: { name: string; onSave: (name: string) => void }) {
  const [value, setValue] = useState(name);

  function commit() {
    const trimmed = value.trim();
    if (!trimmed) setValue(name);
    else if (trimmed !== name) onSave(trimmed);
  }

  return (
    <Input
      value={value}
      maxLength={60}
      aria-label="Stage name"
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          setValue(name);
          // Blur after the reset so commit() sees the original name.
          const el = e.currentTarget;
          requestAnimationFrame(() => el.blur());
        }
      }}
      className="h-7 min-w-24 flex-1 border-transparent bg-transparent px-2 shadow-none hover:border-input focus-visible:border-ring dark:bg-transparent"
    />
  );
}

function ColorPicker({ value, label, onChange }: { value: string; label: string; onChange: (color: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className="flex size-7 shrink-0 items-center justify-center rounded-md outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <span className="size-4 rounded-full ring-1 ring-foreground/10" style={{ backgroundColor: value }} />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto" align="start">
        <div className="grid grid-cols-4 gap-1.5" role="group" aria-label={label}>
          {STAGE_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={COLOR_NAMES[c] ?? c}
              aria-pressed={c === value}
              onClick={() => {
                onChange(c);
                setOpen(false);
              }}
              className="flex size-8 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              style={{ backgroundColor: c }}
            >
              {c === value && <CheckIcon className="size-4 text-white" />}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function AddStageForm({ pipeline }: { pipeline: PipelineResponse }) {
  const { add } = useStageMutations(pipeline.id);
  const [name, setName] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      await add.mutateAsync({ name: trimmed, color: STAGE_COLORS[pipeline.stages.length % STAGE_COLORS.length] });
      setName("");
      toast.success(`${trimmed} added`);
    } catch (err) {
      toast.error(errorText(err, "Couldn't add stage"));
    }
  }

  return (
    <form onSubmit={submit} className="flex gap-2">
      <Input
        value={name}
        maxLength={60}
        placeholder="New stage name"
        aria-label="New stage name"
        onChange={(e) => setName(e.target.value)}
        className="min-w-0 flex-1"
      />
      <Button type="submit" variant="outline" disabled={!name.trim() || add.isPending}>
        <PlusIcon />
        Add stage
      </Button>
    </form>
  );
}

function DeleteStageForm({
  stage,
  otherStages,
  pending,
  onCancel,
  onConfirm,
}: {
  stage: StageResponse;
  otherStages: StageResponse[];
  pending: boolean;
  onCancel: () => void;
  onConfirm: (moveToStageId: string | undefined) => void;
}) {
  const selectId = useId();
  // Suggest a stage of the same kind, so open leads stay open (and won stay won).
  const [moveTo, setMoveTo] = useState<string | undefined>(
    (otherStages.find((s) => s.kind === stage.kind) ?? otherStages[0])?.id,
  );

  return (
    <div className="flex flex-col gap-6">
      <DialogHeader>
        <DialogTitle>Delete {stage.name}?</DialogTitle>
        <DialogDescription>
          Any leads in this stage are moved to the stage you pick below. This can&apos;t be undone.
        </DialogDescription>
      </DialogHeader>
      <Field>
        <FieldLabel htmlFor={selectId}>Move its leads to</FieldLabel>
        <Select value={moveTo} onValueChange={setMoveTo}>
          <SelectTrigger id={selectId} className="w-full">
            <SelectValue placeholder="Choose a stage" />
          </SelectTrigger>
          <SelectContent>
            {otherStages.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                <StageDot color={s.color} />
                {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="destructive" disabled={pending || !moveTo} onClick={() => onConfirm(moveTo)}>
          {pending ? "Deleting…" : "Delete stage"}
        </Button>
      </DialogFooter>
    </div>
  );
}

// ---------------------------------------------------------------- Assignment

function AssignmentCard({ pipeline }: { pipeline: PipelineResponse }) {
  const isAdmin = useIsAdmin();
  const members = useMembers();
  const update = useUpdatePipeline();
  const { patch, reset } = usePatchPipelines();
  const switchId = useId();
  const checkboxIdPrefix = useId();
  const on = pipeline.assignmentMode === "ROUND_ROBIN";
  const selected = new Set(pipeline.assigneeIds);

  function save(input: UpdatePipelineInput, successMessage?: string) {
    patch(pipeline.id, (p) => ({ ...p, ...input }) as PipelineResponse);
    update.mutate(
      { id: pipeline.id, ...input },
      {
        onSuccess: () => successMessage && toast.success(successMessage),
        onError: (e) => {
          toast.error(e.message);
          void reset();
        },
      },
    );
  }

  function toggleMode(checked: boolean) {
    if (!checked) return save({ assignmentMode: "NONE" }, "Round-robin turned off");
    // Turning it on with nobody picked: start with the whole team.
    const assigneeIds = pipeline.assigneeIds.length ? undefined : members.data?.map((m) => m.userId);
    save({ assignmentMode: "ROUND_ROBIN", ...(assigneeIds ? { assigneeIds } : {}) }, "Round-robin turned on");
  }

  function toggleMember(userId: string, checked: boolean) {
    const next = new Set(selected);
    if (checked) next.add(userId);
    else next.delete(userId);
    save({ assigneeIds: [...next] });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Lead assignment</CardTitle>
        <CardDescription>Decide who gets new leads that arrive in this pipeline.</CardDescription>
      </CardHeader>
      <CardContent>
        <FieldGroup>
          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor={switchId}>Round-robin assignment</FieldLabel>
              <FieldDescription>New leads are shared out in turn between the people you pick.</FieldDescription>
            </FieldContent>
            <Switch id={switchId} checked={on} disabled={!isAdmin} onCheckedChange={toggleMode} />
          </Field>
          {on && (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">Share leads between</p>
              {!members.data ? (
                <Skeleton className="h-20 w-full" />
              ) : (
                <ul className="flex flex-col divide-y divide-border/70 rounded-xl border border-border/70">
                  {members.data.map((m) => {
                    const id = `${checkboxIdPrefix}-${m.userId}`;
                    return (
                      <li key={m.userId} className="flex items-center gap-3 px-3 py-2">
                        <Checkbox
                          id={id}
                          checked={selected.has(m.userId)}
                          disabled={!isAdmin}
                          onCheckedChange={(c) => toggleMember(m.userId, c === true)}
                        />
                        <label htmlFor={id} className="flex min-w-0 flex-1 flex-col text-sm">
                          <span className="truncate font-medium">{m.name}</span>
                          <span className="truncate text-xs text-muted-foreground">{m.email}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
              {pipeline.assigneeIds.length === 0 && (
                <p className="text-sm text-amber-700 dark:text-amber-400">
                  Nobody is selected, so new leads stay unassigned.
                </p>
              )}
            </div>
          )}
        </FieldGroup>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------- New pipeline

function NewPipelineDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (p: PipelineResponse) => void;
}) {
  const create = useCreatePipeline();
  const nameId = useId();
  const defaultsId = useId();
  const [name, setName] = useState("");
  const [useDefaults, setUseDefaults] = useState(true);

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setName("");
      setUseDefaults(true);
    }
    onOpenChange(next);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      // Omitting `stages` makes the API create the standard sales stages.
      const created = await create.mutateAsync({
        name: trimmed,
        stages: useDefaults ? undefined : [{ name: "New", kind: "OPEN", color: STAGE_COLORS[1] }],
      });
      toast.success(`${created.name} created`);
      onCreated(created);
      handleOpenChange(false);
    } catch (err) {
      toast.error(errorText(err, "Couldn't create pipeline"));
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-6">
          <DialogHeader>
            <DialogTitle>New pipeline</DialogTitle>
            <DialogDescription>For example a separate pipeline per service or per client.</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={nameId}>Name</FieldLabel>
              <Input
                id={nameId}
                autoFocus
                value={name}
                maxLength={60}
                placeholder="e.g. SEO retainers"
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field orientation="horizontal">
              <Checkbox id={defaultsId} checked={useDefaults} onCheckedChange={(c) => setUseDefaults(c === true)} />
              <FieldContent>
                <FieldLabel htmlFor={defaultsId}>Start with the standard stages</FieldLabel>
                <FieldDescription>Uncheck to start with a single &ldquo;New&rdquo; stage. You can edit stages later.</FieldDescription>
              </FieldContent>
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim() || create.isPending}>
              {create.isPending ? "Creating…" : "Create pipeline"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
