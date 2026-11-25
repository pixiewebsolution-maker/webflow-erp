import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { BillingPeriod as DbBillingPeriod, Payment, Subscription, SubscriptionStatus } from '@wtflo/db';
import {
  INCLUDED_USERS,
  planAmount,
  type BillingPeriod,
  type BillingSummary,
  type CheckoutResponse,
  type PaymentResponse,
  type VerifyPaymentInput,
} from '@wtflo/shared';
import type { AuthUser, WorkspaceMembership } from '../common/request.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { freeAccessActive, subscriptionActive, trialDaysLeft } from './access.js';
import {
  RazorpayClient,
  RazorpayError,
  type RazorpayPayment,
  type RazorpaySubscription,
  type RazorpaySubscriptionStatus,
} from './razorpay.client.js';

const DAY_MS = 86_400_000;
/** How many renewals a subscription allows before it ends (Razorpay requires a number). */
const TOTAL_COUNT: Record<BillingPeriod, number> = { MONTHLY: 120, YEARLY: 10 };
const PERIOD_DAYS: Record<BillingPeriod, number> = { MONTHLY: 31, YEARLY: 366 };

const STATUS: Record<RazorpaySubscriptionStatus, SubscriptionStatus> = {
  created: 'PENDING',
  authenticated: 'PENDING',
  active: 'ACTIVE',
  pending: 'PAST_DUE',
  halted: 'HALTED',
  cancelled: 'CANCELLED',
  completed: 'COMPLETED',
  expired: 'COMPLETED',
  paused: 'HALTED',
};

const fromUnix = (s: number | null | undefined) => (s ? new Date(s * 1000) : null);

export function toPayment(p: Payment): PaymentResponse {
  return {
    id: p.id,
    amount: p.amount,
    currency: p.currency,
    period: p.period,
    extraUsers: p.extraUsers,
    method: p.method,
    paidAt: p.paidAt.toISOString(),
  };
}

