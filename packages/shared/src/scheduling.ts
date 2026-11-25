import { z } from 'zod';

// ---------------------------------------------------------------- Constants

export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

export const LOCATION_TYPES = ['GOOGLE_MEET', 'PHONE', 'IN_PERSON', 'CUSTOM_LINK'] as const;
export type LocationType = (typeof LOCATION_TYPES)[number];

export const LOCATION_LABELS: Record<LocationType, string> = {
  GOOGLE_MEET: 'Google Meet',
  PHONE: 'Phone call',
  IN_PERSON: 'In person',
  CUSTOM_LINK: 'Video link (Zoom, Teams…)',
};

export const BOOKING_STATUSES = ['CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export interface TimeInterval {
  /** "HH:MM", 24-hour */
  start: string;
  end: string;
}
export type WeeklyHours = Record<Weekday, TimeInterval[]>;

export const DEFAULT_WEEKLY_HOURS: WeeklyHours = {
  mon: [{ start: '09:00', end: '17:00' }],
  tue: [{ start: '09:00', end: '17:00' }],
  wed: [{ start: '09:00', end: '17:00' }],
  thu: [{ start: '09:00', end: '17:00' }],
  fri: [{ start: '09:00', end: '17:00' }],
  sat: [],
  sun: [],
};

// ---------------------------------------------------------------- Validation

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/, 'Use HH:MM');
const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

const intervalsSchema = z
  .array(z.object({ start: hhmm, end: hhmm }))
  .max(8)
  .refine((list) => list.every((i) => toMinutes(i.start) < toMinutes(i.end)), 'End time must be after start time')
  .refine((list) => {
    const sorted = [...list].sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
    return sorted.every((i, idx) => idx === 0 || toMinutes(sorted[idx - 1]!.end) <= toMinutes(i.start));
  }, 'Time ranges overlap');

const timezone = z
  .string()
  .min(1)
  .max(64)
  .refine((tz) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, 'Unknown timezone');

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const isoDateTime = z.iso.datetime({ offset: true });
const id = z.string().min(1).max(64);

export const weeklyHoursSchema = z.object(
  Object.fromEntries(WEEKDAYS.map((d) => [d, intervalsSchema])) as Record<Weekday, typeof intervalsSchema>,
);

export const updateAvailabilitySchema = z.object({
  timezone,
  weeklyHours: weeklyHoursSchema,
  /** Replaces all date overrides. intervals [] = day off. */
  overrides: z.array(z.object({ date: isoDate, intervals: intervalsSchema })).max(366).default([]),
});
export type UpdateAvailabilityInput = z.input<typeof updateAvailabilitySchema>;

export const bookingQuestionSchema = z.object({
  id: z.string().regex(/^[a-z0-9_]{1,40}$/),
  label: z.string().trim().min(1).max(120),
  type: z.enum(['text', 'textarea', 'select']),
  required: z.boolean().default(false),
  options: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
});
export type BookingQuestion = z.infer<typeof bookingQuestionSchema>;

