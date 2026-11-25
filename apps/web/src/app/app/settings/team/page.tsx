"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { createInvitationSchema, type AssignableRole, type MemberResponse } from "@wtflo/shared";
import { MailIcon, MoreHorizontalIcon, UserPlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { initials } from "@/components/app-sidebar";
import { TextField } from "@/components/form";
import { useIsAdmin, useWorkspaceContext } from "@/components/workspace-context";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  keys,
  useCreateInvitation,
  useInvitations,
  useMe,
  useMembers,
  useRemoveMember,
  useResendInvitation,
  useRevokeInvitation,
  useUpdateMemberRole,
} from "@/lib/queries";

const ROLE_HELP: Record<AssignableRole, string> = {
  ADMIN: "Can manage settings, integrations and the team",
  AGENT: "Can work leads, messages and bookings",
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export default function TeamPage() {
  const isAdmin = useIsAdmin();
  const [inviting, setInviting] = useState(false);

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <CardTitle>Team members</CardTitle>
            <CardDescription>People who can access this workspace.</CardDescription>
          </div>
          {isAdmin && (
            <Button size="sm" onClick={() => setInviting(true)}>
              <UserPlusIcon />
              Invite
            </Button>
          )}
        </CardHeader>
        <CardContent>
          <MembersTable />
        </CardContent>
      </Card>
      {isAdmin && <PendingInvitations />}
      <InviteDialog open={inviting} onOpenChange={setInviting} />
    </>
  );
}

