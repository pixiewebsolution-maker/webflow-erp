import type { Prisma } from '@wtflo/db';
import {
  leadDisplayName,
  type ActivityResponse,
  type ActivityType,
  type CustomFieldResponse,
  type LeadDetail,
  type LeadImportResponse,
  type LeadSummary,
  type PipelineResponse,
  type ScoringRuleResponse,
  type StageResponse,
  type TagResponse,
  type TaskResponse,
} from '@wtflo/shared';

export const leadInclude = {
  owner: { select: { id: true, name: true } },
  tags: { include: { tag: { select: { id: true, name: true, color: true } } } },
} satisfies Prisma.LeadInclude;

export type LeadWithRefs = Prisma.LeadGetPayload<{ include: typeof leadInclude }>;

type StageRow = Prisma.StageGetPayload<object>;
type TagRow = { id: string; name: string; color: string };

export function toStage(s: StageRow): StageResponse {
  return {
    id: s.id,
    pipelineId: s.pipelineId,
    name: s.name,
    color: s.color,
    position: s.position,
    kind: s.kind,
    capiEventName: s.capiEventName,
  };
}

export function toPipeline(
  p: Prisma.PipelineGetPayload<{ include: { stages: true } }>,
  leadCount: number,
): PipelineResponse {
  return {
    id: p.id,
    name: p.name,
    isDefault: p.isDefault,
    position: p.position,
    assignmentMode: p.assignmentMode,
    assigneeIds: p.assigneeIds,
    stages: [...p.stages].sort((a, b) => a.position - b.position).map(toStage),
    leadCount,
  };
}

export function toTag(t: TagRow): TagResponse {
  return { id: t.id, name: t.name, color: t.color };
}

export function toLeadSummary(l: LeadWithRefs): LeadSummary {
  return {
    id: l.id,
    name: leadDisplayName(l),
    firstName: l.firstName,
    lastName: l.lastName,
    email: l.email,
    phone: l.phone,
    company: l.company,
    source: l.source,
    score: l.score,
    value: l.value === null ? null : Number(l.value),
    pipelineId: l.pipelineId,
    stageId: l.stageId,
    position: l.position,
    owner: l.owner,
    tags: l.tags.map((lt) => toTag(lt.tag)).sort((a, b) => a.name.localeCompare(b.name)),
    createdAt: l.createdAt.toISOString(),
    lastActivityAt: l.lastActivityAt.toISOString(),
    stageEnteredAt: l.stageEnteredAt.toISOString(),
  };
}

export function toLeadDetail(l: LeadWithRefs, openTaskCount: number): LeadDetail {
  return {
    ...toLeadSummary(l),
    customFields: (l.customFields ?? {}) as LeadDetail['customFields'],
    lostReason: l.lostReason,
    wonAt: l.wonAt?.toISOString() ?? null,
    lostAt: l.lostAt?.toISOString() ?? null,
    metaLeadId: l.metaLeadId,
    metaCampaignId: l.metaCampaignId,
    metaAdId: l.metaAdId,
    utm: (l.utm ?? null) as LeadDetail['utm'],
    openTaskCount,
  };
}

export const activityInclude = { actor: { select: { id: true, name: true } } } satisfies Prisma.ActivityInclude;

export function toActivity(a: Prisma.ActivityGetPayload<{ include: typeof activityInclude }>): ActivityResponse {
  return {
    id: a.id,
    type: a.type as ActivityType,
    payload: (a.payload ?? {}) as Record<string, unknown>,
    actor: a.actor,
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
  };
}

export const taskInclude = {
  assignee: { select: { id: true, name: true } },
  lead: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, company: true } },
} satisfies Prisma.TaskInclude;

export function toTask(t: Prisma.TaskGetPayload<{ include: typeof taskInclude }>): TaskResponse {
  return {
    id: t.id,
    title: t.title,
    dueAt: t.dueAt?.toISOString() ?? null,
    completedAt: t.completedAt?.toISOString() ?? null,
    lead: t.lead ? { id: t.lead.id, name: leadDisplayName(t.lead) } : null,
    assignee: t.assignee,
    createdAt: t.createdAt.toISOString(),
  };
}

export function toCustomField(f: Prisma.CustomFieldGetPayload<object>): CustomFieldResponse {
  return { id: f.id, key: f.key, label: f.label, type: f.type, options: f.options, position: f.position };
}

export function toScoringRule(r: Prisma.ScoringRuleGetPayload<object>): ScoringRuleResponse {
  return {
    id: r.id,
    name: r.name,
    field: r.field,
    operator: r.operator,
    value: r.value,
    points: r.points,
    active: r.active,
    position: r.position,
  };
}

export function toLeadImport(i: Prisma.LeadImportGetPayload<object>): LeadImportResponse {
  return {
    id: i.id,
    fileName: i.fileName,
    status: i.status,
    total: i.total,
    processed: i.processed,
    created: i.created,
    merged: i.merged,
    failed: i.failed,
    errors: (i.errors ?? []) as LeadImportResponse['errors'],
    createdAt: i.createdAt.toISOString(),
    finishedAt: i.finishedAt?.toISOString() ?? null,
  };
}

/** Trial over and unpaid: only name, phone and email are shown (plus where the card sits). */
export function limitedSummary(l: LeadSummary): LeadSummary {
  return { ...l, company: null, score: 0, value: null, owner: null, tags: [] };
}

export function limitedDetail(d: LeadDetail): LeadDetail {
  return {
    ...d,
    ...limitedSummary(d),
    customFields: {},
    lostReason: null,
    metaLeadId: null,
    metaCampaignId: null,
    metaAdId: null,
    utm: null,
    openTaskCount: 0,
  };
}
