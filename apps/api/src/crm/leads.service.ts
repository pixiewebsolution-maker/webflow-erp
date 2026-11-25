import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@wtflo/db';
import {
  leadDisplayName,
  type ActivityResponse,
  type BoardQuery,
  type BoardResponse,
  type BulkLeadsInput,
  type CreateLeadInput,
  type LeadDetail,
  type LeadSummary,
  type ListLeadsQuery,
  type MoveLeadInput,
  type Paginated,
  type UpdateLeadInput,
} from '@wtflo/shared';
import { AuditService } from '../audit/audit.service.js';
import { isAdminRole, type WorkspaceMembership } from '../common/request.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { TenantTx } from '../prisma/tenant-guard.js';
import { logActivity } from './activity.js';
import { CustomFieldError, mergeCustomFields, sanitizeCustomFields } from './custom-field-values.js';
import { LeadIntakeService } from './lead-intake.service.js';
import { leadFilters, scopedLeadWhere } from './lead-scope.js';
import { PipelinesService } from './pipelines.service.js';
import { POSITION_GAP, positionBetween } from './positions.js';
import { ScoringService } from './scoring.service.js';
import {
  activityInclude,
  leadInclude,
  limitedDetail,
  limitedSummary,
  toActivity,
  toLeadDetail,
  toLeadSummary,
  type LeadWithRefs,
} from './serializers.js';

/** Fields whose change is recorded on the timeline as "updated". */
const TRACKED_FIELDS = ['firstName', 'lastName', 'email', 'phone', 'company', 'value', 'lostReason'] as const;

