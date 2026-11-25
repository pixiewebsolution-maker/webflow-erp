import { z } from 'zod';
import {
  ASSIGNMENT_MODES,
  CAPI_EVENT_NAMES,
  CUSTOM_FIELD_TYPES,
  IMPORT_MAX_ROWS,
  LEAD_SOURCES,
  SCORING_OPERATORS,
  STAGE_KINDS,
} from '../leads-constants.js';

const id = z.string().min(1).max(64);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex color like #3b82f6');
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

// ---------------------------------------------------------------- Pipelines & stages

export const stageInputSchema = z.object({
  name: z.string().trim().min(1, 'Required').max(60),
  color: color.optional(),
  kind: z.enum(STAGE_KINDS).optional(),
  capiEventName: z.enum(CAPI_EVENT_NAMES).nullish(),
});
export type StageInput = z.infer<typeof stageInputSchema>;

export const createPipelineSchema = z.object({
  name: z.string().trim().min(1, 'Required').max(60),
  /** Optional starting stages; defaults to a standard sales pipeline. */
  stages: z.array(stageInputSchema).min(1).max(30).optional(),
});
export type CreatePipelineInput = z.infer<typeof createPipelineSchema>;

export const updatePipelineSchema = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
    isDefault: z.literal(true).optional(),
    assignmentMode: z.enum(ASSIGNMENT_MODES).optional(),
    assigneeIds: z.array(id).max(100).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdatePipelineInput = z.infer<typeof updatePipelineSchema>;

export const updateStageSchema = stageInputSchema.partial().refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateStageInput = z.infer<typeof updateStageSchema>;

export const reorderStagesSchema = z.object({ stageIds: z.array(id).min(1).max(30) });
export type ReorderStagesInput = z.infer<typeof reorderStagesSchema>;

export const deleteStageSchema = z
  .object({
    /** Where the stage's leads go. Required if the stage has leads. */
    moveToStageId: id.optional(),
  })
  .default({});
export type DeleteStageInput = z.infer<typeof deleteStageSchema>;

// ---------------------------------------------------------------- Leads

const customFieldValues = z.record(z.string().max(40), z.union([z.string().max(2000), z.number(), z.boolean(), z.null()]));

const leadFields = {
  firstName: optionalText(80),
  lastName: optionalText(80),
  email: z
    .union([z.email('Enter a valid email').trim().toLowerCase(), z.literal('')])
    .nullish()
    .transform((v) => (v ? v : null)),
  phone: optionalText(40),
  company: optionalText(120),
  value: z.number().min(0).max(1_000_000_000_000).nullish(),
  customFields: customFieldValues.optional(),
};

export const createLeadSchema = z
  .object({
    ...leadFields,
    pipelineId: id.optional(),
    stageId: id.optional(),
    /** Omit to use the pipeline's assignment rule; null = unassigned. */
    ownerId: id.nullish(),
    tagIds: z.array(id).max(50).optional(),
  })
  .refine((v) => v.firstName || v.lastName || v.email || v.phone, {
    message: 'Enter at least a name, email or phone',
    path: ['firstName'],
  });
export type CreateLeadInput = z.input<typeof createLeadSchema>;

