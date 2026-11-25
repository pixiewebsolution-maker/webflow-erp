"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AssignableRole,
  ChangePasswordInput,
  CreateInvitationInput,
  InvitationResponse,
  MemberResponse,
  MeResponse,
  UpdateMeInput,
  UpdateWorkspaceInput,
  WorkspaceResponse,
} from "@wtflo/shared";
import { api } from "./api";
import { useWorkspaceId } from "@/components/workspace-context";

export const keys = {
  me: ["me"] as const,
  workspace: (id: string | null) => ["workspace", id] as const,
  members: (id: string | null) => ["members", id] as const,
  invitations: (id: string | null) => ["invitations", id] as const,
};

export function useMe() {
  return useQuery({ queryKey: keys.me, queryFn: () => api<MeResponse>("/me", { workspace: false }) });
}

export function useUpdateMe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateMeInput) =>
      api<MeResponse>("/me", { method: "PATCH", body: input, workspace: false }),
    onSuccess: (me) => qc.setQueryData(keys.me, me),
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (input: ChangePasswordInput) =>
      api("/me/password", { method: "POST", body: input, workspace: false }),
  });
}

export function useWorkspace() {
  const id = useWorkspaceId();
  return useQuery({
    queryKey: keys.workspace(id),
    queryFn: () => api<WorkspaceResponse>("/workspace"),
    enabled: !!id,
  });
}

export function useUpdateWorkspace() {
  const id = useWorkspaceId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateWorkspaceInput) =>
      api<WorkspaceResponse>("/workspace", { method: "PATCH", body: input }),
    onSuccess: (w) => {
      qc.setQueryData(keys.workspace(id), w);
      void qc.invalidateQueries({ queryKey: keys.me });
    },
  });
}

export function useCreateWorkspace() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      api<WorkspaceResponse>("/workspaces", { method: "POST", body: { name }, workspace: false }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.me }),
  });
}

export function useMembers() {
  const id = useWorkspaceId();
  return useQuery({
    queryKey: keys.members(id),
    queryFn: () => api<MemberResponse[]>("/members"),
    enabled: !!id,
  });
}

export function useUpdateMemberRole() {
  const id = useWorkspaceId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ memberId, role }: { memberId: string; role: AssignableRole }) =>
      api(`/members/${memberId}`, { method: "PATCH", body: { role } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.members(id) }),
  });
}

export function useRemoveMember() {
  const id = useWorkspaceId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (memberId: string) => api(`/members/${memberId}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.members(id) }),
  });
}

export function useInvitations(enabled: boolean) {
  const id = useWorkspaceId();
  return useQuery({
    queryKey: keys.invitations(id),
    queryFn: () => api<InvitationResponse[]>("/invitations"),
    enabled: !!id && enabled,
  });
}

export function useCreateInvitation() {
  const id = useWorkspaceId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateInvitationInput) =>
      api<InvitationResponse>("/invitations", { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.invitations(id) }),
  });
}

export function useResendInvitation() {
  const id = useWorkspaceId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (invitationId: string) =>
      api<InvitationResponse>(`/invitations/${invitationId}/resend`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.invitations(id) }),
  });
}

export function useRevokeInvitation() {
  const id = useWorkspaceId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (invitationId: string) => api(`/invitations/${invitationId}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.invitations(id) }),
  });
}