function MembersTable() {
  const members = useMembers();
  const me = useMe();
  const isAdmin = useIsAdmin();
  const updateRole = useUpdateMemberRole();
  const [removing, setRemoving] = useState<MemberResponse | null>(null);

  if (!members.data) return <Skeleton className="h-32 w-full" />;

  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead className="w-40">Role</TableHead>
            <TableHead className="hidden w-32 sm:table-cell">Joined</TableHead>
            <TableHead className="w-10" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {members.data.map((m) => {
            const isSelf = m.userId === me.data?.id;
            const canEditRole = isAdmin && !isSelf && m.role !== "OWNER";
            const canRemove = m.role !== "OWNER" && (isSelf || isAdmin);
            return (
              <TableRow key={m.id}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <Avatar className="size-8">
                      <AvatarFallback className="text-xs">{initials(m.name)}</AvatarFallback>
                    </Avatar>
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate font-medium">
                        {m.name} {isSelf && <span className="font-normal text-muted-foreground">(you)</span>}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">{m.email}</span>
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  {canEditRole ? (
                    <Select
                      value={m.role}
                      onValueChange={(role) =>
                        updateRole.mutate(
                          { memberId: m.id, role: role as AssignableRole },
                          {
                            onSuccess: () => toast.success(`${m.name} is now ${role.toLowerCase()}`),
                            onError: (e) => toast.error(e.message),
                          },
                        )
                      }
                    >
                      <SelectTrigger size="sm" className="w-32">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ADMIN">Admin</SelectItem>
                        <SelectItem value="AGENT">Agent</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : (
                    <Badge variant={m.role === "OWNER" ? "default" : "secondary"} className="capitalize">
                      {m.role.toLowerCase()}
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="hidden text-sm text-muted-foreground sm:table-cell">
                  {formatDate(m.joinedAt)}
                </TableCell>
                <TableCell>
                  {canRemove && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="icon" variant="ghost" aria-label={`Actions for ${m.name}`}>
                          <MoreHorizontalIcon />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(m)}>
                          {isSelf ? "Leave workspace" : "Remove from workspace"}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <RemoveMemberDialog member={removing} isSelf={removing?.userId === me.data?.id} onClose={() => setRemoving(null)} />
    </>
  );
}

function RemoveMemberDialog({
  member,
  isSelf,
  onClose,
}: {
  member: MemberResponse | null;
  isSelf: boolean;
  onClose: () => void;
}) {
  const remove = useRemoveMember();
  const qc = useQueryClient();
  const router = useRouter();
  const { workspace } = useWorkspaceContext();

  async function confirm() {
    if (!member) return;
    try {
      await remove.mutateAsync(member.id);
      if (isSelf) {
        toast.success(`You left ${workspace?.name}`);
        onClose();
        // Refreshing "me" drops this workspace from the list; the provider falls back to another one.
        await qc.invalidateQueries({ queryKey: keys.me });
        router.replace("/app");
        return;
      }
      toast.success(`${member.name} was removed`);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't remove member");
    }
  }

  return (
    <Dialog open={!!member} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isSelf ? "Leave workspace?" : `Remove ${member?.name}?`}</DialogTitle>
          <DialogDescription>
            {isSelf
              ? `You'll lose access to ${workspace?.name}. An admin can invite you again.`
              : `${member?.name} will lose access to ${workspace?.name} immediately. Their leads stay in the workspace.`}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={confirm} disabled={remove.isPending}>
            {remove.isPending ? "Removing…" : isSelf ? "Leave" : "Remove"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PendingInvitations() {
  const invitations = useInvitations(true);
  const resend = useResendInvitation();
  const revoke = useRevokeInvitation();

  if (!invitations.data || invitations.data.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Pending invitations</CardTitle>
        <CardDescription>Invitations expire after 7 days.</CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Email</TableHead>
              <TableHead className="w-28">Role</TableHead>
              <TableHead className="hidden w-32 sm:table-cell">Expires</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {invitations.data.map((inv) => (
              <TableRow key={inv.id}>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <MailIcon className="size-4 text-muted-foreground" />
                    <span className="truncate">{inv.email}</span>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className="capitalize">
                    {inv.role.toLowerCase()}
                  </Badge>
                </TableCell>
                <TableCell className="hidden text-sm text-muted-foreground sm:table-cell">
                  {formatDate(inv.expiresAt)}
                </TableCell>
                <TableCell>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="icon" variant="ghost" aria-label={`Actions for ${inv.email}`}>
                        <MoreHorizontalIcon />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onSelect={() =>
                          resend.mutate(inv.id, {
                            onSuccess: () => toast.success(`Invitation re-sent to ${inv.email}`),
                            onError: (e) => toast.error(e.message),
                          })
                        }
                      >
                        Resend invitation
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() =>
                          revoke.mutate(inv.id, {
                            onSuccess: () => toast.success("Invitation revoked"),
                            onError: (e) => toast.error(e.message),
                          })
                        }
                      >
                        Revoke
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

type InviteValues = z.input<typeof createInvitationSchema>;

function InviteDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const create = useCreateInvitation();
  const form = useForm<InviteValues, unknown, z.output<typeof createInvitationSchema>>({
    resolver: zodResolver(createInvitationSchema),
    defaultValues: { email: "", role: "AGENT" },
  });

  // Closing the dialog (any way) clears what was typed.
  const handleOpenChange = (next: boolean) => {
    if (!next) form.reset({ email: "", role: "AGENT" });
    onOpenChange(next);
  };

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await create.mutateAsync(values);
      toast.success(`Invitation sent to ${values.email}`);
      handleOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't send invitation");
    }
  });

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
          <DialogHeader>
            <DialogTitle>Invite a teammate</DialogTitle>
            <DialogDescription>They&apos;ll get an email with a link to join this workspace.</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <TextField
              label="Email"
              type="email"
              autoFocus
              registration={form.register("email")}
              error={form.formState.errors.email}
            />
            <Field>
              <FieldLabel htmlFor="invite-role">Role</FieldLabel>
              <Controller
                control={form.control}
                name="role"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="invite-role" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(["AGENT", "ADMIN"] as const).map((r) => (
                        <SelectItem key={r} value={r}>
                          <span className="capitalize">{r.toLowerCase()}</span>
                          <span className="text-muted-foreground"> · {ROLE_HELP[r]}</span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? "Sending…" : "Send invitation"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
