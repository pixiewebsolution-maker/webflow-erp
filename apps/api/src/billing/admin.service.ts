import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Payment, Subscription } from '@wtflo/db';
import type {
  AdminClient,
  AdminClientDetail,
  AdminFreeAccessInput,
  AdminFreeAccessInvite,
  AdminGrantFreeAccessInput,
  AdminGrantResult,
  AdminOverview,
  ClientStatus,
} from '@wtflo/shared';
import { formatInTimeZone } from 'date-fns-tz';
import { PrismaService } from '../prisma/prisma.service.js';
import { freeAccessActive, freeUntil, subscriptionActive, trialDaysLeft } from './access.js';
import { toPayment } from './billing.service.js';

const DAY_MS = 86_400_000;
// Revenue months follow Indian time (prices are in INR).
const TZ = 'Asia/Kolkata';

type Row = {
  id: string;
  name: string;
  createdAt: Date;
  trialEndsAt: Date | null;
  freeAccessAt: Date | null;
  freeAccessUntil: Date | null;
  freeAccessNote: string | null;
  subscription: Subscription | null;
  memberships: { role: string; user: { name: string; email: string } }[];
  payments: Pick<Payment, 'amount' | 'paidAt'>[];
  _count: { leads: number };
};

function statusOf(row: Row, now: Date): ClientStatus {
  const sub = row.subscription;
  const payingNow = !!sub && sub.status === 'ACTIVE' && !sub.cancelledAt && subscriptionActive(sub, now);
  if (!payingNow && freeAccessActive(row, now)) return 'free';
  if (sub && sub.status !== 'PENDING') {
    if (sub.status === 'HALTED') return 'halted';
    if (sub.cancelledAt || sub.status === 'CANCELLED' || sub.status === 'COMPLETED') return 'cancelled';
    if (sub.status === 'PAST_DUE') return 'past_due';
    if (subscriptionActive(sub, now)) return 'paying';
  }
  return row.trialEndsAt && row.trialEndsAt > now ? 'trial' : 'trial_ended';
}

