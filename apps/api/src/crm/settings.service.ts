import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  fieldKeyFromLabel,
  STAGE_COLORS,
  type CreateCustomFieldInput,
  type CustomFieldResponse,
  type ScoringRuleInput,
  type ScoringRuleResponse,
  type TagInput,
  type TagResponse,
  type UpdateCustomFieldInput,
  type UpdateScoringRuleInput,
} from '@wtflo/shared';
import type { WorkspaceMembership } from '../common/request.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ScoringService } from './scoring.service.js';
import { toCustomField, toScoringRule, toTag } from './serializers.js';

const isUniqueError = (e: unknown) => (e as { code?: string }).code === 'P2002';

/** Tags, custom fields and scoring rules: the per-workspace building blocks of the CRM. */
@Injectable()
export class CrmSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scoring: ScoringService,
  ) {}

  // ------------------------------------------------------------- Tags

  async listTags(m: WorkspaceMembership): Promise<(TagResponse & { leadCount: number })[]> {
    const tags = await this.prisma.tenant.tag.findMany({
      where: { workspaceId: m.workspaceId },
      include: { _count: { select: { leads: { where: { lead: { deletedAt: null } } } } } },
      orderBy: { name: 'asc' },
    });
    return tags.map((t) => ({ ...toTag(t), leadCount: t._count.leads }));
  }

  async createTag(m: WorkspaceMembership, input: TagInput): Promise<TagResponse> {
    const count = await this.prisma.tenant.tag.count({ where: { workspaceId: m.workspaceId } });
    try {
      const tag = await this.prisma.tenant.tag.create({
        data: {
          workspaceId: m.workspaceId,
          name: input.name,
          color: input.color ?? STAGE_COLORS[count % STAGE_COLORS.length]!,
        },
      });
      return toTag(tag);
    } catch (e) {
      if (isUniqueError(e)) throw new ConflictException('A tag with this name already exists');
      throw e;
    }
  }

  async updateTag(m: WorkspaceMembership, id: string, input: Partial<TagInput>): Promise<TagResponse> {
    await this.findTag(m, id);
    try {
      const tag = await this.prisma.tenant.tag.update({
        where: { id, workspaceId: m.workspaceId },
        data: { name: input.name, color: input.color },
      });
      await this.scoring.enqueueRescore(m.workspaceId); // tag-name rules may now match differently
      return toTag(tag);
    } catch (e) {
      if (isUniqueError(e)) throw new ConflictException('A tag with this name already exists');
      throw e;
    }
  }

  async deleteTag(m: WorkspaceMembership, id: string): Promise<void> {
    await this.findTag(m, id);
    await this.prisma.tenant.tag.delete({ where: { id, workspaceId: m.workspaceId } });
    await this.scoring.enqueueRescore(m.workspaceId);
  }

  private async findTag(m: WorkspaceMembership, id: string) {
    const tag = await this.prisma.tenant.tag.findFirst({ where: { id, workspaceId: m.workspaceId } });
    if (!tag) throw new NotFoundException('Tag not found');
    return tag;
  }

  // ------------------------------------------------------------- Custom fields

  async listFields(m: WorkspaceMembership): Promise<CustomFieldResponse[]> {
    const fields = await this.prisma.tenant.customField.findMany({
      where: { workspaceId: m.workspaceId },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });
    return fields.map(toCustomField);
  }

  async createField(m: WorkspaceMembership, input: CreateCustomFieldInput): Promise<CustomFieldResponse> {
    const { workspaceId } = m;
    const existing = await this.prisma.tenant.customField.findMany({ where: { workspaceId }, select: { key: true } });
    if (existing.length >= 50) throw new BadRequestException('A workspace can have at most 50 custom fields');
    const taken = new Set(existing.map((f) => f.key));
    const base = fieldKeyFromLabel(input.label);
    let key = base;
    for (let i = 2; taken.has(key); i++) key = `${base}_${i}`;

    const field = await this.prisma.tenant.customField.create({
      data: {
        workspaceId,
        key,
        label: input.label,
        type: input.type,
        options: input.type === 'SELECT' ? [...new Set(input.options ?? [])] : [],
        position: existing.length,
      },
    });
    return toCustomField(field);
  }

  async updateField(m: WorkspaceMembership, id: string, input: UpdateCustomFieldInput): Promise<CustomFieldResponse> {
    const field = await this.findField(m, id);
    if (input.options && field.type !== 'SELECT') throw new BadRequestException('Only dropdown fields have options');
    if (input.options && input.options.length === 0) throw new BadRequestException('Keep at least one option');
    const updated = await this.prisma.tenant.customField.update({
      where: { id, workspaceId: m.workspaceId },
      data: {
        label: input.label,
        options: input.options ? [...new Set(input.options)] : undefined,
        position: input.position,
      },
    });
    return toCustomField(updated);
  }

  /** Deletes the field and removes its value from every lead. */
  async deleteField(m: WorkspaceMembership, id: string): Promise<void> {
    const field = await this.findField(m, id);
    await this.prisma.$transaction([
      // Raw SQL bypasses the tenant guard, so it is scoped by hand here.
      this.prisma.$executeRaw`UPDATE "Lead" SET "customFields" = "customFields" - ${field.key} WHERE "workspaceId" = ${m.workspaceId} AND "customFields" ? ${field.key}`,
      this.prisma.customField.delete({ where: { id: field.id } }),
    ]);
    await this.scoring.enqueueRescore(m.workspaceId);
  }

  private async findField(m: WorkspaceMembership, id: string) {
    const field = await this.prisma.tenant.customField.findFirst({ where: { id, workspaceId: m.workspaceId } });
    if (!field) throw new NotFoundException('Field not found');
    return field;
  }

  // ------------------------------------------------------------- Scoring rules

  async listRules(m: WorkspaceMembership): Promise<ScoringRuleResponse[]> {
    const rules = await this.prisma.tenant.scoringRule.findMany({
      where: { workspaceId: m.workspaceId },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });
    return rules.map(toScoringRule);
  }

  async createRule(m: WorkspaceMembership, input: ScoringRuleInput): Promise<ScoringRuleResponse> {
    const { workspaceId } = m;
    const count = await this.prisma.tenant.scoringRule.count({ where: { workspaceId } });
    if (count >= 100) throw new BadRequestException('A workspace can have at most 100 scoring rules');
    const rule = await this.prisma.tenant.scoringRule.create({
      data: {
        workspaceId,
        name: input.name,
        field: input.field,
        operator: input.operator,
        value: input.value ?? null,
        points: input.points,
        active: input.active ?? true,
        position: count,
      },
    });
    await this.scoring.enqueueRescore(workspaceId);
    return toScoringRule(rule);
  }

  async updateRule(m: WorkspaceMembership, id: string, input: UpdateScoringRuleInput): Promise<ScoringRuleResponse> {
    await this.findRule(m, id);
    const rule = await this.prisma.tenant.scoringRule.update({
      where: { id, workspaceId: m.workspaceId },
      data: {
        name: input.name,
        field: input.field,
        operator: input.operator,
        value: input.value === undefined ? undefined : (input.value ?? null),
        points: input.points,
        active: input.active,
      },
    });
    await this.scoring.enqueueRescore(m.workspaceId);
    return toScoringRule(rule);
  }

  async deleteRule(m: WorkspaceMembership, id: string): Promise<void> {
    await this.findRule(m, id);
    await this.prisma.tenant.scoringRule.delete({ where: { id, workspaceId: m.workspaceId } });
    await this.scoring.enqueueRescore(m.workspaceId);
  }

  private async findRule(m: WorkspaceMembership, id: string) {
    const rule = await this.prisma.tenant.scoringRule.findFirst({ where: { id, workspaceId: m.workspaceId } });
    if (!rule) throw new NotFoundException('Rule not found');
    return rule;
  }
}
