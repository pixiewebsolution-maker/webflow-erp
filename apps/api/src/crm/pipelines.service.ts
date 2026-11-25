import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, Stage, StageKind } from '@wtflo/db';
import type {
  CreatePipelineInput,
  DeleteStageInput,
  PipelineResponse,
  StageInput,
  StageResponse,
  UpdatePipelineInput,
  UpdateStageInput,
} from '@wtflo/shared';
import { STAGE_COLORS } from '@wtflo/shared';
import { AuditService } from '../audit/audit.service.js';
import type { WorkspaceMembership } from '../common/request.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { createPipelineWithStages, DEFAULT_STAGES, ensureDefaultPipeline } from './defaults.js';
import { toPipeline, toStage } from './serializers.js';

/** Won/lost dates follow the stage: set from now in a Won or Lost stage, cleared in an open one. */
function outcomeDates(kind: StageKind, now: Date): Prisma.LeadUpdateManyMutationInput {
  return {
    wonAt: kind === 'WON' ? now : null,
    lostAt: kind === 'LOST' ? now : null,
    ...(kind !== 'LOST' ? { lostReason: null } : {}),
  };
}

@Injectable()
export class PipelinesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(m: WorkspaceMembership): Promise<PipelineResponse[]> {
    await ensureDefaultPipeline(this.prisma, m.workspaceId);
    const [pipelines, counts] = await Promise.all([
      this.prisma.tenant.pipeline.findMany({
        where: { workspaceId: m.workspaceId },
        include: { stages: true },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.tenant.lead.groupBy({
        by: ['pipelineId'],
        where: { workspaceId: m.workspaceId, deletedAt: null },
        _count: { _all: true },
      }),
    ]);
    const countBy = new Map(counts.map((c) => [c.pipelineId, c._count._all]));
    return pipelines.map((p) => toPipeline(p, countBy.get(p.id) ?? 0));
  }

  async get(m: WorkspaceMembership, pipelineId: string): Promise<PipelineResponse> {
    const p = await this.prisma.tenant.pipeline.findFirst({
      where: { id: pipelineId, workspaceId: m.workspaceId },
      include: { stages: true },
    });
    if (!p) throw new NotFoundException('Pipeline not found');
    const leadCount = await this.prisma.tenant.lead.count({
      where: { workspaceId: m.workspaceId, pipelineId, deletedAt: null },
    });
    return toPipeline(p, leadCount);
  }

  async create(m: WorkspaceMembership, input: CreatePipelineInput): Promise<PipelineResponse> {
    const { workspaceId } = m;
    await ensureDefaultPipeline(this.prisma, workspaceId);
    const last = await this.prisma.tenant.pipeline.aggregate({ where: { workspaceId }, _max: { position: true } });
    const stages = input.stages
      ? input.stages.map((s, i) => ({
          name: s.name,
          color: s.color ?? STAGE_COLORS[i % STAGE_COLORS.length]!,
          kind: s.kind ?? 'OPEN',
          capiEventName: s.capiEventName ?? null,
        }))
      : DEFAULT_STAGES;
    const pipeline = await this.prisma.$transaction((tx) =>
      createPipelineWithStages(tx, workspaceId, {
        name: input.name,
        isDefault: false,
        position: (last._max.position ?? 0) + 1,
        stages,
      }),
    );
    await this.audit.log({ workspaceId, actorId: m.userId, action: 'pipeline.created', target: pipeline.id });
    return this.get(m, pipeline.id);
  }

  async update(m: WorkspaceMembership, pipelineId: string, input: UpdatePipelineInput): Promise<PipelineResponse> {
    const { workspaceId } = m;
    await this.get(m, pipelineId);

    if (input.assigneeIds) {
      const unique = [...new Set(input.assigneeIds)];
      const members = await this.prisma.membership.count({ where: { workspaceId, userId: { in: unique } } });
      if (members !== unique.length) throw new BadRequestException('Everyone in the rotation must be a workspace member');
      input = { ...input, assigneeIds: unique };
    }

    await this.prisma.tenant.$transaction(async (tx) => {
      if (input.isDefault) {
        await tx.pipeline.updateMany({ where: { workspaceId, isDefault: true }, data: { isDefault: false } });
      }
      await tx.pipeline.update({
        where: { id: pipelineId, workspaceId },
        data: {
          name: input.name,
          isDefault: input.isDefault,
          assignmentMode: input.assignmentMode,
          assigneeIds: input.assigneeIds,
        },
      });
    });
    return this.get(m, pipelineId);
  }

  async remove(m: WorkspaceMembership, pipelineId: string): Promise<void> {
    const { workspaceId } = m;
    const p = await this.get(m, pipelineId);
    if (p.isDefault) throw new BadRequestException('Make another pipeline the default before deleting this one');
    if (p.leadCount > 0) {
      throw new BadRequestException(`This pipeline still has ${p.leadCount} leads. Move or delete them first.`);
    }
    await this.prisma.tenant.$transaction(async (tx) => {
      // Soft-deleted leads still reference the pipeline: remove them for good.
      await tx.lead.deleteMany({ where: { workspaceId, pipelineId } });
      await tx.pipeline.delete({ where: { id: pipelineId, workspaceId } });
    });
    await this.audit.log({ workspaceId, actorId: m.userId, action: 'pipeline.deleted', target: pipelineId, meta: { name: p.name } });
  }

  // ------------------------------------------------------------- Stages

  async addStage(m: WorkspaceMembership, pipelineId: string, input: StageInput): Promise<StageResponse> {
    const { workspaceId } = m;
    const p = await this.get(m, pipelineId);
    if (p.stages.length >= 30) throw new BadRequestException('A pipeline can have at most 30 stages');
    const stage = await this.prisma.tenant.stage.create({
      data: {
        workspaceId,
        pipelineId,
        name: input.name,
        color: input.color ?? STAGE_COLORS[p.stages.length % STAGE_COLORS.length]!,
        kind: input.kind ?? 'OPEN',
        capiEventName: input.capiEventName ?? null,
        position: p.stages.length,
      },
    });
    return toStage(stage);
  }

  async updateStage(
    m: WorkspaceMembership,
    pipelineId: string,
    stageId: string,
    input: UpdateStageInput,
  ): Promise<StageResponse> {
    const { workspaceId } = m;
    const before = await this.findStage(workspaceId, pipelineId, stageId);
    const stage = await this.prisma.tenant.$transaction(async (tx) => {
      const updated = await tx.stage.update({
        where: { id: stageId, workspaceId },
        data: {
          name: input.name,
          color: input.color,
          kind: input.kind,
          capiEventName: input.capiEventName === undefined ? undefined : input.capiEventName,
        },
      });
      // Turning a stage into Won (or Lost, or back to open) changes what its leads count as.
      if (input.kind && input.kind !== before.kind) {
        await tx.lead.updateMany({ where: { workspaceId, stageId }, data: outcomeDates(input.kind, new Date()) });
      }
      return updated;
    });
    return toStage(stage);
  }

  async reorderStages(m: WorkspaceMembership, pipelineId: string, stageIds: string[]): Promise<PipelineResponse> {
    const { workspaceId } = m;
    const p = await this.get(m, pipelineId);
    const current = new Set(p.stages.map((s) => s.id));
    if (stageIds.length !== current.size || !stageIds.every((id) => current.has(id))) {
      throw new BadRequestException('Send every stage of this pipeline exactly once');
    }
    await this.prisma.tenant.$transaction(
      stageIds.map((id, position) =>
        this.prisma.tenant.stage.update({ where: { id, workspaceId }, data: { position } }),
      ),
    );
    return this.get(m, pipelineId);
  }

  async removeStage(
    m: WorkspaceMembership,
    pipelineId: string,
    stageId: string,
    input: DeleteStageInput,
  ): Promise<void> {
    const { workspaceId } = m;
    const p = await this.get(m, pipelineId);
    if (p.stages.length <= 1) throw new BadRequestException('A pipeline needs at least one stage');

    const leadCount = await this.prisma.tenant.lead.count({ where: { workspaceId, stageId, deletedAt: null } });
    if (leadCount > 0 && !input.moveToStageId) {
      throw new BadRequestException(`This stage has ${leadCount} leads. Choose a stage to move them to.`);
    }
    const removed = await this.findStage(workspaceId, pipelineId, stageId);
    let target: Stage | null = null;
    if (input.moveToStageId) {
      if (input.moveToStageId === stageId) throw new BadRequestException('Choose a different stage');
      target = await this.findStage(workspaceId, pipelineId, input.moveToStageId);
    }

    await this.prisma.tenant.$transaction(async (tx) => {
      if (target) {
        const now = new Date();
        await tx.lead.updateMany({
          where: { workspaceId, stageId },
          data: {
            stageId: target.id,
            stageEnteredAt: now,
            // Moved into a stage of another kind: won/lost from now, or open again.
            ...(target.kind !== removed.kind ? outcomeDates(target.kind, now) : {}),
          },
        });
      } else {
        await tx.lead.deleteMany({ where: { workspaceId, stageId } }); // only soft-deleted leads remain
      }
      await tx.stage.delete({ where: { id: stageId, workspaceId } });
      const rest = await tx.stage.findMany({ where: { workspaceId, pipelineId }, orderBy: { position: 'asc' } });
      for (const [i, s] of rest.entries()) {
        if (s.position !== i) await tx.stage.update({ where: { id: s.id, workspaceId }, data: { position: i } });
      }
    });
  }

  private async findStage(workspaceId: string, pipelineId: string, stageId: string) {
    const stage = await this.prisma.tenant.stage.findFirst({ where: { id: stageId, workspaceId, pipelineId } });
    if (!stage) throw new NotFoundException('Stage not found');
    return stage;
  }
}