const eventTypeFields = {
  title: z.string().trim().min(1, 'Required').max(80),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and dashes')
    .max(60)
    .optional(),
  description: z.string().trim().max(2000).nullish(),
  durationMin: z.number().int().min(5).max(480),
  bufferBeforeMin: z.number().int().min(0).max(240).default(0),
  bufferAfterMin: z.number().int().min(0).max(240).default(0),
  minNoticeMin: z.number().int().min(0).max(60 * 24 * 30).default(240),
  maxDaysAhead: z.number().int().min(1).max(365).default(30),
  slotStepMin: z.number().int().min(5).max(240).default(30),
  locationType: z.enum(LOCATION_TYPES).default('GOOGLE_MEET'),
  locationValue: z.string().trim().max(500).nullish(),
  questions: z.array(bookingQuestionSchema).max(10).default([]),
  hostIds: z.array(id).min(1, 'Pick at least one host').max(50),
  pipelineId: id.nullish(),
  stageId: id.nullish(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  active: z.boolean().default(true),
};

export const createEventTypeSchema = z.object(eventTypeFields);
export type CreateEventTypeInput = z.input<typeof createEventTypeSchema>;

export const updateEventTypeSchema = z
  .object(eventTypeFields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateEventTypeInput = z.input<typeof updateEventTypeSchema>;

export const slotsQuerySchema = z.object({
  from: isoDate,
  to: isoDate,
  timezone,
});
export type SlotsQuery = z.infer<typeof slotsQuerySchema>;

export const publicBookSchema = z.object({
  startAt: isoDateTime,
  timezone,
  name: z.string().trim().min(1, 'Required').max(120),
  email: z.email('Enter a valid email').trim().toLowerCase().max(254),
  phone: z.string().trim().max(40).nullish(),
  notes: z.string().trim().max(2000).nullish(),
  answers: z.record(z.string().max(40), z.string().max(2000)).default({}),
  /** Cloudflare Turnstile token (required when the server has Turnstile configured). */
  turnstileToken: z.string().max(4096).nullish(),
});
export type PublicBookInput = z.input<typeof publicBookSchema>;

export const rescheduleSchema = z.object({ startAt: isoDateTime, timezone: timezone.optional() });
export type RescheduleInput = z.infer<typeof rescheduleSchema>;

export const cancelBookingSchema = z.object({ reason: z.string().trim().max(500).nullish() }).default({});
export type CancelBookingInput = z.infer<typeof cancelBookingSchema>;

export const createBookingSchema = z.object({
  leadId: id,
  hostUserId: id.optional(),
  startAt: isoDateTime,
  durationMin: z.number().int().min(5).max(480),
  title: z.string().trim().min(1).max(120).optional(),
  eventTypeId: id.nullish(),
  locationType: z.enum(LOCATION_TYPES).default('GOOGLE_MEET'),
  location: z.string().trim().max(500).nullish(),
  notes: z.string().trim().max(2000).nullish(),
  /** Email the lead an invite (needs an email on the lead). */
  sendInvite: z.boolean().default(true),
});
export type CreateBookingInput = z.input<typeof createBookingSchema>;

export const updateBookingSchema = z
  .object({
    startAt: isoDateTime.optional(),
    durationMin: z.number().int().min(5).max(480).optional(),
    title: z.string().trim().min(1).max(120).optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
    status: z.enum(['CONFIRMED', 'COMPLETED', 'NO_SHOW']).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateBookingInput = z.infer<typeof updateBookingSchema>;

export const calendarQuerySchema = z.object({
  from: isoDateTime,
  to: isoDateTime,
  /** Comma-separated user ids; default: everyone (admins) or me (agents). */
  userIds: z.string().max(2000).optional(),
});
export type CalendarQuery = z.infer<typeof calendarQuerySchema>;

export const googleSettingsSchema = z.object({
  busyCalendarIds: z.array(z.string().min(1).max(300)).max(20),
  targetCalendarId: z.string().min(1).max(300),
});
export type GoogleSettingsInput = z.infer<typeof googleSettingsSchema>;

// ---------------------------------------------------------------- Responses

export interface AvailabilityResponse {
  userId: string;
  timezone: string;
  weeklyHours: WeeklyHours;
  overrides: { date: string; intervals: TimeInterval[] }[];
}

export interface EventTypeResponse {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  durationMin: number;
  bufferBeforeMin: number;
  bufferAfterMin: number;
  minNoticeMin: number;
  maxDaysAhead: number;
  slotStepMin: number;
  locationType: LocationType;
  locationValue: string | null;
  questions: BookingQuestion[];
  hosts: { id: string; name: string }[];
  pipelineId: string | null;
  stageId: string | null;
  color: string;
  active: boolean;
  /** Path of the public booking page, e.g. /book/acme/discovery-call */
  bookingPath: string;
}

export interface PublicEventTypeResponse {
  workspaceName: string;
  title: string;
  description: string | null;
  durationMin: number;
  locationType: LocationType;
  questions: BookingQuestion[];
  hostNames: string[];
  /** Workspace timezone, a sensible default before the visitor's own is detected. */
  defaultTimezone: string;
  /** Present when the server checks bots with Cloudflare Turnstile. */
  turnstileSiteKey: string | null;
}

export interface SlotsResponse {
  timezone: string;
  /** Only days with at least one slot. Slots are ISO start times (UTC). */
  days: { date: string; slots: string[] }[];
}

export interface BookingResponse {
  id: string;
  title: string;
  startAt: string;
  endAt: string;
  timezone: string;
  status: BookingStatus;
  host: { id: string; name: string };
  lead: { id: string; name: string };
  eventType: { id: string; title: string; color: string } | null;
  inviteeName: string;
  inviteeEmail: string | null;
  inviteePhone: string | null;
  answers: Record<string, string>;
  notes: string | null;
  locationType: LocationType;
  location: string | null;
  meetingUrl: string | null;
  syncedToGoogle: boolean;
  cancelReason: string | null;
  createdAt: string;
}

export interface PublicBookingResponse {
  title: string;
  startAt: string;
  endAt: string;
  timezone: string;
  status: BookingStatus;
  hostName: string;
  workspaceName: string;
  inviteeName: string;
  locationType: LocationType;
  location: string | null;
  meetingUrl: string | null;
  /** For rescheduling: the event type's public path, if it still exists and is active. */
  bookingPath: string | null;
  /** Rescheduling and cancelling close when the meeting starts. */
  canChange: boolean;
}

export interface PublicBookResult extends PublicBookingResponse {
  /** Token for the reschedule / cancel page (/booking/<token>). */
  manageToken: string;
}

export interface CalendarResponse {
  bookings: BookingResponse[];
  /** Busy times from connected Google Calendars (no details). */
  busy: { userId: string; start: string; end: string }[];
}

export interface GoogleConnectionResponse {
  /** False when the server has no Google OAuth credentials configured. */
  available: boolean;
  connected: boolean;
  googleEmail: string | null;
  status: 'OK' | 'ERROR' | null;
  lastError: string | null;
  busyCalendarIds: string[];
  targetCalendarId: string | null;
}

export interface GoogleCalendarListItem {
  id: string;
  summary: string;
  primary: boolean;
  accessRole: string;
}
