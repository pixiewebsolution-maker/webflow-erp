"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  ActivityResponse,
  BoardQuery,
  BoardResponse,
  BulkLeadsInput,
  CreateCustomFieldInput,
  CreateLeadInput,
  CreatePipelineInput,
  CreateTaskInput,
  CustomFieldResponse,
  ImportLeadsInput,
  LeadDetail,
  LeadImportResponse,
  LeadSummary,
  ListLeadsQuery,
  ListTasksQuery,
  MoveLeadInput,
  Paginated,
  PipelineResponse,
  ScoringRuleInput,
  ScoringRuleResponse,
  StageInput,
  TagInput,
  TagResponse,
  TaskResponse,
  UpdateCustomFieldInput,
  UpdateLeadInput,
  UpdatePipelineInput,
  UpdateScoringRuleInput,
  UpdateStageInput,
  UpdateTaskInput,
} from "@wtflo/shared";
import { useWorkspaceId } from "@/components/workspace-context";
import { api } from "./api";

type Params = Record<string, string | number | boolean | undefined | null>;

export function toQueryString(params: Params): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

/** Query keys. All start with a resource name and include the workspace id. */
export const crmKeys = {
  pipelines: (ws: string | null) => ["pipelines", ws] as const,
  board: (ws: string | null, pipelineId: string | null, filters?: Partial<BoardQuery>) =>
    ["board", ws, pipelineId, filters ?? {}] as const,
  leads: (ws: string | null, q?: Partial<ListLeadsQuery>) => ["leads", ws, q ?? {}] as const,
  lead: (ws: string | null, id: string | null) => ["lead", ws, id] as const,
  activities: (ws: string | null, id: string | null) => ["activities", ws, id] as const,
  tasks: (ws: string | null, q?: Partial<ListTasksQuery>) => ["tasks", ws, q ?? {}] as const,
  tags: (ws: string | null) => ["tags", ws] as const,
  fields: (ws: string | null) => ["custom-fields", ws] as const,
  rules: (ws: string | null) => ["scoring-rules", ws] as const,
  import: (ws: string | null, id: string | null) => ["import", ws, id] as const,
};

/** After any lead change: refresh board, lists and that lead. */
function useInvalidateLeads() {
  const qc = useQueryClient();
  return (leadId?: string) => {
    void qc.invalidateQueries({ queryKey: ["board"] });
    void qc.invalidateQueries({ queryKey: ["leads"] });
    void qc.invalidateQueries({ queryKey: ["pipelines"] });
    if (leadId) {
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "lead" && q.queryKey[2] === leadId });
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "activities" && q.queryKey[2] === leadId });
    }
  };
}

// ---------------------------------------------------------------- Pipelines

export function usePipelines() {
  const ws = useWorkspaceId();
  return useQuery({
    queryKey: crmKeys.pipelines(ws),
    queryFn: () => api<PipelineResponse[]>("/pipelines"),
    enabled: !!ws,
  });
}

export function useCreatePipeline() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreatePipelineInput) => api<PipelineResponse>("/pipelines", { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["pipelines"] }),
  });
}

export function useUpdatePipeline() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: UpdatePipelineInput & { id: string }) =>
      api<PipelineResponse>(`/pipelines/${id}`, { method: "PATCH", body: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["pipelines"] });
      void qc.invalidateQueries({ queryKey: ["board"] });
    },
  });
}

export function useDeletePipeline() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/pipelines/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["pipelines"] }),
  });
}