interface WebhookEvent {
  event: string;
  payload?: {
    subscription?: { entity?: RazorpaySubscription };
    payment?: { entity?: RazorpayPayment };
  };
}

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly razorpay: RazorpayClient,
  ) {}

  // ------------------------------------------------------------- Reading

  async summary(m: WorkspaceMembership): Promise<BillingSummary> {
    const { workspaceId } = m;
    const [workspace, sub, users, payments] = await Promise.all([
      this.prisma.workspace.findUniqueOrThrow({
        where: { id: workspaceId },
        select: { trialEndsAt: true, freeAccessAt: true, freeAccessUntil: true },
      }),
      this.prisma.tenant.subscription.findFirst({ where: { workspaceId } }),
      this.prisma.membership.count({ where: { workspaceId } }),
      this.prisma.tenant.payment.findMany({ where: { workspaceId }, orderBy: { paidAt: 'desc' }, take: 24 }),
    ]);
    let hiddenLeadCount = 0;
    if (m.access === 'limited') {
      const ownOnly = m.role === 'AGENT' && m.workspace.agentsSeeOwnLeadsOnly;
      const all = await this.prisma.tenant.lead.count({
        where: { workspaceId, deletedAt: null, ...(ownOnly ? { ownerId: m.userId } : {}) },
      });
      hiddenLeadCount = Math.max(0, all - (m.limitedLeadIds?.length ?? 0));
    }
    return {
      access: m.access,
      available: this.razorpay.configured,
      trialEndsAt: workspace.trialEndsAt?.toISOString() ?? null,
      trialDaysLeft: m.access === 'trial' ? trialDaysLeft(workspace.trialEndsAt) : null,
      freeAccess: freeAccessActive(workspace) ? { until: workspace.freeAccessUntil?.toISOString() ?? null } : null,
      subscription:
        sub && sub.status !== 'PENDING'
          ? {
              status: sub.status,
              period: sub.period,
              extraUsers: sub.extraUsers,
              amount: sub.amount,
              currentPeriodEnd: sub.currentPeriodEnd?.toISOString() ?? null,
              cancelledAt: sub.cancelledAt?.toISOString() ?? null,
            }
          : null,
      users,
      extraUsers: Math.max(0, users - INCLUDED_USERS),
      hiddenLeadCount,
      payments: payments.map(toPayment),
    };
  }

  // ------------------------------------------------------------- Subscribing

  /** Starts a Razorpay subscription for the plan + current extra users; the browser then opens Checkout. */
  async checkout(m: WorkspaceMembership, user: AuthUser, period: BillingPeriod): Promise<CheckoutResponse> {
    this.assertConfigured();
    const { workspaceId } = m;
    const existing = await this.prisma.tenant.subscription.findFirst({ where: { workspaceId } });
    if (existing && subscriptionActive(existing)) {
      throw new ConflictException(
        existing.cancelledAt
          ? `Your current plan runs until ${existing.currentPeriodEnd?.toDateString()}. You can subscribe again after that.`
          : 'You already have an active plan.',
      );
    }

    const users = await this.prisma.membership.count({ where: { workspaceId } });
    const extraUsers = Math.max(0, users - INCLUDED_USERS);
    const amount = planAmount(period, extraUsers);
    const planId = await this.planFor(period, extraUsers, amount);
    const rz = await this.razorpay
      .createSubscription(planId, TOTAL_COUNT[period], { workspaceId })
      .catch((err: unknown) => this.razorpayFailed(err));

    // An earlier checkout that was never paid: drop it at Razorpay so it can't be paid later.
    if (existing?.status === 'PENDING') {
      await this.razorpay.cancelSubscription(existing.razorpaySubscriptionId, false).catch(() => undefined);
    }
    const data = {
      status: 'PENDING' as const,
      period: period as DbBillingPeriod,
      extraUsers,
      amount,
      razorpaySubscriptionId: rz.id,
      razorpayPlanId: planId,
      cancelledAt: null,
    };
    await this.prisma.tenant.subscription.upsert({
      where: { workspaceId },
      create: { workspaceId, ...data },
      update: data,
    });
    return {
      keyId: this.razorpay.keyId,
      subscriptionId: rz.id,
      amount,
      period,
      extraUsers,
      prefill: { name: user.name, email: user.email },
    };
  }

  /** Checkout's success callback: verify the signature, then switch the plan on right away. */
  async verify(m: WorkspaceMembership, input: VerifyPaymentInput): Promise<BillingSummary> {
    this.assertConfigured();
    const sub = await this.prisma.tenant.subscription.findFirst({
      where: { workspaceId: m.workspaceId, razorpaySubscriptionId: input.razorpay_subscription_id },
    });
    if (!sub) throw new NotFoundException('Subscription not found');
    if (!this.razorpay.validPaymentSignature(input.razorpay_payment_id, input.razorpay_subscription_id, input.razorpay_signature)) {
      throw new BadRequestException("We couldn't confirm this payment. If you were charged, contact support.");
    }

    const [rzSub, payment] = await Promise.all([
      this.razorpay.fetchSubscription(sub.razorpaySubscriptionId).catch(() => null),
      this.razorpay.fetchPayment(input.razorpay_payment_id).catch(() => null),
    ]);
    // Razorpay may still say "authenticated" for a moment; a verified payment is enough to start.
    const now = new Date();
    await this.prisma.tenant.subscription.update({
      where: { id: sub.id, workspaceId: m.workspaceId },
      data: {
        status: 'ACTIVE',
        currentPeriodStart: fromUnix(rzSub?.current_start) ?? now,
        currentPeriodEnd: fromUnix(rzSub?.current_end) ?? new Date(now.getTime() + PERIOD_DAYS[sub.period] * DAY_MS),
        startedAt: sub.startedAt ?? now,
        cancelledAt: null,
      },
    });
    if (payment && (payment.status === 'captured' || payment.status === 'authorized')) {
      await this.recordPayment(sub, payment);
    }
    return this.summary({ ...m, access: 'active', limitedLeadIds: undefined });
  }

  /** Stops renewing at the end of the paid period (they keep access until then). */
  async cancel(m: WorkspaceMembership): Promise<BillingSummary> {
    this.assertConfigured();
    const sub = await this.prisma.tenant.subscription.findFirst({ where: { workspaceId: m.workspaceId } });
    if (!sub || !subscriptionActive(sub) || sub.cancelledAt) throw new BadRequestException('There is no plan to cancel');
    await this.razorpay.cancelSubscription(sub.razorpaySubscriptionId, true).catch((err: unknown) => this.razorpayFailed(err));
    await this.prisma.tenant.subscription.update({
      where: { id: sub.id, workspaceId: m.workspaceId },
      data: { cancelledAt: new Date() },
    });
    return this.summary(m);
  }

  /**
   * After someone joins or leaves: bill the new number of extra users from the next billing
   * cycle. Never throws (joining a team must not fail because of billing).
   */
  async syncUsers(workspaceId: string): Promise<void> {
    try {
      const sub = await this.prisma.tenant.subscription.findFirst({ where: { workspaceId } });
      if (!sub || !subscriptionActive(sub) || sub.cancelledAt || !this.razorpay.configured) return;
      const users = await this.prisma.membership.count({ where: { workspaceId } });
      const extraUsers = Math.max(0, users - INCLUDED_USERS);
      if (extraUsers === sub.extraUsers) return;
      const amount = planAmount(sub.period, extraUsers);
      const planId = await this.planFor(sub.period, extraUsers, amount);
      await this.razorpay.changePlan(sub.razorpaySubscriptionId, planId);
      await this.prisma.tenant.subscription.update({
        where: { id: sub.id, workspaceId },
        data: { extraUsers, amount, razorpayPlanId: planId },
      });
    } catch (err) {
      this.logger.error(`Updating users on the plan for ${workspaceId} failed: ${(err as Error).message}`);
    }
  }

  // ------------------------------------------------------------- Webhooks

  /** Razorpay notifications (renewals, failed payments, cancellations). Each event applies once. */
  async handleWebhook(eventId: string | undefined, body: WebhookEvent): Promise<void> {
    if (eventId) {
      const fresh = await this.prisma.razorpayWebhookEvent
        .create({ data: { id: eventId, event: body.event } })
        .then(() => true)
        .catch(() => false);
      if (!fresh) return;
    }
    const entity = body.payload?.subscription?.entity;
    if (!entity?.id) return;
    // Not workspace-scoped yet: we only know Razorpay's subscription id.
    const sub = await this.prisma.subscription.findUnique({ where: { razorpaySubscriptionId: entity.id } });
    if (!sub) return;

    const status = STATUS[entity.status] ?? sub.status;
    const now = new Date();
    await this.prisma.tenant.subscription.update({
      where: { id: sub.id, workspaceId: sub.workspaceId },
      data: {
        status,
        currentPeriodStart: fromUnix(entity.current_start) ?? sub.currentPeriodStart,
        currentPeriodEnd: fromUnix(entity.current_end) ?? sub.currentPeriodEnd,
        startedAt: sub.startedAt ?? (status === 'ACTIVE' ? now : null),
        cancelledAt: status === 'CANCELLED' ? (sub.cancelledAt ?? now) : sub.cancelledAt,
      },
    });
    const payment = body.payload?.payment?.entity;
    if (payment?.id && payment.status === 'captured') await this.recordPayment(sub, payment);
  }

  // ------------------------------------------------------------- Helpers

  /** Razorpay plan for this price; created once and reused. */
  private async planFor(period: BillingPeriod, extraUsers: number, amount: number): Promise<string> {
    const existing = await this.prisma.billingPlan.findUnique({
      where: { period_extraUsers_amount: { period, extraUsers, amount } },
    });
    if (existing) return existing.razorpayPlanId;
    const label = period === 'MONTHLY' ? 'Monthly' : 'Yearly';
    const name = extraUsers > 0 ? `Wtflo ${label} + ${extraUsers} extra user${extraUsers === 1 ? '' : 's'}` : `Wtflo ${label}`;
    const plan = await this.razorpay.createPlan(period, amount, name).catch((err: unknown) => this.razorpayFailed(err));
    await this.prisma.billingPlan
      .create({ data: { period, extraUsers, amount, razorpayPlanId: plan.id } })
      .catch(() => undefined); // created by a parallel request: fine, ours works too
    return plan.id;
  }

  private async recordPayment(sub: Subscription, p: RazorpayPayment): Promise<void> {
    await this.prisma.tenant.payment.upsert({
      where: { razorpayPaymentId: p.id, workspaceId: sub.workspaceId },
      create: {
        workspaceId: sub.workspaceId,
        subscriptionId: sub.id,
        razorpayPaymentId: p.id,
        amount: p.amount,
        currency: p.currency,
        period: sub.period,
        extraUsers: sub.extraUsers,
        method: p.method ?? null,
        paidAt: fromUnix(p.created_at) ?? new Date(),
      },
      update: {},
    });
  }

  private assertConfigured() {
    if (!this.razorpay.configured) throw new ServiceUnavailableException('Payments are not set up yet');
  }

  private razorpayFailed(err: unknown): never {
    if (err instanceof RazorpayError) throw new BadRequestException(`Razorpay said: ${err.message}`);
    throw err;
  }
}