@Injectable()
export class LeadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly intake: LeadIntakeService,
    private readonly scoring: ScoringService,
    private readonly pipelines: PipelinesService,
    private readonly audit: AuditService,
  ) {}

  // ------------------------------------------------------------- Reading

  async board(m: WorkspaceMembership, pipelineId: string, q: BoardQuery): Promise<BoardResponse> {
    const pipeline = await this.pipelines.get(m, pipelineId);
    const filters = leadFilters(m, q);
    const base = scopedLeadWhere(m, filters, { pipelineId });

    const [totals, columns] = await Promise.all([
      this.prisma.tenant.lead.groupBy({
        by: ['stageId'],
        where: base,
        _count: { _all: true },
        _sum: { value: true },
      }),
      Promise.all(
        pipeline.stages.map((stage) =>
          this.prisma.tenant.lead.findMany({
            where: scopedLeadWhere(m, filters, { stageId: stage.id }),
            include: leadInclude,
            orderBy: [{ position: 'asc' }, { createdAt: 'desc' }],
            take: q.perStage + 1,
          }),
        ),
      ),
    ]);
    const totalBy = new Map(totals.map((t) => [t.stageId, t]));

    return {
      pipeline,
      columns: pipeline.stages.map((stage, i) => {
        const rows = columns[i]!;
        const t = totalBy.get(stage.id);
        return {
          stage,
          leads: rows.slice(0, q.perStage).map((r) => this.summary(m, r)),
          total: t?._count._all ?? 0,
          // Deal values are hidden once the trial is over and unpaid.
          totalValue: t?._sum.value && m.access !== 'limited' ? Number(t._sum.value) : 0,
          hasMore: rows.length > q.perStage,
        };
      }),
    };
  }

  async list(m: WorkspaceMembership, q: ListLeadsQuery): Promise<Paginated<LeadSummary>> {
    const where = scopedLeadWhere(m, leadFilters(m, q));
    const dir = q.order;
    const orderBy: Prisma.LeadOrderByWithRelationInput[] =
      q.sort === 'name'
        ? [{ firstName: { sort: dir, nulls: 'last' } }, { lastName: { sort: dir, nulls: 'last' } }]
        : q.sort === 'value'
          ? [{ value: { sort: dir, nulls: 'last' } }]
          : [{ [q.sort]: dir }];
    orderBy.push({ id: 'asc' });

    const [items, total] = await Promise.all([
      this.prisma.tenant.lead.findMany({
        where,
        include: leadInclude,
        orderBy,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.tenant.lead.count({ where }),
    ]);
    return { items: items.map((r) => this.summary(m, r)), total, page: q.page, pageSize: q.pageSize };
  }

  async get(m: WorkspaceMembership, leadId: string): Promise<LeadDetail> {
    const lead = await this.find(m, leadId);
    const openTaskCount = await this.prisma.tenant.task.count({
      where: { workspaceId: m.workspaceId, leadId, completedAt: null },
    });
    const detail = toLeadDetail(lead, openTaskCount);
    return m.access === 'limited' ? limitedDetail(detail) : detail;
  }

  private summary(m: WorkspaceMembership, row: LeadWithRefs): LeadSummary {
    const s = toLeadSummary(row);
    return m.access === 'limited' ? limitedSummary(s) : s;
  }

  /** For CSV export: everything matching the filters (capped). */
  async exportRows(m: WorkspaceMembership, q: ListLeadsQuery) {
    const where = scopedLeadWhere(m, leadFilters(m, q));
    const [leads, stages, pipelines, fields] = await Promise.all([
      this.prisma.tenant.lead.findMany({ where, include: leadInclude, orderBy: { createdAt: 'desc' }, take: 20_000 }),
      this.prisma.tenant.stage.findMany({ where: { workspaceId: m.workspaceId } }),
      this.prisma.tenant.pipeline.findMany({ where: { workspaceId: m.workspaceId } }),
      this.prisma.tenant.customField.findMany({ where: { workspaceId: m.workspaceId }, orderBy: { position: 'asc' } }),
    ]);
    return { leads, stages, pipelines, fields };
  }

  // ------------------------------------------------------------- Writing

  async create(m: WorkspaceMembership, input: CreateLeadInput): Promise<LeadDetail> {
    const ctx = { workspaceId: m.workspaceId, country: m.workspace.country, actorId: m.userId };
    const customFields = await this.cleanCustomFields(m.workspaceId, input.customFields);
    const data = this.intake.normalize(ctx, { ...input, customFields });
    if (input.phone && !data.phone) throw new BadRequestException("That phone number doesn't look right");

    const dup = await this.intake.findDuplicate(m.workspaceId, data.email, data.phone);
    if (dup) {
      throw new ConflictException({
        statusCode: 409,
        message: 'A lead with this email or phone already exists',
        duplicateOf: { id: dup.id, name: leadDisplayName(dup) },
      });
    }

    // Limited agents can only create leads they own (otherwise they couldn't see them).
    let ownerId = input.ownerId;
    if (m.role === 'AGENT' && m.workspace.agentsSeeOwnLeadsOnly) ownerId = m.userId;

    const lead = await this.intake.create(ctx, data, {
      source: 'MANUAL',
      pipelineId: input.pipelineId,
      stageId: input.stageId,
      ownerId,
    });
    return toLeadDetail(lead, 0);
  }

  async update(m: WorkspaceMembership, leadId: string, input: UpdateLeadInput): Promise<LeadDetail> {
    const { workspaceId } = m;
    const lead = await this.find(m, leadId);
    const data: Prisma.LeadUpdateInput = {};
    const changed: string[] = [];

    for (const key of TRACKED_FIELDS) {
      if (input[key] === undefined) continue;
      let next: unknown = input[key];
      if (key === 'phone') {
        next = this.intake.normalize({ workspaceId, country: m.workspace.country, actorId: null }, { phone: input.phone }).phone;
        if (input.phone && !next) throw new BadRequestException("That phone number doesn't look right");
      }
      const prev = key === 'value' ? (lead.value === null ? null : Number(lead.value)) : lead[key];
      if (prev !== next) {
        (data as Record<string, unknown>)[key] = next;
        changed.push(key);
      }
    }

    if ((data.email || data.phone) && changed.some((c) => c === 'email' || c === 'phone')) {
      const dup = await this.intake.findDuplicate(
        workspaceId,
        changed.includes('email') ? (data.email as string | null) : null,
        changed.includes('phone') ? (data.phone as string | null) : null,
      );
      if (dup && dup.id !== leadId) {
        throw new ConflictException({
          statusCode: 409,
          message: 'Another lead already has this email or phone',
          duplicateOf: { id: dup.id, name: leadDisplayName(dup) },
        });
      }
    }

    if (input.customFields) {
      const patch = await this.cleanCustomFields(workspaceId, input.customFields);
      if (Object.keys(patch).length) {
        data.customFields = mergeCustomFields((lead.customFields ?? {}) as Record<string, unknown>, patch);
        changed.push(...Object.keys(patch).map((k) => `custom:${k}`));
      }
    }

    let ownerChange: { from: string | null; to: string | null } | null = null;
    if (input.ownerId !== undefined && input.ownerId !== lead.ownerId) {
      if (input.ownerId) await this.intake.assertMember(workspaceId, input.ownerId);
      data.owner = input.ownerId ? { connect: { id: input.ownerId } } : { disconnect: true };
      ownerChange = { from: lead.ownerId, to: input.ownerId };
    }

    if (changed.length === 0 && !ownerChange) return this.get(m, leadId);

    await this.prisma.tenant.$transaction(async (tx) => {
      await tx.lead.update({ where: { id: leadId, workspaceId }, data });
      if (changed.length) {
        await logActivity(tx, { workspaceId, leadId, actorId: m.userId, type: 'UPDATED', payload: { fields: changed } });
      }
      if (ownerChange) {
        await logActivity(tx, { workspaceId, leadId, actorId: m.userId, type: 'ASSIGNED', payload: ownerChange });
      }
      await this.scoring.rescoreLead(workspaceId, leadId, tx);
    });
    return this.get(m, leadId);
  }

  async remove(m: WorkspaceMembership, leadId: string): Promise<void> {
    await this.find(m, leadId);
    await this.prisma.tenant.lead.update({
      where: { id: leadId, workspaceId: m.workspaceId },
      data: { deletedAt: new Date() },
    });
    await this.audit.log({ workspaceId: m.workspaceId, actorId: m.userId, action: 'lead.deleted', target: leadId });
  }

  /** Drag and drop: move to a stage (maybe another pipeline) and position between two cards. */
  async move(m: WorkspaceMembership, leadId: string, input: MoveLeadInput): Promise<LeadSummary> {
    const { workspaceId } = m;
    const lead = await this.find(m, leadId);
    const stage = await this.prisma.tenant.stage.findFirst({ where: { id: input.stageId, workspaceId } });
    if (!stage) throw new NotFoundException('Stage not found');
    const fromStage = lead.stageId !== stage.id
      ? await this.prisma.tenant.stage.findFirst({ where: { id: lead.stageId, workspaceId } })
      : null;

    await this.prisma.tenant.$transaction(async (tx) => {
      let position = await this.dropPosition(tx, workspaceId, stage.id, leadId, input);
      if (position === null) {
        await this.renumberStage(tx, workspaceId, stage.id, leadId);
        position = (await this.dropPosition(tx, workspaceId, stage.id, leadId, input)) ?? 0;
      }

      const data: Prisma.LeadUpdateInput = { position };
      if (fromStage) {
        const now = new Date();
        Object.assign(data, {
          stage: { connect: { id: stage.id } },
          pipeline: { connect: { id: stage.pipelineId } },
          stageEnteredAt: now,
          wonAt: stage.kind === 'WON' ? now : null,
          lostAt: stage.kind === 'LOST' ? now : null,
          ...(stage.kind !== 'LOST' ? { lostReason: null } : {}),
        });
      }
      await tx.lead.update({ where: { id: leadId, workspaceId }, data });

      if (fromStage) {
        await logActivity(tx, {
          workspaceId,
          leadId,
          actorId: m.userId,
          type: 'STAGE_CHANGED',
          payload: {
            from: { id: fromStage.id, name: fromStage.name },
            to: { id: stage.id, name: stage.name, kind: stage.kind },
          },
        });
        // Phase 4: send the stage's Conversions API event here.
      }
    });

    return toLeadSummary(await this.find(m, leadId));
  }

  async setTags(m: WorkspaceMembership, leadId: string, tagIds: string[]): Promise<LeadDetail> {
    const { workspaceId } = m;
    const lead = await this.find(m, leadId);
    const next = await this.intake.validTagIds(workspaceId, tagIds);
    const current = lead.tags.map((t) => t.tagId);
    const add = next.filter((t) => !current.includes(t));
    const remove = current.filter((t) => !next.includes(t));
    if (add.length === 0 && remove.length === 0) return this.get(m, leadId);

    const names = new Map(
      (await this.prisma.tenant.tag.findMany({ where: { workspaceId, id: { in: [...add, ...remove] } } })).map((t) => [
        t.id,
        t.name,
      ]),
    );
    await this.prisma.tenant.$transaction(async (tx) => {
      await tx.lead.update({
        where: { id: leadId, workspaceId },
        data: {
          tags: {
            deleteMany: remove.length ? { tagId: { in: remove } } : undefined,
            create: add.map((tagId) => ({ tagId })),
          },
        },
      });
      await logActivity(tx, {
        workspaceId,
        leadId,
        actorId: m.userId,
        type: 'TAGS_CHANGED',
        payload: {
          added: add.map((id) => names.get(id) ?? 'tag'),
          removed: remove.map((id) => names.get(id) ?? 'tag'),
        },
      });
      await this.scoring.rescoreLead(workspaceId, leadId, tx);
    });
    return this.get(m, leadId);
  }

  async bulk(m: WorkspaceMembership, input: BulkLeadsInput): Promise<{ updated: number }> {
    const { workspaceId } = m;
    const leads = await this.prisma.tenant.lead.findMany({
      where: scopedLeadWhere(m, { id: { in: input.ids } }),
      select: { id: true, ownerId: true, stageId: true },
    });
    if (leads.length === 0) return { updated: 0 };

    switch (input.action) {
      case 'delete': {
        if (!isAdminRole(m.role)) throw new ForbiddenException('Only owners and admins can delete leads');
        await this.prisma.tenant.lead.updateMany({
          where: { workspaceId, id: { in: leads.map((l) => l.id) } },
          data: { deletedAt: new Date() },
        });
        await this.audit.log({ workspaceId, actorId: m.userId, action: 'lead.bulk_deleted', meta: { count: leads.length } });
        return { updated: leads.length };
      }
      case 'assign': {
        if (input.ownerId) await this.intake.assertMember(workspaceId, input.ownerId);
        const targets = leads.filter((l) => l.ownerId !== input.ownerId);
        await this.prisma.tenant.$transaction(async (tx) => {
          await tx.lead.updateMany({
            where: { workspaceId, id: { in: targets.map((l) => l.id) } },
            data: { ownerId: input.ownerId },
          });
          for (const l of targets) {
            await logActivity(tx, {
              workspaceId,
              leadId: l.id,
              actorId: m.userId,
              type: 'ASSIGNED',
              payload: { from: l.ownerId, to: input.ownerId },
            });
          }
        });
        return { updated: targets.length };
      }
      case 'move': {
        let count = 0;
        for (const l of leads) {
          if (l.stageId === input.stageId) continue;
          await this.move(m, l.id, { stageId: input.stageId });
          count++;
        }
        return { updated: count };
      }
      case 'addTag': {
        await this.intake.validTagIds(workspaceId, [input.tagId]);
        const already = await this.prisma.tenant.lead.findMany({
          where: { workspaceId, id: { in: leads.map((l) => l.id) }, tags: { some: { tagId: input.tagId } } },
          select: { id: true },
        });
        const skip = new Set(already.map((a) => a.id));
        const targets = leads.filter((l) => !skip.has(l.id));
        for (const l of targets) {
          const current = await this.prisma.tenant.lead.findFirstOrThrow({
            where: { id: l.id, workspaceId },
            select: { tags: { select: { tagId: true } } },
          });
          await this.setTags(m, l.id, [...current.tags.map((t) => t.tagId), input.tagId]);
        }
        return { updated: targets.length };
      }
    }
  }

  // ------------------------------------------------------------- Timeline & notes

  async activities(m: WorkspaceMembership, leadId: string): Promise<ActivityResponse[]> {
    await this.find(m, leadId);
    const rows = await this.prisma.tenant.activity.findMany({
      where: { workspaceId: m.workspaceId, leadId },
      include: activityInclude,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map(toActivity);
  }

  async addNote(m: WorkspaceMembership, leadId: string, body: string): Promise<ActivityResponse> {
    await this.find(m, leadId);
    const { workspaceId } = m;
    const activity = await this.prisma.tenant.$transaction(async (tx) => {
      const a = await tx.activity.create({
        data: { workspaceId, leadId, actorId: m.userId, type: 'NOTE', payload: { body } },
        include: activityInclude,
      });
      await tx.lead.update({ where: { id: leadId, workspaceId }, data: { lastActivityAt: new Date() } });
      return a;
    });
    return toActivity(activity);
  }

  async updateNote(m: WorkspaceMembership, leadId: string, noteId: string, body: string): Promise<ActivityResponse> {
    const note = await this.findNote(m, leadId, noteId);
    if (note.actorId !== m.userId) throw new ForbiddenException('You can only edit your own notes');
    const updated = await this.prisma.tenant.activity.update({
      where: { id: noteId, workspaceId: m.workspaceId },
      data: { payload: { body, edited: true } },
      include: activityInclude,
    });
    return toActivity(updated);
  }

  async deleteNote(m: WorkspaceMembership, leadId: string, noteId: string): Promise<void> {
    const note = await this.findNote(m, leadId, noteId);
    if (note.actorId !== m.userId && !isAdminRole(m.role)) {
      throw new ForbiddenException('You can only delete your own notes');
    }
    await this.prisma.tenant.activity.delete({ where: { id: noteId, workspaceId: m.workspaceId } });
  }

  // ------------------------------------------------------------- Helpers

  async find(m: WorkspaceMembership, leadId: string): Promise<LeadWithRefs> {
    const lead = await this.prisma.tenant.lead.findFirst({
      where: scopedLeadWhere(m, { id: leadId }),
      include: leadInclude,
    });
    if (!lead) throw new NotFoundException('Lead not found');
    return lead;
  }

  private async findNote(m: WorkspaceMembership, leadId: string, noteId: string) {
    await this.find(m, leadId);
    const note = await this.prisma.tenant.activity.findFirst({
      where: { id: noteId, workspaceId: m.workspaceId, leadId, type: 'NOTE' },
    });
    if (!note) throw new NotFoundException('Note not found');
    return note;
  }

  private async cleanCustomFields(workspaceId: string, values: Record<string, unknown> | undefined) {
    if (!values || Object.keys(values).length === 0) return {};
    const defs = await this.prisma.tenant.customField.findMany({ where: { workspaceId } });
    try {
      return sanitizeCustomFields(defs, values);
    } catch (err) {
      if (err instanceof CustomFieldError) throw new BadRequestException(err.message);
      throw err;
    }
  }

  /** Position from the neighbours the client named. Missing neighbours fall back to top/bottom. */
  private async dropPosition(
    tx: TenantTx,
    workspaceId: string,
    stageId: string,
    leadId: string,
    input: MoveLeadInput,
  ): Promise<number | null> {
    const neighbour = async (id: string | null | undefined) =>
      id && id !== leadId
        ? tx.lead.findFirst({ where: { id, workspaceId, stageId }, select: { position: true } })
        : null;
    const [above, below] = await Promise.all([neighbour(input.aboveLeadId), neighbour(input.belowLeadId)]);

    if (!above && !below) {
      if (input.aboveLeadId === undefined && input.belowLeadId === undefined) {
        // No neighbours given (e.g. bulk move): put it at the top.
        const top = await tx.lead.aggregate({
          where: { workspaceId, stageId, id: { not: leadId } },
          _min: { position: true },
        });
        return (top._min.position ?? POSITION_GAP) - POSITION_GAP;
      }
      if (input.aboveLeadId) {
        const bottom = await tx.lead.aggregate({
          where: { workspaceId, stageId, id: { not: leadId } },
          _max: { position: true },
        });
        return (bottom._max.position ?? -POSITION_GAP) + POSITION_GAP;
      }
    }
    return positionBetween(above?.position ?? null, below?.position ?? null);
  }

  /** Spreads a column's cards out evenly when two are too close to drop between. */
  private async renumberStage(tx: TenantTx, workspaceId: string, stageId: string, exceptId: string) {
    const rows = await tx.lead.findMany({
      where: { workspaceId, stageId, id: { not: exceptId } },
      orderBy: [{ position: 'asc' }, { createdAt: 'desc' }],
      select: { id: true },
    });
    for (const [i, row] of rows.entries()) {
      await tx.lead.update({ where: { id: row.id, workspaceId }, data: { position: i * POSITION_GAP } });
    }
  }
}
