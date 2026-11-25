import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { JOBS, QUEUES } from '@wtflo/shared';
import { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service.js';
import type { TenantTx } from '../prisma/tenant-guard.js';
import { computeScore, type ScorableLead, type ScoringRuleLike } from './scoring.js';

export interface RescoreJob {
  workspaceId: string;
}

@Injectable()
export class ScoringService {
  private readonly logger = new Logger(ScoringService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(QUEUES.crm) private readonly queue: Queue,
  ) {}

  activeRules(workspaceId: string, db: TenantTx = this.prisma.tenant): Promise<ScoringRuleLike[]> {
    return db.scoringRule.findMany({ where: { workspaceId, active: true } });
  }

  score(rules: ScoringRuleLike[], lead: ScorableLead): number {
    return computeScore(rules, lead);
  }

  /** Recomputes one lead's score from current data. */
  async rescoreLead(workspaceId: string, leadId: string, db: TenantTx = this.prisma.tenant): Promise<number> {
    const [rules, lead] = await Promise.all([
      this.activeRules(workspaceId, db),
      db.lead.findFirstOrThrow({
        where: { id: leadId, workspaceId },
        include: { tags: { include: { tag: { select: { name: true } } } } },
      }),
    ]);
    const score = computeScore(rules, toScorable(lead));
    if (score !== lead.score) {
      await db.lead.update({ where: { id: leadId, workspaceId }, data: { score } });
    }
    return score;
  }

  /** Recomputes every lead in a workspace (after rules change). Runs in the worker. */
  async rescoreWorkspace(workspaceId: string): Promise<number> {
    const rules = await this.activeRules(workspaceId);
    let cursor: string | undefined;
    let changed = 0;
    for (;;) {
      const batch = await this.prisma.tenant.lead.findMany({
        where: { workspaceId, deletedAt: null },
        include: { tags: { include: { tag: { select: { name: true } } } } },
        orderBy: { id: 'asc' },
        take: 500,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      if (batch.length === 0) break;
      for (const lead of batch) {
        const score = computeScore(rules, toScorable(lead));
        if (score !== lead.score) {
          await this.prisma.tenant.lead.update({ where: { id: lead.id, workspaceId }, data: { score } });
          changed++;
        }
      }
      cursor = batch[batch.length - 1]!.id;
    }
    this.logger.log(`Rescored workspace ${workspaceId}: ${changed} leads changed`);
    return changed;
  }

  async enqueueRescore(workspaceId: string): Promise<void> {
    const job: RescoreJob = { workspaceId };
    await this.queue.add(JOBS.rescoreLeads, job, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: 100,
      removeOnFail: 500,
    });
  }
}

export function toScorable(lead: {
  source: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  value: unknown;
  customFields: unknown;
  tags: { tag: { name: string } }[];
}): ScorableLead {
  return {
    source: lead.source,
    email: lead.email,
    phone: lead.phone,
    company: lead.company,
    value: lead.value === null || lead.value === undefined ? null : Number(lead.value),
    tags: lead.tags.map((t) => t.tag.name),
    customFields: (lead.customFields ?? {}) as Record<string, unknown>,
  };
}
