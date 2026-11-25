"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AdminFreeAccessInvite,
  AdminGrantResult,
  AdminClient,
  AdminClientDetail,
  AdminOverview,
  BillingPeriod,
  BillingSummary,
  CheckoutResponse,
  VerifyPaymentInput,
} from "@wtflo/shared";
import { useWorkspaceId } from "@/components/workspace-context";
import { api } from "@/lib/api";

export const billingKeys = {
  summary: (ws: string | null) => ["billing", ws] as const,
  adminOverview: ["admin", "overview"] as const,
  adminClients: ["admin", "clients"] as const,
  adminClient: (id: string | null) => ["admin", "client", id] as const,
  adminInvites: ["admin", "free-access-invites"] as const,
};

/** The agency's trial / plan. Refreshed every few minutes so the banner flips when the trial ends. */
export function useBilling() {
  const ws = useWorkspaceId();
  return useQuery({
    queryKey: billingKeys.summary(ws),
    queryFn: () => api<BillingSummary>("/billing"),
    enabled: !!ws,
    refetchInterval: 5 * 60_000,
  });
}

/** True once the trial is over and unpaid (first few leads only, no changes, no booking). */
export function useIsLimited() {
  return useBilling().data?.access === "limited";
}

// ---------------------------------------------------------------- Razorpay Checkout

type RazorpayResponse = VerifyPaymentInput;
type RazorpayInstance = { open: () => void; on: (event: string, cb: (e: { error?: { description?: string } }) => void) => void };
type RazorpayCtor = new (options: Record<string, unknown>) => RazorpayInstance;

let scriptPromise: Promise<RazorpayCtor> | null = null;

/** Loads Razorpay's checkout script once (it must come from Razorpay's own domain). */
function loadRazorpay(): Promise<RazorpayCtor> {
  const existing = (window as unknown as { Razorpay?: RazorpayCtor }).Razorpay;
  if (existing) return Promise.resolve(existing);
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    s.onload = () => resolve((window as unknown as { Razorpay: RazorpayCtor }).Razorpay);
    s.onerror = () => {
      scriptPromise = null;
      reject(new Error("Couldn't load Razorpay. Check your connection and try again."));
    };
    document.body.appendChild(s);
  });
  return scriptPromise;
}

/**
 * Subscribe: creates the Razorpay subscription, opens Razorpay's payment window, then confirms the
 * payment with our API. Resolves when paid; rejects with "cancelled" if the window is closed.
 */
export function useSubscribe() {
  const qc = useQueryClient();
  const ws = useWorkspaceId();
  return useMutation({
    mutationFn: async (period: BillingPeriod) => {
      const [checkout, Razorpay] = await Promise.all([
        api<CheckoutResponse>("/billing/checkout", { method: "POST", body: { period } }),
        loadRazorpay(),
      ]);
      const paid = await new Promise<RazorpayResponse>((resolve, reject) => {
        const rzp = new Razorpay({
          key: checkout.keyId,
          subscription_id: checkout.subscriptionId,
          name: "Wtflo CRM",
          description: period === "MONTHLY" ? "Monthly plan" : "Yearly plan",
          prefill: checkout.prefill,
          theme: { color: "#2864d9" },
          handler: resolve,
          modal: { ondismiss: () => reject(new Error("cancelled")) },
        });
        rzp.on("payment.failed", (e) => reject(new Error(e.error?.description ?? "Payment failed")));
        rzp.open();
      });
      return api<BillingSummary>("/billing/verify", { method: "POST", body: paid });
    },
    onSuccess: (summary) => {
      qc.setQueryData(billingKeys.summary(ws), summary);
      // Everything that was locked comes back.
      void qc.invalidateQueries();
    },
  });
}

export function useCancelPlan() {
  const qc = useQueryClient();
  const ws = useWorkspaceId();
  return useMutation({
    mutationFn: () => api<BillingSummary>("/billing/cancel", { method: "POST" }),
    onSuccess: (summary) => qc.setQueryData(billingKeys.summary(ws), summary),
  });
}

// ---------------------------------------------------------------- Platform admin

export function useAdminOverview() {
  return useQuery({
    queryKey: billingKeys.adminOverview,
    queryFn: () => api<AdminOverview>("/admin/overview", { workspace: false }),
    refetchInterval: 60_000,
  });
}

export function useAdminClients() {
  return useQuery({
    queryKey: billingKeys.adminClients,
    queryFn: () => api<AdminClient[]>("/admin/clients", { workspace: false }),
    refetchInterval: 60_000,
  });
}

export function useAdminClient(id: string | null) {
  return useQuery({
    queryKey: billingKeys.adminClient(id),
    queryFn: () => api<AdminClientDetail>(`/admin/clients/${id}`, { workspace: false }),
    enabled: !!id,
  });
}

export function useSetTrial() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, days }: { id: string; days: number }) =>
      api<AdminClientDetail>(`/admin/clients/${id}/trial`, { method: "POST", body: { days }, workspace: false }),
    onSuccess: (detail) => {
      qc.setQueryData(billingKeys.adminClient(detail.workspaceId), detail);
      void qc.invalidateQueries({ queryKey: ["admin"] });
    },
  });
}

// ---------------------------------------------------------------- Free access (platform admin)

/** months: a number of months, or null for no end date. */
export type FreeAccessLength = { months: number | null; note?: string };

function useAdminRefresh() {
  const qc = useQueryClient();
  return (detail?: AdminClientDetail) => {
    if (detail) qc.setQueryData(billingKeys.adminClient(detail.workspaceId), detail);
    void qc.invalidateQueries({ queryKey: ["admin"] });
  };
}

export function useFreeAccessInvites() {
  return useQuery({
    queryKey: billingKeys.adminInvites,
    queryFn: () => api<AdminFreeAccessInvite[]>("/admin/free-access/invites", { workspace: false }),
  });
}

/** Give free access by email: now if they have a workspace, otherwise when they sign up. */
export function useGrantFreeAccess() {
  const refresh = useAdminRefresh();
  return useMutation({
    mutationFn: (body: FreeAccessLength & { email: string }) =>
      api<AdminGrantResult>("/admin/free-access", { method: "POST", body, workspace: false }),
    onSuccess: () => refresh(),
  });
}

export function useSetFreeAccess() {
  const refresh = useAdminRefresh();
  return useMutation({
    mutationFn: ({ id, ...body }: FreeAccessLength & { id: string }) =>
      api<AdminClientDetail>(`/admin/clients/${id}/free-access`, { method: "POST", body, workspace: false }),
    onSuccess: (detail) => refresh(detail),
  });
}

export function useRemoveFreeAccess() {
  const refresh = useAdminRefresh();
  return useMutation({
    mutationFn: (id: string) => api<AdminClientDetail>(`/admin/clients/${id}/free-access`, { method: "DELETE", workspace: false }),
    onSuccess: (detail) => refresh(detail),
  });
}

export function useDeleteFreeAccessInvite() {
  const refresh = useAdminRefresh();
  return useMutation({
    mutationFn: (id: string) => api(`/admin/free-access/invites/${id}`, { method: "DELETE", workspace: false }),
    onSuccess: () => refresh(),
  });
}
