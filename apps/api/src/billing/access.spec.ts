import { describe, expect, it } from 'vitest';
import { computeAccess, freeUntil, trialDaysLeft } from './access.js';

const now = new Date('2026-11-12T10:00:00Z');
const day = 86_400_000;
const at = (offsetDays: number) => new Date(now.getTime() + offsetDays * day);

describe('access', () => {
  it('trial running: full access', () => {
    expect(computeAccess({ trialEndsAt: at(3), subscription: null }, now)).toBe('trial');
  });

  it('trial over and never paid: limited', () => {
    expect(computeAccess({ trialEndsAt: at(-1), subscription: null }, now)).toBe('limited');
  });

  it('paid and inside the period: active, even after the trial', () => {
    const sub = { status: 'ACTIVE' as const, currentPeriodEnd: at(20) };
    expect(computeAccess({ trialEndsAt: at(-30), subscription: sub }, now)).toBe('active');
  });

  it('renewal failing (Razorpay retrying): still active', () => {
    const sub = { status: 'PAST_DUE' as const, currentPeriodEnd: at(2) };
    expect(computeAccess({ trialEndsAt: at(-30), subscription: sub }, now)).toBe('active');
  });

  it('cancelled: active until the paid period ends, then limited', () => {
    const sub = { status: 'CANCELLED' as const, currentPeriodEnd: at(5) };
    expect(computeAccess({ trialEndsAt: at(-30), subscription: sub }, now)).toBe('active');
    expect(computeAccess({ trialEndsAt: at(-30), subscription: { ...sub, currentPeriodEnd: at(-1) } }, now)).toBe('limited');
  });

  it('halted (retries gave up) or unpaid checkout: no paid access', () => {
    expect(computeAccess({ trialEndsAt: at(-1), subscription: { status: 'HALTED', currentPeriodEnd: at(5) } }, now)).toBe('limited');
    expect(computeAccess({ trialEndsAt: at(2), subscription: { status: 'PENDING', currentPeriodEnd: null } }, now)).toBe('trial');
  });

  it('days left in the trial', () => {
    expect(trialDaysLeft(at(6.5), now)).toBe(6);
    expect(trialDaysLeft(at(0.2), now)).toBe(0);
    expect(trialDaysLeft(at(-1), now)).toBeNull();
  });

  it('free access from an admin: full access, even after the trial', () => {
    expect(computeAccess({ trialEndsAt: at(-30), subscription: null, freeAccessAt: at(-1), freeAccessUntil: null }, now)).toBe('free');
    expect(computeAccess({ trialEndsAt: at(-30), subscription: null, freeAccessAt: at(-1), freeAccessUntil: at(10) }, now)).toBe('free');
  });

  it('free access that has ended falls back to trial or limited', () => {
    expect(computeAccess({ trialEndsAt: at(-30), subscription: null, freeAccessAt: at(-60), freeAccessUntil: at(-1) }, now)).toBe('limited');
    expect(computeAccess({ trialEndsAt: at(3), subscription: null, freeAccessAt: at(-60), freeAccessUntil: at(-1) }, now)).toBe('trial');
  });

  it('a paid plan still shows as active alongside free access', () => {
    const subscription = { status: 'ACTIVE' as const, currentPeriodEnd: at(20) };
    expect(computeAccess({ trialEndsAt: null, subscription, freeAccessAt: at(-1), freeAccessUntil: null }, now)).toBe('active');
  });

  it('free access length in months, or no end date', () => {
    expect(freeUntil(null, now)).toBeNull();
    expect(freeUntil(3, now)?.toISOString()).toBe('2027-02-12T10:00:00.000Z');
  });
});