export const updateLeadSchema = z
  .object({
    ...leadFields,
    ownerId: id.nullable().optional(),
    lostReason: optionalText(300),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateLeadInput = z.input<typeof updateLeadSchema>;

export const moveLeadSchema = z.object({
  stageId: id,
  /** The card that ends up directly above this one (omit/null = top of the column). */
  aboveLeadId: id.nullish(),
  /** The card that ends up directly below this one (omit/null = bottom of the column). */
  belowLeadId: id.nullish(),
});
export type MoveLeadInput = z.infer<typeof moveLeadSchema>;

export const setLeadTagsSchema = z.object({ tagIds: z.array(id).max(50) });
export type SetLeadTagsInput = z.infer<typeof setLeadTagsSchema>;

export const LEAD_SORTS = ['createdAt', 'lastActivityAt', 'score', 'value', 'name'] as const;

export const listLeadsQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  pipelineId: id.optional(),
  stageId: id.optional(),
  /** A user id, "me" or "none" (unassigned). */
  ownerId: z.string().max(64).optional(),
  source: z.enum(LEAD_SOURCES).optional(),
  tagId: id.optional(),
  minScore: z.coerce.number().int().optional(),
  sort: z.enum(LEAD_SORTS).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
export type ListLeadsQuery = z.infer<typeof listLeadsQuerySchema>;

export const boardQuerySchema = listLeadsQuerySchema.pick({ q: true, ownerId: true, source: true, tagId: true }).extend({
  perStage: z.coerce.number().int().min(1).max(500).default(100),
});
export type BoardQuery = z.infer<typeof boardQuerySchema>;

export const bulkLeadsSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('assign'), ids: z.array(id).min(1).max(500), ownerId: id.nullable() }),
  z.object({ action: z.literal('move'), ids: z.array(id).min(1).max(500), stageId: id }),
  z.object({ action: z.literal('addTag'), ids: z.array(id).min(1).max(500), tagId: id }),
  z.object({ action: z.literal('delete'), ids: z.array(id).min(1).max(500) }),
]);
export type BulkLeadsInput = z.infer<typeof bulkLeadsSchema>;

// ---------------------------------------------------------------- Notes & tasks

export const noteSchema = z.object({ body: z.string().trim().min(1, 'Write something').max(5000) });
export type NoteInput = z.infer<typeof noteSchema>;

export const createTaskSchema = z.object({
  title: z.string().trim().min(1, 'Required').max(200),
  dueAt: z.iso.datetime({ offset: true }).nullish(),
  assigneeId: id.nullish(),
  leadId: id.nullish(),
});
export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    dueAt: z.iso.datetime({ offset: true }).nullable().optional(),
    assigneeId: id.nullable().optional(),
    /** Link the task to a lead (client), or null to unlink. */
    leadId: id.nullable().optional(),
    completed: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

export const listTasksQuerySchema = z.object({
  scope: z.enum(['mine', 'all']).default('mine'),
  status: z.enum(['open', 'done']).default('open'),
  leadId: id.optional(),
});
export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;

// ---------------------------------------------------------------- Tags, custom fields, scoring

export const tagSchema = z.object({
  name: z.string().trim().min(1, 'Required').max(40),
  color: color.optional(),
});
export type TagInput = z.infer<typeof tagSchema>;

export const createCustomFieldSchema = z
  .object({
    label: z.string().trim().min(1, 'Required').max(60),
    type: z.enum(CUSTOM_FIELD_TYPES),
    options: z.array(z.string().trim().min(1).max(60)).max(50).default([]),
  })
  .refine((v) => v.type !== 'SELECT' || v.options.length > 0, {
    message: 'Add at least one option',
    path: ['options'],
  });
export type CreateCustomFieldInput = z.input<typeof createCustomFieldSchema>;

export const updateCustomFieldSchema = z
  .object({
    label: z.string().trim().min(1).max(60).optional(),
    options: z.array(z.string().trim().min(1).max(60)).max(50).optional(),
    position: z.number().int().min(0).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateCustomFieldInput = z.infer<typeof updateCustomFieldSchema>;

export const scoringRuleSchema = z.object({
  name: z.string().trim().min(1, 'Required').max(80),
  field: z
    .string()
    .regex(/^(source|email|phone|company|value|tag|custom:[a-z0-9_]{1,40})$/, 'Unknown field'),
  operator: z.enum(SCORING_OPERATORS),
  value: optionalText(200),
  points: z.number().int().min(-100).max(100),
  active: z.boolean().default(true),
});
export type ScoringRuleInput = z.input<typeof scoringRuleSchema>;

export const updateScoringRuleSchema = scoringRuleSchema.partial().refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateScoringRuleInput = z.input<typeof updateScoringRuleSchema>;

// ---------------------------------------------------------------- Import

export const importLeadsSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  pipelineId: id,
  stageId: id,
  /** Rows already mapped in the browser: keys are import targets or "custom:<key>". */
  rows: z
    .array(z.record(z.string().max(60), z.string().max(2000)))
    .min(1, 'The file has no rows')
    .max(IMPORT_MAX_ROWS, `Import at most ${IMPORT_MAX_ROWS} rows at a time`),
});
export type ImportLeadsInput = z.infer<typeof importLeadsSchema>;
