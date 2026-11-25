import { Injectable } from '@nestjs/common';
import {
  LEAD_SOURCE_LABELS,
  leadDisplayName,
  type NotificationItem,
  type NotificationsResponse,
} from '@wtflo/shared';
import { formatInTimeZone } from 'date-fns-tz';
import { leadScope } from '../crm/lead-scope.js';
import type { WorkspaceMembership } from '../common/request.js';
import { PrismaService } from '../prisma/prisma.service.js';

const MIN = 60_000;
const DAY = 86_400_000;
/** How far back the bell looks for new leads and bookings. */
const RECENT = 7 * DAY;
/** Reminders fire this long before a meeting or a follow-up is due. */
const REMIND_BEFORE = 60 * MIN;
const MAX_ITEMS = 30;

type Item = Omit<NotificationItem, 'unread' | 'at'> & { at: Date };

/**
 * The bell's feed, worked out from what already happened (no extra jobs): new leads and bookings,
 * meetings starting soon, follow-ups due soon or overdue.
 */
@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(m: WorkspaceMembership, timezone: string, now = new Date()): Promise<NotificationsResponse> {
    // Trial over and unpaid: leads, meetings and tasks are locked, so nothing to report.
    if (m.access === 'limited') return { items: [], unread: 0 };

    const { workspaceId, userId } = m;
    const db = this.prisma.tenant;
    const ownOnly = m.role === 'AGENT' && m.workspace.agentsSeeOwnLeadsOnly;
    const time = (d: Date) => formatInTimeZone(d, timezone, 'EEE d MMM, h:mm a');
    const clock = (d: Date) => formatInTimeZone(d, timezone, 'h:mm a');

    const [membership, leads, bookings, soon, tasks] = await Promise.all([
      this.prisma.membership.findUnique({ where: { id: m.id }, select: { notificationsSeenAt: true } }),
      db.lead.findMany({
        where: { ...leadScope(m), createdAt: { gte: new Date(now.getTime() - RECENT) } },
        select: { id: true, firstName: true, lastName: true, email: true, phone: true, source: true, ownerId: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: MAX_ITEMS,
      }),
      db.booking.findMany({
        where: {
          workspaceId,
          createdAt: { gte: new Date(now.getTime() - RECENT) },
          status: { in: ['CONFIRMED', 'COMPLETED'] },
          ...(ownOnly ? { hostUserId: userId } : {}),
        },
        select: { id: true, leadId: true, inviteeName: true, title: true, startAt: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: MAX_ITEMS,
      }),
      db.booking.findMany({
        where: {
          workspaceId,
          hostUserId: userId,
          status: 'CONFIRMED',
          startAt: { gte: new Date(now.getTime() - 15 * MIN), lte: new Date(now.getTime() + REMIND_BEFORE) },
        },
        select: { id: true, leadId: true, inviteeName: true, title: true, startAt: true, createdAt: true },
      }),
      db.task.findMany({
        where: {
          workspaceId,
          assigneeId: userId,
          completedAt: null,
          dueAt: { gte: new Date(now.getTime() - 14 * DAY), lte: new Date(now.getTime() + REMIND_BEFORE) },
        },
        select: { id: true, title: true, dueAt: true, createdAt: true, leadId: true, lead: { select: { firstName: true, lastName: true, email: true, phone: true } } },
      }),
    ]);

    const later = (a: Date, b: Date) => (a > b ? a : b);
    const items: Item[] = [];

    for (const l of leads) {
      items.push({
        id: `lead_new:${l.id}`,
        type: 'lead_new',
        title: `New lead: ${leadDisplayName(l)}`,
        body: `From ${LEAD_SOURCE_LABELS[l.source]}${l.ownerId === userId ? ' · assigned to you' : ''}`,
        at: l.createdAt,
        href: `/app/leads/${l.id}`,
      });
    }
    for (const b of bookings) {
      items.push({
        id: `booking_new:${b.id}`,
        type: 'booking_new',
        title: `Meeting booked: ${b.inviteeName}`,
        body: `${b.title} · ${time(b.startAt)}`,
        at: b.createdAt,
        href: `/app/leads/${b.leadId}`,
      });
    }
    for (const b of soon) {
      const mins = Math.max(0, Math.round((b.startAt.getTime() - now.getTime()) / MIN));
      items.push({
        id: `meeting_soon:${b.id}`,
        type: 'meeting_soon',
        title: mins > 0 ? `Meeting in ${mins} min: ${b.inviteeName}` : `Meeting starting now: ${b.inviteeName}`,
        body: `${b.title} · ${clock(b.startAt)}`,
        at: later(new Date(b.startAt.getTime() - REMIND_BEFORE), b.createdAt),
        href: `/app/leads/${b.leadId}`,
      });
    }
    for (const t of tasks) {
      if (!t.dueAt) continue;
      const overdue = t.dueAt <= now;
      const who = t.lead ? ` · ${leadDisplayName(t.lead)}` : '';
      items.push({
        id: `${overdue ? 'task_overdue' : 'task_due'}:${t.id}`,
        type: overdue ? 'task_overdue' : 'task_due',
        title: overdue ? `Follow-up overdue: ${t.title}` : `Follow-up due at ${clock(t.dueAt)}: ${t.title}`,
        body: `Due ${time(t.dueAt)}${who}`,
        at: overdue ? t.dueAt : later(new Date(t.dueAt.getTime() - REMIND_BEFORE), t.createdAt),
        href: t.leadId ? `/app/leads/${t.leadId}` : '/app/tasks',
      });
    }

    const seen = membership?.notificationsSeenAt ?? null;
    const sorted = items
      .filter((i) => i.at <= now)
      .sort((a, b) => b.at.getTime() - a.at.getTime())
      .slice(0, MAX_ITEMS)
      .map((i) => ({ ...i, at: i.at.toISOString(), unread: !seen || i.at > seen }));
    return { items: sorted, unread: sorted.filter((i) => i.unread).length };
  }

  async markSeen(m: WorkspaceMembership): Promise<void> {
    await this.prisma.membership.update({ where: { id: m.id }, data: { notificationsSeenAt: new Date() } });
  }
}