/** Cross-workspace numbers for the platform owner. Uses the unscoped client on purpose. */
@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  private rows(where: { id?: string } = {}): Promise<Row[]> {
    return this.prisma.workspace.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        createdAt: true,
        trialEndsAt: true,
        freeAccessAt: true,
        freeAccessUntil: true,
        freeAccessNote: true,
        subscription: true,
        memberships: { select: { role: true, user: { select: { name: true, email: true } } } },
        payments: { select: { amount: true, paidAt: true } },
        _count: { select: { leads: { where: { deletedAt: null } } } },
      },
    });
  }

  private toClient(row: Row, now: Date): AdminClient {
    const sub = row.subscription && row.subscription.status !== 'PENDING' ? row.subscription : null;
    const owner = row.memberships.find((m) => m.role === 'OWNER')?.user ?? null;
    const paid = row.payments.reduce((sum, p) => sum + p.amount, 0);
    const last = row.payments.reduce<Date | null>((max, p) => (!max || p.paidAt > max ? p.paidAt : max), null);
    return {
      workspaceId: row.id,
      name: row.name,
      owner,
      createdAt: row.createdAt.toISOString(),
      status: statusOf(row, now),
      trialEndsAt: row.trialEndsAt?.toISOString() ?? null,
      trialDaysLeft: trialDaysLeft(row.trialEndsAt, now),
      period: sub?.period ?? null,
      subscribedDays: sub?.startedAt ? Math.floor((now.getTime() - sub.startedAt.getTime()) / DAY_MS) : null,
      startedAt: sub?.startedAt?.toISOString() ?? null,
      currentPeriodEnd: sub?.currentPeriodEnd?.toISOString() ?? null,
      users: row.memberships.length,
      extraUsers: sub?.extraUsers ?? Math.max(0, row.memberships.length - 1),
      amount: sub?.amount ?? null,
      totalPaid: paid,
      lastPaymentAt: last?.toISOString() ?? null,
      leads: row._count.leads,
      freeAccess:
        row.freeAccessAt && freeAccessActive(row, now)
          ? { since: row.freeAccessAt.toISOString(), until: row.freeAccessUntil?.toISOString() ?? null, note: row.freeAccessNote }
          : null,
    };
  }

  async clients(): Promise<AdminClient[]> {
    const now = new Date();
    return (await this.rows()).map((r) => this.toClient(r, now));
  }

  async client(workspaceId: string): Promise<AdminClientDetail> {
    const [row] = await this.rows({ id: workspaceId });
    if (!row) throw new NotFoundException('Client not found');
    const payments = await this.prisma.payment.findMany({ where: { workspaceId }, orderBy: { paidAt: 'desc' } });
    return { ...this.toClient(row, new Date()), payments: payments.map(toPayment) };
  }

  async overview(): Promise<AdminOverview> {
    const now = new Date();
    const rows = await this.rows();
    const clients = rows.map((r) => this.toClient(r, now));
    const count = (s: ClientStatus) => clients.filter((c) => c.status === s).length;

    const payments = rows.flatMap((r) => r.payments);
    const thisMonth = formatInTimeZone(now, TZ, 'yyyy-MM');
    const months: string[] = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now);
      d.setUTCDate(15);
      d.setUTCMonth(d.getUTCMonth() - i);
      months.push(formatInTimeZone(d, TZ, 'yyyy-MM'));
    }
    const byMonth = new Map(months.map((m) => [m, 0]));
    for (const p of payments) {
      const m = formatInTimeZone(p.paidAt, TZ, 'yyyy-MM');
      if (byMonth.has(m)) byMonth.set(m, byMonth.get(m)! + p.amount);
    }

    const recurring = clients.filter((c) => c.status === 'paying' || c.status === 'past_due');
    const mrr = recurring.reduce((sum, c) => sum + (c.period === 'YEARLY' ? (c.amount ?? 0) / 12 : (c.amount ?? 0)), 0);
    const everPaid = clients.filter((c) => c.startedAt).length;
    // Free clients never had to choose, so they don't count towards conversion.
    const trialFinished = clients.filter((c) => c.status !== 'trial' && c.status !== 'free').length;

    return {
      totalRevenue: payments.reduce((sum, p) => sum + p.amount, 0),
      revenueThisMonth: byMonth.get(thisMonth) ?? 0,
      mrr: Math.round(mrr),
      clients: clients.length,
      onTrial: count('trial'),
      trialEnded: count('trial_ended'),
      paying: count('paying'),
      free: count('free'),
      payingMonthly: recurring.filter((c) => c.period === 'MONTHLY').length,
      payingYearly: recurring.filter((c) => c.period === 'YEARLY').length,
      pastDue: count('past_due') + count('halted'),
      cancelled: count('cancelled'),
      extraUsers: recurring.reduce((sum, c) => sum + c.extraUsers, 0),
      signupsLast30Days: clients.filter((c) => now.getTime() - Date.parse(c.createdAt) < 30 * DAY_MS).length,
      conversionRate: trialFinished ? everPaid / trialFinished : 0,
      revenueByMonth: months.map((month) => ({ month, amount: byMonth.get(month)! })),
    };
  }

  /** Sets the trial to end `days` from now (0 ends it now). */
  async setTrial(workspaceId: string, days: number): Promise<AdminClientDetail> {
    const exists = await this.prisma.workspace.findUnique({ where: { id: workspaceId }, select: { id: true } });
    if (!exists) throw new NotFoundException('Client not found');
    await this.prisma.workspace.update({
      where: { id: workspaceId },
      data: { trialEndsAt: new Date(Date.now() + days * DAY_MS) },
    });
    return this.client(workspaceId);
  }

  // ------------------------------------------------------------- Free access

  /** Gives one client free access (replacing any earlier free access). */
  async setFreeAccess(workspaceId: string, input: AdminFreeAccessInput): Promise<AdminClientDetail> {
    const ws = await this.prisma.workspace.findUnique({ where: { id: workspaceId }, select: { freeAccessAt: true, freeAccessUntil: true } });
    if (!ws) throw new NotFoundException('Client not found');
    await this.prisma.workspace.update({
      where: { id: workspaceId },
      data: {
        // Keep the original start date when only the length or note changes.
        freeAccessAt: freeAccessActive(ws) ? ws.freeAccessAt : new Date(),
        freeAccessUntil: freeUntil(input.months),
        freeAccessNote: input.note || null,
      },
    });
    return this.client(workspaceId);
  }

  /** Ends free access now: the client goes back to their trial, plan or limited mode. */
  async removeFreeAccess(workspaceId: string): Promise<AdminClientDetail> {
    const ws = await this.prisma.workspace.findUnique({ where: { id: workspaceId }, select: { id: true } });
    if (!ws) throw new NotFoundException('Client not found');
    await this.prisma.workspace.update({
      where: { id: workspaceId },
      data: { freeAccessAt: null, freeAccessUntil: null, freeAccessNote: null },
    });
    return this.client(workspaceId);
  }

  /**
   * Free access by email. If they already own a workspace it applies now; otherwise it's saved
   * and applied to the workspace they create when they sign up.
   */
  async grantByEmail(input: AdminGrantFreeAccessInput): Promise<AdminGrantResult> {
    const email = input.email.toLowerCase();
    const owned = await this.prisma.workspace.findMany({
      where: { memberships: { some: { role: 'OWNER', user: { email: { equals: email, mode: 'insensitive' } } } } },
      select: { id: true, name: true },
    });
    for (const w of owned) await this.setFreeAccess(w.id, input);
    if (owned.length) {
      // Already applied: no need to keep an older promise for the same email.
      await this.prisma.freeAccessInvite.deleteMany({ where: { email, usedAt: null } });
      return { applied: owned.map((w) => ({ workspaceId: w.id, name: w.name })), invite: null };
    }
    const invite = await this.prisma.freeAccessInvite.upsert({
      where: { email },
      create: { email, months: input.months, note: input.note || null },
      update: { months: input.months, note: input.note || null, usedAt: null, workspaceId: null, createdAt: new Date() },
    });
    return { applied: [], invite: toInvite(invite) };
  }

  /** Emails promised free access that haven't signed up yet. */
  async invites(): Promise<AdminFreeAccessInvite[]> {
    const rows = await this.prisma.freeAccessInvite.findMany({ where: { usedAt: null }, orderBy: { createdAt: 'desc' } });
    return rows.map(toInvite);
  }

  async deleteInvite(id: string): Promise<void> {
    const { count } = await this.prisma.freeAccessInvite.deleteMany({ where: { id, usedAt: null } });
    if (!count) throw new BadRequestException('That invite was already used or removed');
  }
}

function toInvite(i: { id: string; email: string; months: number | null; note: string | null; createdAt: Date }): AdminFreeAccessInvite {
  return { id: i.id, email: i.email, months: i.months, note: i.note, createdAt: i.createdAt.toISOString() };
}
