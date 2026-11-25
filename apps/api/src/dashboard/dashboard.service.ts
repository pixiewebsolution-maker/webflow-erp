import { Injectable } from '@nestjs/common';
import type { DashboardPeriod, DashboardSummary, LeadSource } from '@wtflo/shared';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { leadScope } from '../crm/lead-scope.js';
import type { WorkspaceMembership } from '../common/request.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** YYYY-MM-DD shifted by whole calendar days (no timezone involved). */
function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

const TEAM_SIZE = 5;
const num = (v: unknown) => (v ? Number(v) : 0);

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(m: WorkspaceMembership, days: DashboardPeriod, now = new Date()): Promise<DashboardSummary> {
    const { workspaceId, workspace } = m;
    const tz = workspace.timezone;
    const db = this.prisma.tenant;
    // Trial over and unpaid: counts only (of the few visible leads), no money.
    const showValues = m.access !== 'limited';

    const today = formatInTimeZone(now, tz, 'yyyy-MM-dd');
    const dates = Array.from({ length: days }, (_, i) => shiftDate(today, i - days + 1));
    const startOf = (date: string) => fromZonedTime(`${date}T00:00:00`, tz);
    const currentStart = startOf(dates[0]!);
    const previousStart = startOf(shiftDate(dates[0]!, -days));
    const current = { gte: currentStart, lte: now };
    const previous = { gte: previousStart, lt: currentStart };

    const leads = leadScope(m);
    const ownOnly = m.role === 'AGENT' && workspace.agentsSeeOwnLeadsOnly;
    const bookingWhere = {
      workspaceId,
      status: { in: ['CONFIRMED' as const, 'COMPLETED' as const, 'NO_SHOW' as const] },
      ...(ownOnly ? { hostUserId: m.userId } : {}),
    };
    const pipeline =
      (await db.pipeline.findFirst({ where: { workspaceId, isDefault: true }, include: { stages: { orderBy: { position: 'asc' } } } })) ??
      (await db.pipeline.findFirst({ where: { workspaceId }, orderBy: { position: 'asc' }, include: { stages: { orderBy: { position: 'asc' } } } }));

    const [
      recent,
      wonNow,
      wonBefore,
      meetingsNow,
      meetingsBefore,
      open,
      won,
      lost,
      byStage,
      ownedNow,
      wonByOwner,
      members,
    ] = await Promise.all([
      db.lead.findMany({ where: { ...leads, createdAt: { gte: previousStart } }, select: { createdAt: true, source: true } }),
      db.lead.aggregate({ where: { ...leads, wonAt: current }, _sum: { value: true } }),
      db.lead.aggregate({ where: { ...leads, wonAt: previous }, _sum: { value: true } }),
      db.booking.count({ where: { ...bookingWhere, createdAt: current } }),
      db.booking.count({ where: { ...bookingWhere, createdAt: previous } }),
      db.lead.count({ where: { ...leads, stage: { kind: 'OPEN' } } }),
      db.lead.count({ where: { ...leads, stage: { kind: 'WON' } } }),
      db.lead.count({ where: { ...leads, stage: { kind: 'LOST' } } }),
      pipeline
        ? db.lead.groupBy({ by: ['stageId'], where: { ...leads, pipelineId: pipeline.id }, _count: { _all: true }, _sum: { value: true } })
        : Promise.resolve([]),
      db.lead.groupBy({ by: ['ownerId'], where: { ...leads, createdAt: current, ownerId: { not: null } }, _count: { _all: true } }),
      db.lead.groupBy({ by: ['ownerId'], where: { ...leads, wonAt: current, ownerId: { not: null } }, _count: { _all: true }, _sum: { value: true } }),
      this.prisma.membership.findMany({ where: { workspaceId }, select: { userId: true, user: { select: { name: true } } } }),
    ]);

    // New leads: per day, this period vs the one before, and by source.
    const perDay = new Map(dates.map((d) => [d, 0]));
    const sources = new Map<LeadSource, number>();
    let newNow = 0;
    for (const l of recent) {
      if (l.createdAt < currentStart) continue;
      newNow += 1;
      const day = formatInTimeZone(l.createdAt, tz, 'yyyy-MM-dd');
      if (perDay.has(day)) perDay.set(day, perDay.get(day)! + 1);
      sources.set(l.source, (sources.get(l.source) ?? 0) + 1);
    }
    const newBefore = recent.length - newNow;

    const stageTotals = new Map(byStage.map((s) => [s.stageId, s]));
    const stages = (pipeline?.stages ?? []).map((s) => {
      const t = stageTotals.get(s.id);
      return {
        id: s.id,
        name: s.name,
        color: s.color,
        kind: s.kind,
        count: t?._count._all ?? 0,
        value: showValues ? num(t?._sum.value) : 0,
      };
    });

    const owned = new Map(ownedNow.map((o) => [o.ownerId!, o._count._all]));
    const wins = new Map(wonByOwner.map((o) => [o.ownerId!, o]));
    const team = members
      .map((mb) => ({
        userId: mb.userId,
        name: mb.user.name,
        leads: owned.get(mb.userId) ?? 0,
        won: wins.get(mb.userId)?._count._all ?? 0,
        wonValue: showValues ? num(wins.get(mb.userId)?._sum.value) : 0,
      }))
      .filter((t) => !ownOnly || t.userId === m.userId)
      .sort((a, b) => b.wonValue - a.wonValue || b.won - a.won || b.leads - a.leads || a.name.localeCompare(b.name))
      .slice(0, TEAM_SIZE);

    return {
      timezone: tz,
      currency: workspace.currency,
      days,
      wonValue: showValues ? { current: num(wonNow._sum.value), previous: num(wonBefore._sum.value) } : { current: 0, previous: 0 },
      newLeads: { current: newNow, previous: newBefore },
      meetings: { current: meetingsNow, previous: meetingsBefore },
      leadsPerDay: { current: newNow / days, previous: newBefore / days },
      leadsByDay: dates.map((date) => ({ date, count: perDay.get(date)! })),
      status: { open, won, lost },
      pipeline: pipeline
        ? {
            name: pipeline.name,
            openValue: stages.filter((s) => s.kind === 'OPEN').reduce((sum, s) => sum + s.value, 0),
            stages,
          }
        : null,
      team,
      sources: [...sources.entries()].map(([source, count]) => ({ source, count })).sort((a, b) => b.count - a.count),
    };
  }
}