export function useStageMutations(pipelineId: string) {
  const qc = useQueryClient();
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["pipelines"] });
    void qc.invalidateQueries({ queryKey: ["board"] });
  };
  return {
    add: useMutation({
      mutationFn: (input: StageInput) => api(`/pipelines/${pipelineId}/stages`, { method: "POST", body: input }),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ stageId, ...input }: UpdateStageInput & { stageId: string }) =>
        api(`/pipelines/${pipelineId}/stages/${stageId}`, { method: "PATCH", body: input }),
      onSuccess: refresh,
    }),
    reorder: useMutation({
      mutationFn: (stageIds: string[]) =>
        api(`/pipelines/${pipelineId}/stages/order`, { method: "PATCH", body: { stageIds } }),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: ({ stageId, moveToStageId }: { stageId: string; moveToStageId?: string }) =>
        api(`/pipelines/${pipelineId}/stages/${stageId}`, {
          method: "DELETE",
          body: moveToStageId ? { moveToStageId } : {},
        }),
      onSuccess: refresh,
    }),
  };
}

// ---------------------------------------------------------------- Board & leads

export function useBoard(pipelineId: string | null, filters: Partial<BoardQuery>) {
  const ws = useWorkspaceId();
  return useQuery({
    queryKey: crmKeys.board(ws, pipelineId, filters),
    queryFn: () => api<BoardResponse>(`/pipelines/${pipelineId}/board${toQueryString(filters)}`),
    enabled: !!ws && !!pipelineId,
    placeholderData: keepPreviousData,
    // New leads (Meta, bookings, teammates) appear without a reload.
    refetchInterval: 15_000,
  });
}

export function useLeads(q: Partial<ListLeadsQuery>) {
  const ws = useWorkspaceId();
  return useQuery({
    queryKey: crmKeys.leads(ws, q),
    queryFn: () => api<Paginated<LeadSummary>>(`/leads${toQueryString(q)}`),
    enabled: !!ws,
    placeholderData: keepPreviousData,
    // New leads (Meta, bookings, teammates) appear without a reload, like the board.
    refetchInterval: 15_000,
  });
}

export function useLead(id: string | null) {
  const ws = useWorkspaceId();
  return useQuery({
    queryKey: crmKeys.lead(ws, id),
    queryFn: () => api<LeadDetail>(`/leads/${id}`),
    enabled: !!ws && !!id,
  });
}

export function useLeadActivities(id: string | null) {
  const ws = useWorkspaceId();
  return useQuery({
    queryKey: crmKeys.activities(ws, id),
    queryFn: () => api<ActivityResponse[]>(`/leads/${id}/activities`),
    enabled: !!ws && !!id,
  });
}

export function useCreateLead() {
  const invalidate = useInvalidateLeads();
  return useMutation({
    mutationFn: (input: CreateLeadInput) => api<LeadDetail>("/leads", { method: "POST", body: input }),
    onSuccess: () => invalidate(),
  });
}

export function useUpdateLead(id: string) {
  const ws = useWorkspaceId();
  const qc = useQueryClient();
  const invalidate = useInvalidateLeads();
  return useMutation({
    mutationFn: (input: UpdateLeadInput) => api<LeadDetail>(`/leads/${id}`, { method: "PATCH", body: input }),
    onSuccess: (lead) => {
      qc.setQueryData(crmKeys.lead(ws, id), lead);
      invalidate(id);
    },
  });
}

export function useSetLeadTags(id: string) {
  const ws = useWorkspaceId();
  const qc = useQueryClient();
  const invalidate = useInvalidateLeads();
  return useMutation({
    mutationFn: (tagIds: string[]) => api<LeadDetail>(`/leads/${id}/tags`, { method: "PUT", body: { tagIds } }),
    onSuccess: (lead) => {
      qc.setQueryData(crmKeys.lead(ws, id), lead);
      invalidate(id);
      void qc.invalidateQueries({ queryKey: ["tags"] });
    },
  });
}

export function useDeleteLead() {
  const invalidate = useInvalidateLeads();
  return useMutation({
    mutationFn: (id: string) => api(`/leads/${id}`, { method: "DELETE" }),
    onSuccess: () => invalidate(),
  });
}

