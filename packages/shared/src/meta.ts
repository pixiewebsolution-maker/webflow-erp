import { z } from 'zod';

/** Where a Meta lead form answer can go. "custom:<key>" = a custom field, "ignore" = keep only in the timeline. */
export const META_BASE_TARGETS = ['firstName', 'lastName', 'fullName', 'email', 'phone', 'company', 'ignore'] as const;

export const META_TARGET_LABELS: Record<(typeof META_BASE_TARGETS)[number], string> = {
  firstName: 'First name',
  lastName: 'Last name',
  fullName: 'Full name',
  email: 'Email',
  phone: 'Phone',
  company: 'Company',
  ignore: "Don't map (kept in the timeline)",
};

/** Default mapping for Meta's standard question types. */
export const META_QUESTION_DEFAULTS: Record<string, string> = {
  FULL_NAME: 'fullName',
  FIRST_NAME: 'firstName',
  LAST_NAME: 'lastName',
  EMAIL: 'email',
  WORK_EMAIL: 'email',
  PHONE: 'phone',
  WORK_PHONE_NUMBER: 'phone',
  COMPANY_NAME: 'company',
};

const target = z.string().regex(/^(firstName|lastName|fullName|email|phone|company|ignore|custom:[a-z0-9_]{1,40})$/, 'Unknown field');

export const updateMetaFormSchema = z
  .object({
    active: z.boolean().optional(),
    pipelineId: z.string().min(1).max(64).nullish(),
    stageId: z.string().min(1).max(64).nullish(),
    fieldMapping: z.record(z.string().max(200), target).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateMetaFormInput = z.infer<typeof updateMetaFormSchema>;

export const metaPageSubscriptionSchema = z.object({ subscribed: z.boolean() });
export type MetaPageSubscriptionInput = z.infer<typeof metaPageSubscriptionSchema>;

export const metaBackfillSchema = z.object({ days: z.number().int().min(1).max(90).default(90) }).default({ days: 90 });
export type MetaBackfillInput = z.input<typeof metaBackfillSchema>;

export interface MetaQuestion {
  key: string;
  label: string;
  type: string;
}

export interface MetaFormResponse {
  id: string;
  formId: string;
  name: string;
  formStatus: string | null;
  questions: MetaQuestion[];
  active: boolean;
  pipelineId: string | null;
  stageId: string | null;
  fieldMapping: Record<string, string>;
  lastLeadAt: string | null;
  lastSyncedAt: string | null;
  leadCount: number;
}

export interface MetaPageResponse {
  id: string;
  pageId: string;
  name: string;
  subscribed: boolean;
  lastError: string | null;
  forms: MetaFormResponse[];
}

export interface MetaConnectionResponse {
  /** False when the server has no Meta app credentials configured. */
  available: boolean;
  connected: boolean;
  fbUserName: string | null;
  status: 'OK' | 'ERROR' | null;
  lastError: string | null;
  /** When the Facebook login expires (pages keep delivering leads; reconnect to add new pages). */
  tokenExpiresAt: string | null;
  pages: MetaPageResponse[];
}
