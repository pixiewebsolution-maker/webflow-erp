import type { AccessState, SubscriptionStatus } from '@wtflo/shared';

const DAY_MS = 86_400_000;

export interface AccessInput {
  trialEndsAt: Date | null;
  subscription: { status: SubscriptionStatus; currentPeriodEnd: Date | null } | null;
  /** Free access given by a platform admin (until null = no end date). */
  freeAccessAt?: Date | null;
  freeAccessUntil?: Date | null;
}

/** True while free access from an admin is running. */
export function freeAccessActive(input: Pick<AccessInput, 'freeAccessAt' | 'freeAccessUntil'>, now = new Date()): boolean {
  return !!input.freeAccessAt && (!input.freeAccessUntil || input.freeAccessUntil > now);
}

/** True while a subscription gives full access (paid period not over yet). */
export function subscriptionActive(sub: AccessInput['subscription'], now = new Date()): boolean {
  if (!sub?.currentPeriodEnd || sub.currentPeriodEnd <= now) return false;
  // PAST_DUE: Razorpay is still retrying the card, keep them working meanwhile.
  // CANCELLED: they paid until currentPeriodEnd.
  return sub.status === 'ACTIVE' || sub.status === 'PAST_DUE' || sub.status === 'CANCELLED';
}

export function computeAccess(input: AccessInput, now = new Date()): AccessState {
  if (subscriptionActive(input.subscription, now)) return 'active';
  if (freeAccessActive(input, now)) return 'free';
  if (input.trialEndsAt && input.trialEndsAt > now) return 'trial';
  return 'limited';
}

/** Whole days left in the trial: 0 on its last day. */
export function trialDaysLeft(trialEndsAt: Date | null, now = new Date()): number | null {
  if (!trialEndsAt || trialEndsAt <= now) return null;
  return Math.floor((trialEndsAt.getTime() - now.getTime()) / DAY_MS);
}

/** `months` from now, or null (no end date). */
export function freeUntil(months: number | null, from = new Date()): Date | null {
  if (months === null) return null;
  const d = new Date(from);
  d.setMonth(d.getMonth() + months);
  return d;
}
