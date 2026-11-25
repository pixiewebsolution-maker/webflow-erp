import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { LeadSource, Pipeline, Prisma, StageKind } from '@wtflo/db';
import { normalizeEmail, normalizePhone } from '@wtflo/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import type { TenantTx } from '../prisma/tenant-guard.js';
import { logActivity } from './activity.js';
import type { FieldValue } from './custom-field-values.js';
import { ensureDefaultPipeline } from './defaults.js';
import { POSITION_GAP } from './positions.js';
import { ScoringService, toScorable } from './scoring.service.js';
import { leadInclude, type LeadWithRefs } from './serializers.js';

export interface IntakeContext {
  workspaceId: string;
  /** Workspace country, for reading phone numbers without a country code. */
  country: string | null;
  /** Who is adding the lead (null for system sources like Meta). */
  actorId: string | null;
}

/** Lead fields from any source. customFields must already be sanitized. */
export interface IntakeData {
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
  company?: string | null;
  value?: number | null;
  customFields?: Record<string, FieldValue>;
  tagIds?: string[];
  metaLeadId?: string | null;
  metaFormId?: string | null;
  metaPageId?: string | null;
  metaAdId?: string | null;
  metaAdsetId?: string | null;
  metaCampaignId?: string | null;
  utm?: Record<string, string> | null;
  /** Extra details for the timeline entry (e.g. the Meta form name and all its answers). */
  activityExtra?: Prisma.InputJsonObject;
}

export interface IntakeOptions {
  source: LeadSource;
  pipelineId?: string;
  stageId?: string;
  /** undefined = use the pipeline's assignment rule; null = leave unassigned. */
  ownerId?: string | null;
}

/**
 * The single way leads enter the CRM (manual, import, and later Meta / booking / WhatsApp).
 * Handles cleanup, duplicate detection, stage placement, round-robin assignment and scoring.
 */
