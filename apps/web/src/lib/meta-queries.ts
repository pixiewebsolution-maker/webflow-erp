"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { MetaConnectionResponse, MetaFormResponse, UpdateMetaFormInput } from "@wtflo/shared";
import { useWorkspaceId } from "@/components/workspace-context";
import { api } from "./api";

export const metaKeys = {
  connection: (ws: string | null) => ["meta-connection", ws] as const,
};

/** The workspace's Facebook connection with Pages and lead forms. */
export function useMetaConnection() {
  const ws = useWorkspaceId();
  return useQuery({
    queryKey: metaKeys.connection(ws),
    queryFn: () => api<MetaConnectionResponse>("/integrations/meta"),
    enabled: !!ws,
  });
}

export function useMetaMutations() {
  const ws = useWorkspaceId();
  const qc = useQueryClient();
  const set = (data: MetaConnectionResponse) => qc.setQueryData(metaKeys.connection(ws), data);
  const refresh = () => qc.invalidateQueries({ queryKey: metaKeys.connection(ws) });

  return {
    /** Sends the browser to Facebook Login. */
    connect: useMutation({
      mutationFn: async () => {
        const { url } = await api<{ url: string }>("/integrations/meta/connect");
        window.location.href = url;
      },
    }),
    /** Reloads Pages (and their forms) from Facebook. */
    sync: useMutation({
      mutationFn: () => api<MetaConnectionResponse>("/integrations/meta/sync", { method: "POST" }),
      onSuccess: set,
    }),
    setSubscribed: useMutation({
      mutationFn: ({ pageId, subscribed }: { pageId: string; subscribed: boolean }) =>
        api<MetaConnectionResponse>(`/integrations/meta/pages/${pageId}`, { method: "PATCH", body: { subscribed } }),
      onSuccess: set,
    }),
    syncForms: useMutation({
      mutationFn: (pageId: string) =>
        api<MetaConnectionResponse>(`/integrations/meta/pages/${pageId}/sync-forms`, { method: "POST" }),
      onSuccess: set,
    }),
    updateForm: useMutation({
      mutationFn: ({ id, ...input }: UpdateMetaFormInput & { id: string }) =>
        api<MetaFormResponse>(`/integrations/meta/forms/${id}`, { method: "PATCH", body: input }),
      onSuccess: () => refresh(),
    }),
    /** Imports leads submitted in the last `days` days (runs in the background). */
    /** Imports past leads now; `queued` is how many new leads Facebook had (the worker saves them in seconds). */
    backfill: useMutation({
      mutationFn: ({ id, days }: { id: string; days: number }) =>
        api<{ queued: number }>(`/integrations/meta/forms/${id}/backfill`, { method: "POST", body: { days } }),
      onSuccess: ({ queued }) => {
        if (!queued) return;
        // Show the new leads as soon as the worker has saved them.
        for (const ms of [2000, 6000, 15000]) {
          setTimeout(() => {
            void qc.invalidateQueries({ queryKey: ["board"] });
            void qc.invalidateQueries({ queryKey: ["leads"] });
            void refresh();
          }, ms);
        }
      },
    }),
    disconnect: useMutation({
      mutationFn: () => api("/integrations/meta", { method: "DELETE" }),
      onSuccess: () => refresh(),
    }),
  };
}
