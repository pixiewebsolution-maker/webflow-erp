import type {
  AssignmentMode,
  CustomFieldType,
  LeadSource,
  ScoringOperator,
  StageKind,
} from './leads-constants.js';

/** Response shapes for Phase 1. Dates are ISO strings. */

export interface UserRef {
  id: string;
  name: string;
}

export interface StageResponse {
  id: string;
  pipelineId: string;
  name: string;
  color: string;
  position: number;
  kind: StageKind;
  capiEventName: string | null;
}

export interface PipelineResponse {
  id: string;
  name: string;
  isDefault: boolean;
  position: number;
  assignmentMode: AssignmentMode;
  assigneeIds: string[];
  stages: StageResponse[];
  leadCount: number;
}

export interface TagResponse {
  id: string;
  name: string;
  color: string;
}

export interface LeadSummary {
  id: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  company: string | null;
  source: LeadSource;
  score: number;
  value: number | null;
  pipelineId: string;
  stageId: string;
  position: number;
  owner: UserRef | null;
  tags: TagResponse[];
  createdAt: string;
  lastActivityAt: string;
  stageEnteredAt: string;
}

export interface LeadDetail extends LeadSummary {
  customFields: Record<string, string | number | boolean | null>;
  lostReason: string | null;
  wonAt: string | null;
  lostAt: string | null;
  metaLeadId: string | null;
  metaCampaignId: string | null;
  metaAdId: string | null;
  utm: Record<string, string> | null;
  openTaskCount: number;
}

export interface BoardColumn {
  stage: StageResponse;
  leads: LeadSummary[];
  total: number;
  totalValue: number;
  hasMore: boolean;
}

export interface BoardResponse {
  pipeline: PipelineResponse;
  columns: BoardColumn[];
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export type ActivityType =
  | 'LEAD_CREATED'
  | 'NOTE'
  | 'STAGE_CHANGED'
  | 'ASSIGNED'
  | 'UPDATED'
  | 'TAGS_CHANGED'
  | 'DUPLICATE_SUBMISSION'
  | 'TASK_CREATED'
  | 'TASK_COMPLETED'
  | 'BOOKING_CREATED'
  | 'BOOKING_RESCHEDULED'
  | 'BOOKING_CANCELLED';

export interface ActivityResponse {
  id: string;
  type: ActivityType;
  payload: Record<string, unknown>;
  actor: UserRef | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaskResponse {
  id: string;
  title: string;
  dueAt: string | null;
  completedAt: string | null;
  lead: { id: string; name: string } | null;
  assignee: UserRef | null;
  createdAt: string;
}

export interface CustomFieldResponse {
  id: string;
  key: string;
  label: string;
  type: CustomFieldType;
  options: string[];
  position: number;
}

export interface ScoringRuleResponse {
  id: string;
  name: string;
  field: string;
  operator: ScoringOperator;
  value: string | null;
  points: number;
  active: boolean;
  position: number;
}

export interface LeadImportResponse {
  id: string;
  fileName: string;
  status: 'PENDING' | 'PROCESSING' | 'DONE' | 'FAILED';
  total: number;
  processed: number;
  created: number;
  merged: number;
  failed: number;
  errors: { row: number; message: string }[];
  createdAt: string;
  finishedAt: string | null;
}

export interface DuplicateLeadError {
  statusCode: 409;
  message: string;
  duplicateOf: { id: string; name: string };
}
