import { Inject, Injectable } from '@nestjs/common';
import type { BillingPeriod } from '@wtflo/shared';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ENV, type Env } from '../config/env.js';

export type RazorpaySubscriptionStatus =
  | 'created'
  | 'authenticated'
  | 'active'
  | 'pending'
  | 'halted'
  | 'cancelled'
  | 'completed'
  | 'expired'
  | 'paused';

export interface RazorpaySubscription {
  id: string;
  plan_id: string;
  status: RazorpaySubscriptionStatus;
  /** Unix seconds. */
  current_start: number | null;
  current_end: number | null;
  notes?: Record<string, string>;
}

export interface RazorpayPayment {
  id: string;
  amount: number;
  currency: string;
  status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed';
  method?: string;
  /** Unix seconds. */
  created_at: number;
}

export class RazorpayError extends Error {}

/** The parts of the Razorpay API we use (plans, subscriptions, payments). Plain fetch, Basic auth. */
@Injectable()
export class RazorpayClient {
  constructor(@Inject(ENV) private readonly env: Env) {}

  get configured(): boolean {
    return !!(this.env.RAZORPAY_KEY_ID && this.env.RAZORPAY_KEY_SECRET);
  }

  get keyId(): string {
    return this.env.RAZORPAY_KEY_ID ?? '';
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const auth = Buffer.from(`${this.env.RAZORPAY_KEY_ID}:${this.env.RAZORPAY_KEY_SECRET}`).toString('base64');
    const res = await fetch(`${this.env.RAZORPAY_API_URL}/v1${path}`, {
      method,
      headers: { authorization: `Basic ${auth}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: { description?: string } } & T;
    if (!res.ok) throw new RazorpayError(data.error?.description ?? `Razorpay returned ${res.status}`);
    return data;
  }

  createPlan(period: BillingPeriod, amount: number, name: string): Promise<{ id: string }> {
    return this.call('POST', '/plans', {
      period: period === 'MONTHLY' ? 'monthly' : 'yearly',
      interval: 1,
      item: { name, amount, currency: 'INR' },
    });
  }

  createSubscription(planId: string, totalCount: number, notes: Record<string, string>): Promise<RazorpaySubscription> {
    return this.call('POST', '/subscriptions', {
      plan_id: planId,
      total_count: totalCount,
      quantity: 1,
      customer_notify: 1,
      notes,
    });
  }

  fetchSubscription(id: string): Promise<RazorpaySubscription> {
    return this.call('GET', `/subscriptions/${encodeURIComponent(id)}`);
  }

  cancelSubscription(id: string, atCycleEnd: boolean): Promise<RazorpaySubscription> {
    return this.call('POST', `/subscriptions/${encodeURIComponent(id)}/cancel`, {
      cancel_at_cycle_end: atCycleEnd ? 1 : 0,
    });
  }

  /** Switch plan (e.g. more users) from the next billing cycle. */
  changePlan(id: string, planId: string): Promise<RazorpaySubscription> {
    return this.call('PATCH', `/subscriptions/${encodeURIComponent(id)}`, {
      plan_id: planId,
      schedule_change_at: 'cycle_end',
    });
  }

  fetchPayment(id: string): Promise<RazorpayPayment> {
    return this.call('GET', `/payments/${encodeURIComponent(id)}`);
  }

  /** Checkout success callback: signature = HMAC-SHA256(payment_id|subscription_id, key secret). */
  validPaymentSignature(paymentId: string, subscriptionId: string, signature: string): boolean {
    return safeEqualHex(hmac(this.env.RAZORPAY_KEY_SECRET, `${paymentId}|${subscriptionId}`), signature);
  }

  /** Webhooks: X-Razorpay-Signature = HMAC-SHA256(raw body, webhook secret). */
  validWebhookSignature(raw: Buffer | undefined, signature: string | undefined): boolean {
    if (!raw || !signature || !this.env.RAZORPAY_WEBHOOK_SECRET) return false;
    return safeEqualHex(hmac(this.env.RAZORPAY_WEBHOOK_SECRET, raw), signature);
  }
}

function hmac(secret: string | undefined, data: string | Buffer): string {
  return createHmac('sha256', secret ?? '').update(data).digest('hex');
}

function safeEqualHex(expected: string, given: string): boolean {
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}