/** Move without refetching the board immediately (the board updates itself optimistically). */
export function useMoveLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["moveLead"],
    mutationFn: ({ id, ...input }: MoveLeadInput & { id: string }) =>
      api<LeadSummary>(`/leads/${id}/move`, { method: "POST", body: input }),
    onSettled: (_d, _e, vars) => {
      // Refresh the board only after the last of several quick moves is saved. Refreshing after
      // each one lets an older answer briefly undo a newer move (cards jumping back).
      if (qc.isMutating({ mutationKey: ["moveLead"] }) <= 1) void qc.invalidateQueries({ queryKey: ["board"] });
      void qc.invalidateQueries({ queryKey: ["leads"] });
      void qc.invalidateQueries({ predicate: (q) => (q.queryKey[0] === "lead" || q.queryKey[0] === "activities") && q.queryKey[2] === vars.id });
    },
  });
}

export function useBulkLeads() {
  const invalidate = useInvalidateLeads();
  return useMutation({
    mutationFn: (input: BulkLeadsInput) => api<{ updated: number }>("/leads/bulk", { method: "POST", body: input }),
    onSuccess: () => invalidate(),
  });
}

export function useNoteMutations(leadId: string) {
  const qc = useQueryClient();
  const refresh = () =>
    qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "activities" && q.queryKey[2] === leadId });
  return {
    add: useMutation({
      mutationFn: (body: string) => api<ActivityResponse>(`/leads/${leadId}/notes`, { method: "POST", body: { body } }),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ noteId, body }: { noteId: string; body: string }) =>
        api<ActivityResponse>(`/leads/${leadId}/notes/${noteId}`, { method: "PATCH", body: { body } }),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (noteId: string) => api(`/leads/${leadId}/notes/${noteId}`, { method: "DELETE" }),
      onSuccess: refresh,
    }),
  };
}

// ---------------------------------------------------------------- Import / export

export function useStartImport() {
  return useMutation({
    mutationFn: (input: ImportLeadsInput) => api<LeadImportResponse>("/leads/import", { method: "POST", body: input }),
  });
}

export function useImportStatus(id: string | null) {
  const ws = useWorkspaceId();
  const qc = useQueryClient();
  return useQuery({
    queryKey: crmKeys.import(ws, id),
    queryFn: async () => {
      const status = await api<LeadImportResponse>(`/leads/imports/${id}`);
      if (status.status === "DONE" || status.status === "FAILED") {
        void qc.invalidateQueries({ queryKey: ["board"] });
        void qc.invalidateQueries({ queryKey: ["leads"] });
        void qc.invalidateQueries({ queryKey: ["tags"] });
      }
      return status;
    },
    enabled: !!ws && !!id,
    refetchInterval: (q) => (q.state.data?.status === "DONE" || q.state.data?.status === "FAILED" ? false : 1000),
  });
}