@Injectable()
export class LeadIntakeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scoring: ScoringService,
  ) {}

  normalize(ctx: IntakeContext, data: IntakeData): IntakeData {
    return {
      ...data,
      email: normalizeEmail(data.email),
      phone: normalizePhone(data.phone, ctx.country),
    };
  }

  /** An existing (not deleted) lead with the same email or phone, if any. */
  async findDuplicate(
    workspaceId: string,
    email: string | null | undefined,
    phone: string | null | undefined,
    db: TenantTx = this.prisma.tenant,
  ): Promise<LeadWithRefs | null> {
    const or: Prisma.LeadWhereInput[] = [];
    if (email) or.push({ email });
    if (phone) or.push({ phone });
    if (or.length === 0) return null;
    const candidates = await db.lead.findMany({
      where: { workspaceId, deletedAt: null, OR: or },
      include: leadInclude,
      orderBy: { createdAt: 'asc' },
      take: 10,
    });
    // Best match first: same email and phone, then same email (more specific than a shared
    // office/family phone), then same phone. Ties go to the oldest lead.
    const rank = (l: LeadWithRefs) => (email && l.email === email ? 2 : 0) + (phone && l.phone === phone ? 1 : 0);
    return candidates.sort((a, b) => rank(b) - rank(a))[0] ?? null;
  }

  /** Creates a lead, or merges into an existing one with the same email/phone. */
  async intake(
    ctx: IntakeContext,
    raw: IntakeData,
    opts: IntakeOptions,
  ): Promise<{ lead: LeadWithRefs; outcome: 'created' | 'merged' }> {
    const data = this.normalize(ctx, raw);
    if (!data.firstName && !data.lastName && !data.email && !data.phone) {
      throw new BadRequestException('A lead needs a name, email or phone');
    }
    const existing = await this.findDuplicate(ctx.workspaceId, data.email, data.phone);
    if (existing) {
      return { lead: await this.mergeInto(ctx, existing, data, opts.source), outcome: 'merged' };
    }
    return { lead: await this.create(ctx, data, opts), outcome: 'created' };
  }

  /** Creates a new lead. `data` must already be normalized. */
  async create(ctx: IntakeContext, data: IntakeData, opts: IntakeOptions): Promise<LeadWithRefs> {
    const { workspaceId } = ctx;
    const { pipeline, stageId, stageKind } = await this.resolveTarget(workspaceId, opts.pipelineId, opts.stageId);

    let ownerId: string | null;
    if (opts.ownerId === undefined) ownerId = await this.nextRoundRobinOwner(pipeline);
    else {
      ownerId = opts.ownerId;
      if (ownerId) await this.assertMember(workspaceId, ownerId);
    }

    const tagIds = await this.validTagIds(workspaceId, data.tagIds ?? []);

    return this.prisma.tenant.$transaction(async (tx) => {
      const top = await tx.lead.aggregate({ where: { workspaceId, stageId }, _min: { position: true } });
      const position = (top._min.position ?? POSITION_GAP) - POSITION_GAP;
      // Added straight into Won or Lost (e.g. the + on that column): it counts as won/lost from now.
      const now = new Date();

      const created = await tx.lead.create({
        data: {
          workspaceId,
          pipelineId: pipeline.id,
          stageId,
          ownerId,
          source: opts.source,
          firstName: data.firstName ?? null,
          lastName: data.lastName ?? null,
          email: data.email ?? null,
          phone: data.phone ?? null,
          company: data.company ?? null,
          value: data.value ?? null,
          customFields: data.customFields ?? {},
          position,
          wonAt: stageKind === 'WON' ? now : null,
          lostAt: stageKind === 'LOST' ? now : null,
          createdById: ctx.actorId,
          metaLeadId: data.metaLeadId ?? null,
          metaFormId: data.metaFormId ?? null,
          metaPageId: data.metaPageId ?? null,
          metaAdId: data.metaAdId ?? null,
          metaAdsetId: data.metaAdsetId ?? null,
          metaCampaignId: data.metaCampaignId ?? null,
          utm: data.utm ?? undefined,
          tags: { create: tagIds.map((tagId) => ({ tagId })) },
        },
        include: { ...leadInclude },
      });

      const rules = await this.scoring.activeRules(workspaceId, tx);
      const score = this.scoring.score(rules, toScorable(created));
      if (score !== 0) await tx.lead.update({ where: { id: created.id, workspaceId }, data: { score } });

      await logActivity(tx, {
        workspaceId,
        leadId: created.id,
        actorId: ctx.actorId,
        type: 'LEAD_CREATED',
        payload: { source: opts.source, ownerId, ...data.activityExtra },
      });

      return tx.lead.findFirstOrThrow({ where: { id: created.id, workspaceId }, include: leadInclude });
    });
  }

  /** A repeat submission: fill in fields the lead is missing, add tags, note it on the timeline. */
  private async mergeInto(
    ctx: IntakeContext,
    existing: LeadWithRefs,
    data: IntakeData,
    source: LeadSource,
  ): Promise<LeadWithRefs> {
    const { workspaceId } = ctx;
    const fill: Prisma.LeadUpdateInput = {};
    const filled: string[] = [];
    for (const key of ['firstName', 'lastName', 'email', 'phone', 'company'] as const) {
      if (!existing[key] && data[key]) {
        fill[key] = data[key];
        filled.push(key);
      }
    }
    if (existing.value === null && data.value != null) {
      fill.value = data.value;
      filled.push('value');
    }
    const existingCustom = (existing.customFields ?? {}) as Record<string, unknown>;
    const newCustom: Record<string, FieldValue> = {};
    for (const [k, v] of Object.entries(data.customFields ?? {})) {
      if (v !== null && (existingCustom[k] === undefined || existingCustom[k] === null)) newCustom[k] = v;
    }
    if (Object.keys(newCustom).length) {
      fill.customFields = { ...existingCustom, ...newCustom } as Prisma.InputJsonValue;
      filled.push(...Object.keys(newCustom).map((k) => `custom:${k}`));
    }

    const tagIds = await this.validTagIds(workspaceId, data.tagIds ?? []);
    const haveTags = new Set(existing.tags.map((t) => t.tagId));
    const addTags = tagIds.filter((t) => !haveTags.has(t));

    await this.prisma.tenant.$transaction(async (tx) => {
      if (filled.length || addTags.length) {
        await tx.lead.update({
          where: { id: existing.id, workspaceId },
          data: { ...fill, tags: addTags.length ? { create: addTags.map((tagId) => ({ tagId })) } : undefined },
        });
      }
      await logActivity(tx, {
        workspaceId,
        leadId: existing.id,
        actorId: ctx.actorId,
        type: 'DUPLICATE_SUBMISSION',
        payload: { source, filled, ...data.activityExtra },
      });
      await this.scoring.rescoreLead(workspaceId, existing.id, tx);
    });

    return this.prisma.tenant.lead.findFirstOrThrow({ where: { id: existing.id, workspaceId }, include: leadInclude });
  }

  /**
   * Moves a lead to a stage (top of the column) unless it's already there or already won.
   * Used by bookings ("Meeting booked"). Logs the change on the timeline.
   */
  async placeInStage(workspaceId: string, leadId: string, stageId: string, actorId: string | null): Promise<void> {
    const [lead, stage] = await Promise.all([
      this.prisma.tenant.lead.findFirst({ where: { id: leadId, workspaceId }, include: { stage: true } }),
      this.prisma.tenant.stage.findFirst({ where: { id: stageId, workspaceId } }),
    ]);
    if (!lead || !stage || lead.stageId === stage.id || lead.stage.kind === 'WON') return;
    await this.prisma.tenant.$transaction(async (tx) => {
      const top = await tx.lead.aggregate({ where: { workspaceId, stageId }, _min: { position: true } });
      const now = new Date();
      await tx.lead.update({
        where: { id: leadId, workspaceId },
        data: {
          stageId,
          pipelineId: stage.pipelineId,
          position: (top._min.position ?? POSITION_GAP) - POSITION_GAP,
          stageEnteredAt: now,
          wonAt: stage.kind === 'WON' ? now : null,
          lostAt: stage.kind === 'LOST' ? now : null,
          lostReason: stage.kind === 'LOST' ? lead.lostReason : null,
        },
      });
      await logActivity(tx, {
        workspaceId,
        leadId,
        actorId,
        type: 'STAGE_CHANGED',
        payload: {
          from: { id: lead.stage.id, name: lead.stage.name },
          to: { id: stage.id, name: stage.name, kind: stage.kind },
        },
      });
    });
  }

  /** Picks the pipeline and stage for a new lead. Defaults: default pipeline, its first open stage. */
  async resolveTarget(
    workspaceId: string,
    pipelineId?: string,
    stageId?: string,
  ): Promise<{ pipeline: Pipeline; stageId: string; stageKind: StageKind }> {
    await ensureDefaultPipeline(this.prisma, workspaceId);

    if (stageId) {
      const stage = await this.prisma.tenant.stage.findFirst({
        where: { id: stageId, workspaceId },
        include: { pipeline: true },
      });
      if (!stage) throw new NotFoundException('Stage not found');
      if (pipelineId && stage.pipelineId !== pipelineId) {
        throw new BadRequestException('That stage belongs to a different pipeline');
      }
      return { pipeline: stage.pipeline, stageId: stage.id, stageKind: stage.kind };
    }

    const pipeline = pipelineId
      ? await this.prisma.tenant.pipeline.findFirst({ where: { id: pipelineId, workspaceId } })
      : await this.prisma.tenant.pipeline.findFirst({
          where: { workspaceId },
          orderBy: [{ isDefault: 'desc' }, { position: 'asc' }],
        });
    if (!pipeline) throw new NotFoundException('Pipeline not found');

    const stages = await this.prisma.tenant.stage.findMany({
      where: { workspaceId, pipelineId: pipeline.id },
      orderBy: { position: 'asc' },
    });
    const first = stages.find((s) => s.kind === 'OPEN') ?? stages[0];
    if (!first) throw new BadRequestException('This pipeline has no stages');
    return { pipeline, stageId: first.id, stageKind: first.kind };
  }

  /** Next owner in the pipeline's rotation, skipping people who left the workspace. */
  async nextRoundRobinOwner(pipeline: Pipeline): Promise<string | null> {
    if (pipeline.assignmentMode !== 'ROUND_ROBIN' || pipeline.assigneeIds.length === 0) return null;
    const members = await this.prisma.membership.findMany({
      where: { workspaceId: pipeline.workspaceId, userId: { in: pipeline.assigneeIds } },
      select: { userId: true },
    });
    const memberIds = new Set(members.map((m) => m.userId));
    const rotation = pipeline.assigneeIds.filter((id) => memberIds.has(id));
    if (rotation.length === 0) return null;
    // Atomic increment, so simultaneous leads still rotate fairly.
    const { assignCounter } = await this.prisma.tenant.pipeline.update({
      where: { id: pipeline.id, workspaceId: pipeline.workspaceId },
      data: { assignCounter: { increment: 1 } },
      select: { assignCounter: true },
    });
    return rotation[(assignCounter - 1) % rotation.length]!;
  }

  async assertMember(workspaceId: string, userId: string): Promise<void> {
    const m = await this.prisma.membership.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
      select: { id: true },
    });
    if (!m) throw new BadRequestException('That person is not a member of this workspace');
  }

  async validTagIds(workspaceId: string, tagIds: string[]): Promise<string[]> {
    const unique = [...new Set(tagIds)];
    if (unique.length === 0) return [];
    const found = await this.prisma.tenant.tag.findMany({
      where: { workspaceId, id: { in: unique } },
      select: { id: true },
    });
    if (found.length !== unique.length) throw new BadRequestException('One or more tags were not found');
    return unique;
  }
}
