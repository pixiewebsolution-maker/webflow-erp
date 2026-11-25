import { z } from 'zod';

// ---------------------------------------------------------------- Pricing (INR, amounts in paise)

export const TRIAL_DAYS = 7;
/** After the trial, an unpaid workspace still sees this many of its first leads (name, phone, email only). */
export const LIMITED_LEAD_COUNT = 3;
/** Users included in every plan (the owner). Each additional member is an extra user. */
export const INCLUDED_USERS = 1;

export const BILLING_PERIODS = ['MONTHLY', 'YEARLY'] as const;
export type BillingPeriod = (typeof BILLING_PERIODS)[number];

/** Base plan price per period, in paise. ₹1,999/month or ₹19,999/year. */
export const PLAN_PRICE: Record<BillingPeriod, number> = { MONTHLY: 199_900, YEARLY: 1_999_900 };
/** Price of one extra user per period, in paise. ₹199/month (₹2,388/year). */
export const EXTRA_USER_PRICE: Record<BillingPeriod, number> = { MONTHLY: 19_900, YEARLY: 19_900 * 12 };

export function planAmount(period: BillingPeriod, extraUsers: number): number {
  return PLAN_PRICE[period] + EXTRA_USER_PRICE[period] * Math.max(0, extraUsers);
}

/** "₹1,999" from paise. */
export function formatInr(paise: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(
    Math.round(paise / 100),
  );
}

export type SubscriptionStatus = 'PENDING' | 'ACTIVE' | 'PAST_DUE' | 'HALTED' | 'CANCELLED' | 'COMPLETED';

/**
 * What a workspace can do right now.
 * trial: everything (free trial running). active: everything (paid).
 * free: everything, given free by a Wtflo admin (no payment needed).
 * limited: trial over and not paid; first few leads only, no changes, no booking.
 */
export type AccessState = 'trial' | 'active' | 'free' | 'limited';

// ---------------------------------------------------------------- Client billing API

export interface PaymentResponse {
  id: string;
  amount: number;
  currency: string;
  period: BillingPeriod;
  extraUsers: number;
  method: string | null;
  paidAt: string;
}

export interface BillingSummary {
  access: AccessState;
  /** Razorpay keys are configured on the server. */
  available: boolean;
  trialEndsAt: string | null;
  /** Whole days left in the trial (0 on the last day), null when not on trial. */
  trialDaysLeft: number | null;
  /** Free access from Wtflo: until when (null = no end date). Null when not given. */
  freeAccess: { until: string | null } | null;
  subscription: {
    status: SubscriptionStatus;
    period: BillingPeriod;
    extraUsers: number;
    amount: number;
    currentPeriodEnd: string | null;
    cancelledAt: string | null;
  } | null;
  /** Members now, and how many are billed as extra users. */
  users: number;
  extraUsers: number;
  /** In limited mode: leads hidden until they subscribe. */
  hiddenLeadCount: number;
  payments: PaymentResponse[];
}

export const checkoutSchema = z.object({ period: z.enum(BILLING_PERIODS) });
export type CheckoutInput = z.infer<typeof checkoutSchema>;

export interface CheckoutResponse {
  keyId: string;
  subscriptionId: string;
  amount: number;
  period: BillingPeriod;
  extraUsers: number;
  prefill: { name: string; email: string };
}

export const verifyPaymentSchema = z.object({
  razorpay_payment_id: z.string().min(1).max(100),
  razorpay_subscription_id: z.string().min(1).max(100),
  razorpay_signature: z.string().min(1).max(200),
});
export type VerifyPaymentInput = z.infer<typeof verifyPaymentSchema>;

// ---------------------------------------------------------------- Platform admin API

export type ClientStatus = 'trial' | 'trial_ended' | 'paying' | 'free' | 'past_due' | 'cancelled' | 'halted';

export interface AdminClient {
  workspaceId: string;
  name: string;
  owner: { name: string; email: string } | null;
  createdAt: string;
  status: ClientStatus;
  trialEndsAt: string | null;
  /** Whole days left in the trial, null when it's over. */
  trialDaysLeft: number | null;
  period: BillingPeriod | null;
  /** Days since the first payment. */
  subscribedDays: number | null;
  startedAt: string | null;
  currentPeriodEnd: string | null;
  users: number;
  extraUsers: number;
  /** Per billing period, in paise. */
  amount: number | null;
  totalPaid: number;
  lastPaymentAt: string | null;
  leads: number;
  /** Free access given by an admin and still running (until null = no end date). */
  freeAccess: { since: string; until: string | null; note: string | null } | null;
}

export interface AdminOverview {
  totalRevenue: number;
  revenueThisMonth: number;
  /** Monthly recurring revenue: monthly plans + yearly plans / 12, in paise. */
  mrr: number;
  clients: number;
  onTrial: number;
  trialEnded: number;
  paying: number;
  /** Clients using Wtflo free (given by an admin). */
  free: number;
  payingMonthly: number;
  payingYearly: number;
  pastDue: number;
  cancelled: number;
  extraUsers: number;
  signupsLast30Days: number;
  /** Paying clients / clients whose trial has finished (0–1). */
  conversionRate: number;
  /** Last 12 months, oldest first. month = "YYYY-MM". */
  revenueByMonth: { month: string; amount: number }[];
}

export interface AdminClientDetail extends AdminClient {
  payments: PaymentResponse[];
}

export const adminTrialSchema = z.object({ days: z.number().int().min(0).max(90) });
export type AdminTrialInput = z.infer<typeof adminTrialSchema>;

/** How long free access lasts: a number of months, or null for no end date. */
const freeMonths = z.number().int().min(1).max(120).nullable();
const freeNote = z.string().trim().max(200).optional();

/** Give free access to one client (workspace). */
export const adminFreeAccessSchema = z.object({ months: freeMonths, note: freeNote });
export type AdminFreeAccessInput = z.infer<typeof adminFreeAccessSchema>;

/** Give free access by email: applied now if they have an account, otherwise when they sign up. */
export const adminGrantFreeAccessSchema = adminFreeAccessSchema.extend({ email: z.email().trim().toLowerCase().max(254) });
export type AdminGrantFreeAccessInput = z.infer<typeof adminGrantFreeAccessSchema>;

export interface AdminFreeAccessInvite {
  id: string;
  email: string;
  months: number | null;
  note: string | null;
  createdAt: string;
}

export interface AdminGrantResult {
  /** Workspaces (owned by that email) that got free access now. Empty = saved for when they sign up. */
  applied: { workspaceId: string; name: string }[];
  invite: AdminFreeAccessInvite | null;
}
