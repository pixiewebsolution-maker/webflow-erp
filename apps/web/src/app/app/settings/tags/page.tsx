"use client";

import { STAGE_COLORS, type TagResponse } from "@wtflo/shared";
import { CheckIcon, MoreHorizontalIcon, PlusIcon, TagIcon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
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
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldGroup, FieldLabel, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useTagMutations, useTags } from "@/lib/crm-queries";

type TagWithCount = TagResponse & { leadCount: number };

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

function leadsLabel(n: number) {
  return `${n} ${n === 1 ? "lead" : "leads"}`;
}

export default function TagsPage() {
  const tags = useTags();
  const isAdmin = useIsAdmin();
  const [dialog, setDialog] = useState<{ open: boolean; tag: TagWithCount | null; formKey: number }>({
    open: false,
    tag: null,
    formKey: 0,
  });
  const [deleting, setDeleting] = useState<{ open: boolean; tag: TagWithCount | null }>({ open: false, tag: null });

  const openDialog = (tag: TagWithCount | null) => setDialog((d) => ({ open: true, tag, formKey: d.formKey + 1 }));
  const closeDialog = () => setDialog((d) => ({ ...d, open: false }));
  // Sorted by name so a long list is easy to scan.
  const list = tags.data ? [...tags.data].sort((a, b) => a.name.localeCompare(b.name)) : undefined;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tags</CardTitle>
        <CardDescription>
          {isAdmin
            ? "Labels for grouping leads, like “Hot”, “Real estate” or “Referral”."
            : "Labels for grouping leads. Anyone can add tags; owners and admins can rename or delete them."}
        </CardDescription>
        <CardAction>
          <Button size="sm" onClick={() => openDialog(null)}>
            <PlusIcon />
            New tag
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {tags.isError ? (
          <p className="text-sm text-muted-foreground">{tags.error.message}</p>
        ) : !list ? (
          <Skeleton className="h-32 w-full" />
        ) : list.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed bg-canvas/50 p-8 text-center">
            <TagIcon className="size-6 text-muted-foreground" />
            <p className="font-medium">No tags yet</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              Create tags here, or right from a lead while you work.
            </p>
            <Button size="sm" variant="outline" className="mt-2" onClick={() => openDialog(null)}>
              <PlusIcon />
              Create a tag
            </Button>
          </div>
        ) : (
          <ul className="flex flex-col divide-y divide-border/70 rounded-xl border border-border/70">
            {list.map((t) => (
              <li key={t.id} className="flex items-center gap-3 px-3 py-2">
                <span
                  className="size-3 shrink-0 rounded-full ring-1 ring-foreground/10"
                  style={{ backgroundColor: t.color }}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{leadsLabel(t.leadCount)}</span>
                {isAdmin && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="icon-sm" variant="ghost" aria-label={`Actions for ${t.name}`}>
                        <MoreHorizontalIcon />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => openDialog(t)}>Rename or recolor</DropdownMenuItem>
                      <DropdownMenuItem variant="destructive" onSelect={() => setDeleting({ open: true, tag: t })}>
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <Dialog open={dialog.open} onOpenChange={(open) => (open ? undefined : closeDialog())}>
        <DialogContent>
          <TagForm key={dialog.formKey} tag={dialog.tag} nextColorIndex={list?.length ?? 0} onDone={closeDialog} />
        </DialogContent>
      </Dialog>

      <DeleteTagDialog
        tag={deleting.tag}
        open={deleting.open}
        onOpenChange={(open) => setDeleting((d) => ({ ...d, open }))}
      />
    </Card>
  );
}

function TagForm({ tag, nextColorIndex, onDone }: { tag: TagWithCount | null; nextColorIndex: number; onDone: () => void }) {
  const { create, update } = useTagMutations();
  const nameId = useId();
  const [name, setName] = useState(tag?.name ?? "");
  const [color, setColor] = useState<string>(tag?.color ?? STAGE_COLORS[nextColorIndex % STAGE_COLORS.length]);
  const pending = create.isPending || update.isPending;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      if (tag) {
        await update.mutateAsync({
          id: tag.id,
          ...(trimmed !== tag.name ? { name: trimmed } : {}),
          ...(color !== tag.color ? { color } : {}),
        });
        toast.success("Tag saved");
      } else {
        await create.mutateAsync({ name: trimmed, color });
        toast.success(`${trimmed} created`);
      }
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save tag");
    }
  }

  const unchanged = !!tag && name.trim() === tag.name && color === tag.color;

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <DialogHeader>
        <DialogTitle>{tag ? `Edit ${tag.name}` : "New tag"}</DialogTitle>
        <DialogDescription>
          {tag ? `Changes show on all ${leadsLabel(tag.leadCount)} with this tag.` : "You can add it to leads right away."}
        </DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={nameId}>Name</FieldLabel>
          <Input
            id={nameId}
            autoFocus
            value={name}
            maxLength={40}
            placeholder="e.g. Hot lead"
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field>
          <FieldTitle>Color</FieldTitle>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Color">
            {STAGE_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={c === color}
                aria-label={COLOR_NAMES[c] ?? c}
                onClick={() => setColor(c)}
                className="flex size-8 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                style={{ backgroundColor: c }}
              >
                {c === color && <CheckIcon className="size-4 text-white" />}
              </button>
            ))}
          </div>
        </Field>
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={!name.trim() || unchanged || pending}>
          {pending ? "Saving…" : tag ? "Save changes" : "Create tag"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function DeleteTagDialog({
  tag,
  open,
  onOpenChange,
}: {
  tag: TagWithCount | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { remove } = useTagMutations();

  async function confirm() {
    if (!tag) return;
    try {
      await remove.mutateAsync(tag.id);
      toast.success(`${tag.name} was deleted`);
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't delete tag");
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {tag?.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            {tag && tag.leadCount > 0
              ? `It will be removed from ${leadsLabel(tag.leadCount)}. The leads themselves stay. This can't be undone.`
              : "No leads use this tag. This can't be undone."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={remove.isPending}
            onClick={(e) => {
              e.preventDefault();
              void confirm();
            }}
          >
            {remove.isPending ? "Deleting…" : "Delete tag"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
