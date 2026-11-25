import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@wtflo/db';
import type { CreateEventTypeInput, EventTypeResponse, UpdateEventTypeInput } from '@wtflo/shared';
import { slugify } from '../common/slug.js';
import type { WorkspaceMembership } from '../common/request.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { eventTypeInclude, toEventType } from './serializers.js';

@Injectable()
export class EventTypesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(m: WorkspaceMembership): Promise<EventTypeResponse[]> {
    const [rows, ws] = await Promise.all([
      this.prisma.tenant.eventType.findMany({
        where: { workspaceId: m.workspaceId },
        include: eventTypeInclude,
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      }),
      this.workspaceSlug(m.workspaceId),
    ]);
    return rows.map((r) => toEventType(r, ws));
  }

  async get(m: WorkspaceMembership, id: string): Promise<EventTypeResponse> {
    const row = await this.find(m.workspaceId, id);
    return toEventType(row, await this.workspaceSlug(m.workspaceId));
  }

  async create(m: WorkspaceMembership, input: CreateEventTypeInput): Promise<EventTypeResponse> {
    const { workspaceId } = m;
    await this.validateRefs(workspaceId, input);
    const slug = await this.uniqueSlug(workspaceId, input.slug ?? slugify(input.title));
    const count = await this.prisma.tenant.eventType.count({ where: { workspaceId } });
    const row = await this.prisma.tenant.eventType.create({
      data: {
        workspaceId,
        slug,
        title: input.title,
        description: input.description ?? null,
        durationMin: input.durationMin,
        bufferBeforeMin: input.bufferBeforeMin ?? 0,
        bufferAfterMin: input.bufferAfterMin ?? 0,
        minNoticeMin: input.minNoticeMin ?? 240,
        maxDaysAhead: input.maxDaysAhead ?? 30,
        slotStepMin: input.slotStepMin ?? 30,
        locationType: input.locationType ?? 'GOOGLE_MEET',
        locationValue: input.locationValue ?? null,
        questions: (input.questions ?? []) as Prisma.InputJsonValue,
        pipelineId: input.pipelineId ?? null,
        stageId: input.stageId ?? null,
        color: input.color ?? '#3b82f6',
        active: input.active ?? true,
        position: count,
        hosts: { create: [...new Set(input.hostIds)].map((userId) => ({ userId })) },
      },
      include: eventTypeInclude,
    });
    return toEventType(row, await this.workspaceSlug(workspaceId));
  }

  async update(m: WorkspaceMembership, id: string, input: UpdateEventTypeInput): Promise<EventTypeResponse> {
    const { workspaceId } = m;
    const existing = await this.find(workspaceId, id);
    await this.validateRefs(workspaceId, {
      hostIds: input.hostIds,
      pipelineId: input.pipelineId === undefined ? existing.pipelineId : input.pipelineId,
      stageId: input.stageId === undefined ? existing.stageId : input.stageId,
    });
    const slug = input.slug && input.slug !== existing.slug ? await this.uniqueSlug(workspaceId, input.slug, true) : undefined;

    const row = await this.prisma.tenant.$transaction(async (tx) => {
      if (input.hostIds) {
        await tx.eventType.update({
          where: { id, workspaceId },
          data: { hosts: { deleteMany: {}, create: [...new Set(input.hostIds)].map((userId) => ({ userId })) } },
        });
      }
      return tx.eventType.update({
        where: { id, workspaceId },
        data: {
          slug,
          title: input.title,
          description: input.description === undefined ? undefined : input.description,
          durationMin: input.durationMin,
          bufferBeforeMin: input.bufferBeforeMin,
          bufferAfterMin: input.bufferAfterMin,
          minNoticeMin: input.minNoticeMin,
          maxDaysAhead: input.maxDaysAhead,
          slotStepMin: input.slotStepMin,
          locationType: input.locationType,
          locationValue: input.locationValue === undefined ? undefined : input.locationValue,
          questions: input.questions as Prisma.InputJsonValue | undefined,
          pipelineId: input.pipelineId === undefined ? undefined : input.pipelineId,
          stageId: input.stageId === undefined ? undefined : input.stageId,
          color: input.color,
          active: input.active,
        },
        include: eventTypeInclude,
      });
    });
    return toEventType(row, await this.workspaceSlug(workspaceId));
  }

  /** Past bookings keep their data; future ones stay booked (they just lose the link to the type). */
  async remove(m: WorkspaceMembership, id: string): Promise<void> {
    await this.find(m.workspaceId, id);
    await this.prisma.tenant.eventType.delete({ where: { id, workspaceId: m.workspaceId } });
  }

  async find(workspaceId: string, id: string) {
    const row = await this.prisma.tenant.eventType.findFirst({ where: { id, workspaceId }, include: eventTypeInclude });
    if (!row) throw new NotFoundException('Booking page not found');
    return row;
  }

  private async validateRefs(
    workspaceId: string,
    input: { hostIds?: string[]; pipelineId?: string | null; stageId?: string | null },
  ) {
    if (input.hostIds) {
      const unique = [...new Set(input.hostIds)];
      const count = await this.prisma.membership.count({ where: { workspaceId, userId: { in: unique } } });
      if (count !== unique.length) throw new BadRequestException('Every host must be a member of this workspace');
    }
    if (input.stageId) {
      const stage = await this.prisma.tenant.stage.findFirst({ where: { id: input.stageId, workspaceId } });
      if (!stage) throw new BadRequestException('Stage not found');
      if (input.pipelineId && stage.pipelineId !== input.pipelineId) {
        throw new BadRequestException('That stage belongs to a different pipeline');
      }
    } else if (input.pipelineId) {
      const p = await this.prisma.tenant.pipeline.findFirst({ where: { id: input.pipelineId, workspaceId } });
      if (!p) throw new BadRequestException('Pipeline not found');
    }
  }

  private async uniqueSlug(workspaceId: string, wanted: string, strict = false): Promise<string> {
    const base = slugify(wanted).slice(0, 60) || 'meeting';
    let slug = base;
    for (let i = 2; await this.prisma.tenant.eventType.findFirst({ where: { workspaceId, slug }, select: { id: true } }); i++) {
      if (strict) throw new ConflictException('Another booking page already uses this link');
      slug = `${base}-${i}`;
    }
    return slug;
  }

  private async workspaceSlug(workspaceId: string): Promise<string> {
    const w = await this.prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { slug: true } });
    return w.slug;
  }
}
