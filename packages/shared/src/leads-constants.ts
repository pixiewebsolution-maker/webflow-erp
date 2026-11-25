export const LEAD_SOURCES = ['META', 'BOOKING', 'MANUAL', 'IMPORT', 'WHATSAPP', 'API'] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  META: 'Meta ads',
  BOOKING: 'Booking page',
  MANUAL: 'Manual',
  IMPORT: 'Import',
  WHATSAPP: 'WhatsApp',
  API: 'API',
};

export const STAGE_KINDS = ['OPEN', 'WON', 'LOST'] as const;
export type StageKind = (typeof STAGE_KINDS)[number];

export const ASSIGNMENT_MODES = ['NONE', 'ROUND_ROBIN'] as const;
export type AssignmentMode = (typeof ASSIGNMENT_MODES)[number];

export const CUSTOM_FIELD_TYPES = ['TEXT', 'NUMBER', 'SELECT', 'DATE', 'BOOLEAN', 'URL'] as const;
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

export const SCORING_OPERATORS = [
  'EQUALS',
  'NOT_EQUALS',
  'CONTAINS',
  'GT',
  'LT',
  'IS_SET',
  'IS_NOT_SET',
] as const;
export type ScoringOperator = (typeof SCORING_OPERATORS)[number];

export const SCORING_OPERATOR_LABELS: Record<ScoringOperator, string> = {
  EQUALS: 'is',
  NOT_EQUALS: 'is not',
  CONTAINS: 'contains',
  GT: 'is greater than',
  LT: 'is less than',
  IS_SET: 'is filled in',
  IS_NOT_SET: 'is empty',
};

/** Operators that don't need a comparison value. */
export const VALUELESS_OPERATORS: readonly ScoringOperator[] = ['IS_SET', 'IS_NOT_SET'];

/** Built-in fields a scoring rule can test. Custom fields use "custom:<key>". */
export const SCORING_BASE_FIELDS = ['source', 'email', 'phone', 'company', 'value', 'tag'] as const;

/** Conversions API standard events a stage can send (Phase 4). */
export const CAPI_EVENT_NAMES = ['Lead', 'QualifiedLead', 'Schedule', 'Contact', 'SubmitApplication', 'Purchase'] as const;

export const STAGE_COLORS = [
  '#64748b', // slate
  '#3b82f6', // blue
  '#8b5cf6', // violet
  '#ec4899', // pink
  '#f59e0b', // amber
  '#10b981', // emerald
  '#ef4444', // red
  '#06b6d4', // cyan
] as const;

/** Max rows accepted in one CSV import request. */
export const IMPORT_MAX_ROWS = 5000;

/**
 * Column targets for CSV import. "custom:<key>" maps to a custom field.
 * "fullName" is split into first and last name.
 */
export const IMPORT_TARGETS = [
  'firstName',
  'lastName',
  'fullName',
  'email',
  'phone',
  'company',
  'value',
  'tags',
] as const;
export type ImportTarget = (typeof IMPORT_TARGETS)[number];

export const IMPORT_TARGET_LABELS: Record<ImportTarget, string> = {
  firstName: 'First name',
  lastName: 'Last name',
  fullName: 'Full name',
  email: 'Email',
  phone: 'Phone',
  company: 'Company',
  value: 'Deal value',
  tags: 'Tags (comma separated)',
};