/** Downloads the CSV export for the given filters. */
export async function downloadLeadsCsv(filters: Partial<ListLeadsQuery>, workspaceId: string) {
  const res = await fetch(`/api/v1/leads/export${toQueryString(filters)}`, {
    headers: { "x-workspace-id": workspaceId },
    credentials: "same-origin",
  });
  if (!res.ok) throw new Error(res.status === 429 ? "Too many exports. Try again in a minute." : "Export failed");
  const blob = await res.blob();
  const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "leads.csv";
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------- Tasks

export function useTasks(q: Partial<ListTasksQuery>) {
  const ws = useWorkspaceId();
  return useQuery({
    queryKey: crmKeys.tasks(ws, q),
    queryFn: () => api<TaskResponse[]>(`/tasks${toQueryString(q)}`),
    enabled: !!ws,
  });
}

export function useTaskMutations() {
  const qc = useQueryClient();
  const refresh = (leadId?: string | null) => {
    void qc.invalidateQueries({ queryKey: ["tasks"] });
    if (leadId) {
      void qc.invalidateQueries({ predicate: (q) => (q.queryKey[0] === "lead" || q.queryKey[0] === "activities") && q.queryKey[2] === leadId });
    }
  };
  return {
    create: useMutation({
      mutationFn: (input: CreateTaskInput) => api<TaskResponse>("/tasks", { method: "POST", body: input }),
      onSuccess: (t) => refresh(t.lead?.id),
    }),
    update: useMutation({
      // previousLeadId: when the task moves to another lead, the old lead's view refreshes too.
      mutationFn: ({ id, ...input }: UpdateTaskInput & { id: string; previousLeadId?: string | null }) =>
        // previousLeadId is only for refreshing; undefined keeps it out of the request body.
        api<TaskResponse>(`/tasks/${id}`, { method: "PATCH", body: { ...input, previousLeadId: undefined } }),
      onSuccess: (t, vars) => {
        refresh(t.lead?.id);
        if (vars.previousLeadId && vars.previousLeadId !== t.lead?.id) refresh(vars.previousLeadId);
      },
    }),
    remove: useMutation({
      mutationFn: ({ id }: { id: string; leadId?: string | null }) => api(`/tasks/${id}`, { method: "DELETE" }),
      onSuccess: (_d, vars) => refresh(vars.leadId),
    }),
  };
}

// ---------------------------------------------------------------- Tags, fields, scoring

export function useTags() {
  const ws = useWorkspaceId();
  return useQuery({
    queryKey: crmKeys.tags(ws),
    queryFn: () => api<(TagResponse & { leadCount: number })[]>("/tags"),
    enabled: !!ws,
  });
}

export function useTagMutations() {
  const qc = useQueryClient();
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["tags"] });
    void qc.invalidateQueries({ queryKey: ["board"] });
    void qc.invalidateQueries({ queryKey: ["leads"] });
  };
  return {
    create: useMutation({
      mutationFn: (input: TagInput) => api<TagResponse>("/tags", { method: "POST", body: input }),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, ...input }: Partial<TagInput> & { id: string }) =>
        api<TagResponse>(`/tags/${id}`, { method: "PATCH", body: input }),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => api(`/tags/${id}`, { method: "DELETE" }),
      onSuccess: refresh,
    }),
  };
}

export function useCustomFields() {
  const ws = useWorkspaceId();
  return useQuery({
    queryKey: crmKeys.fields(ws),
    queryFn: () => api<CustomFieldResponse[]>("/custom-fields"),
    enabled: !!ws,
  });
}

export function useCustomFieldMutations() {
  const qc = useQueryClient();
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["custom-fields"] });
    void qc.invalidateQueries({ queryKey: ["lead"] });
  };
  return {
    create: useMutation({
      mutationFn: (input: CreateCustomFieldInput) =>
        api<CustomFieldResponse>("/custom-fields", { method: "POST", body: input }),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, ...input }: UpdateCustomFieldInput & { id: string }) =>
        api<CustomFieldResponse>(`/custom-fields/${id}`, { method: "PATCH", body: input }),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => api(`/custom-fields/${id}`, { method: "DELETE" }),
      onSuccess: refresh,
    }),
  };
}

export function useScoringRules() {
  const ws = useWorkspaceId();
  return useQuery({
    queryKey: crmKeys.rules(ws),
    queryFn: () => api<ScoringRuleResponse[]>("/scoring-rules"),
    enabled: !!ws,
  });
}

export function useScoringRuleMutations() {
  const qc = useQueryClient();
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["scoring-rules"] });
    // Scores are recalculated in the background; refresh lead views shortly after.
    setTimeout(() => {
      void qc.invalidateQueries({ queryKey: ["board"] });
      void qc.invalidateQueries({ queryKey: ["leads"] });
      void qc.invalidateQueries({ queryKey: ["lead"] });
    }, 1500);
  };
  return {
    create: useMutation({
      mutationFn: (input: ScoringRuleInput) =>
        api<ScoringRuleResponse>("/scoring-rules", { method: "POST", body: input }),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, ...input }: UpdateScoringRuleInput & { id: string }) =>
        api<ScoringRuleResponse>(`/scoring-rules/${id}`, { method: "PATCH", body: input }),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => api(`/scoring-rules/${id}`, { method: "DELETE" }),
      onSuccess: refresh,
    }),
  };
}
