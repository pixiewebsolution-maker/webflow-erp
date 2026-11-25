export const ROLES = ['OWNER', 'ADMIN', 'AGENT'] as const;
export type Role = (typeof ROLES)[number];

/** Roles that can be given through an invitation or role change (OWNER is never handed out this way). */
export const ASSIGNABLE_ROLES = ['ADMIN', 'AGENT'] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export const SESSION_COOKIE = 'wtflo_session';
export const WORKSPACE_HEADER = 'x-workspace-id';

export const QUEUES = {
  notify: 'notify',
  crm: 'crm',
  calendar: 'calendar',
  meta: 'meta',
} as const;

export const JOBS = {
  sendEmail: 'sendEmail',
  importLeads: 'importLeads',
  rescoreLeads: 'rescoreLeads',
  bookingCreated: 'bookingCreated',
  bookingRescheduled: 'bookingRescheduled',
  bookingCancelled: 'bookingCancelled',
  bookingReminder: 'bookingReminder',
  bookingWhatsapp: 'bookingWhatsapp',
  metaFetchLead: 'metaFetchLead',
  metaPollForms: 'metaPollForms',
  metaBackfillForm: 'metaBackfillForm',
} as const;

export const EMAIL_TEMPLATES = [
  'verify-email',
  'reset-password',
  'invitation',
  'booking-confirmed',
  'booking-host',
  'booking-rescheduled',
  'booking-cancelled',
  'booking-reminder',
  'new-lead',
] as const;
export type EmailTemplate = (typeof EMAIL_TEMPLATES)[number];
