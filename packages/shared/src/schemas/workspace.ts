import { z } from 'zod';
import { ASSIGNABLE_ROLES } from '../constants.js';
import { logoUrlSchema } from './auth.js';

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(100),
});
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;

export const updateWorkspaceSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    timezone: z.string().min(1).max(64).optional(),
    currency: z
      .string()
      .length(3)
      .transform((c) => c.toUpperCase())
      .optional(),
    country: z
      .string()
      .regex(/^[A-Za-z]{2}$/, 'Use a 2-letter country code')
      .transform((c) => c.toUpperCase())
      .nullable()
      .optional(),
    agentsSeeOwnLeadsOnly: z.boolean().optional(),
    /** Company logo shown in the app; null removes it. */
    logoUrl: logoUrlSchema.nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceSchema>;

export const createInvitationSchema = z.object({
  email: z.email('Enter a valid email').trim().toLowerCase(),
  role: z.enum(ASSIGNABLE_ROLES).default('AGENT'),
});
export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;

export const updateMemberSchema = z.object({
  role: z.enum(ASSIGNABLE_ROLES),
});
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;
