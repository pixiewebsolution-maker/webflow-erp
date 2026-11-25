"use client";

import { useQueryClient } from "@tanstack/react-query";
import type { WorkspaceSummary } from "@wtflo/shared";
import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from "react";
import { setActiveWorkspaceId } from "@/lib/api";

export const WORKSPACE_STORAGE_KEY = "wtflo.workspace";

// The chosen workspace id lives in localStorage (remembered per browser), read via useSyncExternalStore.
const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

function readStored(): string | null {
  try {
    return localStorage.getItem(WORKSPACE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function rememberWorkspace(id: string) {
  try {
    localStorage.setItem(WORKSPACE_STORAGE_KEY, id);
  } catch {
    // Storage blocked (private mode): the choice just won't be remembered.
  }
  listeners.forEach((l) => l());
}

type WorkspaceContextValue = {
  workspace: WorkspaceSummary | null;
  workspaces: WorkspaceSummary[];
  switchWorkspace: (id: string) => void;
};

const WorkspaceContext = createContext<WorkspaceContextValue>({
  workspace: null,
  workspaces: [],
  switchWorkspace: () => undefined,
});

/** Picks the active workspace and points API calls at it. */
export function WorkspaceProvider({
  workspaces,
  children,
}: {
  workspaces: WorkspaceSummary[];
  children: React.ReactNode;
}) {
  const qc = useQueryClient();
  const storedId = useSyncExternalStore(subscribe, readStored, () => null);
  const workspace = workspaces.find((w) => w.id === storedId) ?? workspaces[0] ?? null;

  // Set during render so child queries in this same render send the right header.
  setActiveWorkspaceId(workspace?.id ?? null);

  const switchWorkspace = useCallback(
    (id: string) => {
      setActiveWorkspaceId(id);
      rememberWorkspace(id);
      // Drop cached data from the previous workspace (keys include the id; this also frees memory).
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
    },
    [qc],
  );

  const value = useMemo(
    () => ({ workspace, workspaces, switchWorkspace }),
    [workspace, workspaces, switchWorkspace],
  );
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspaceContext() {
  return useContext(WorkspaceContext);
}

export function useWorkspaceId(): string | null {
  return useContext(WorkspaceContext).workspace?.id ?? null;
}

/** True when the current user is an owner or admin of the active workspace. */
export function useIsAdmin(): boolean {
  const role = useContext(WorkspaceContext).workspace?.role;
  return role === "OWNER" || role === "ADMIN";
}
