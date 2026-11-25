"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { createWorkspaceSchema, type CreateWorkspaceInput } from "@wtflo/shared";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { TextField } from "@/components/form";
import { useWorkspaceContext } from "@/components/workspace-context";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCreateWorkspace } from "@/lib/queries";

export function CreateWorkspaceDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const create = useCreateWorkspace();
  const { switchWorkspace } = useWorkspaceContext();
  const form = useForm<CreateWorkspaceInput>({
    resolver: zodResolver(createWorkspaceSchema),
    defaultValues: { name: "" },
  });

  // Closing the dialog (any way) clears what was typed.
  const handleOpenChange = (next: boolean) => {
    if (!next) form.reset({ name: "" });
    onOpenChange(next);
  };

  const onSubmit = form.handleSubmit(async ({ name }) => {
    try {
      const w = await create.mutateAsync(name);
      switchWorkspace(w.id);
      toast.success(`Created ${w.name}`);
      handleOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't create workspace");
    }
  });

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
          <DialogHeader>
            <DialogTitle>New workspace</DialogTitle>
            <DialogDescription>A separate space with its own leads, team and integrations.</DialogDescription>
          </DialogHeader>
          <TextField
            label="Workspace name"
            autoFocus
            registration={form.register("name")}
            error={form.formState.errors.name}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? "Creating…" : "Create workspace"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
