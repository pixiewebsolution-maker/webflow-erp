import type { Prisma } from '@wtflo/db';
import {
  leadDisplayName,
  type BookingQuestion,
  type BookingResponse,
  type EventTypeResponse,
  type PublicBookingResponse,
} from '@wtflo/shared';

export const eventTypeInclude = {
  hosts: { include: { user: { select: { id: true, name: true } } } },
} satisfies Prisma.EventTypeInclude;

export function toEventType(
  e: Prisma.EventTypeGetPayload<{ include: typeof eventTypeInclude }>,
  workspaceSlug: string,
): EventTypeResponse {
  return {
    id: e.id,
    slug: e.slug,
    title: e.title,
    description: e.description,
    durationMin: e.durationMin,
    bufferBeforeMin: e.bufferBeforeMin,
    bufferAfterMin: e.bufferAfterMin,
    minNoticeMin: e.minNoticeMin,
    maxDaysAhead: e.maxDaysAhead,
    slotStepMin: e.slotStepMin,
    locationType: e.locationType,
    locationValue: e.locationValue,
    questions: e.questions as unknown as BookingQuestion[],
    hosts: e.hosts.map((h) => h.user).sort((a, b) => a.name.localeCompare(b.name)),
    pipelineId: e.pipelineId,
    stageId: e.stageId,
    color: e.color,
    active: e.active,
    bookingPath: `/book/${workspaceSlug}/${e.slug}`,
  };
}

export const bookingInclude = {
  host: { select: { id: true, name: true } },
  lead: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, company: true } },
  eventType: { select: { id: true, title: true, color: true } },
} satisfies Prisma.BookingInclude;

export type BookingWithRefs = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

export function toBooking(b: BookingWithRefs): BookingResponse {
  return {
    id: b.id,
    title: b.title,
    startAt: b.startAt.toISOString(),
    endAt: b.endAt.toISOString(),
    timezone: b.timezone,
    status: b.status,
    host: b.host,
    lead: { id: b.lead.id, name: leadDisplayName(b.lead) },
    eventType: b.eventType,
    inviteeName: b.inviteeName,
    inviteeEmail: b.inviteeEmail,
    inviteePhone: b.inviteePhone,
    answers: (b.answers ?? {}) as Record<string, string>,
    notes: b.notes,
    locationType: b.locationType,
    location: b.location,
    meetingUrl: b.meetingUrl,
    syncedToGoogle: !!b.googleEventId,
    cancelReason: b.cancelReason,
    createdAt: b.createdAt.toISOString(),
  };
}

export function toPublicBooking(
  b: BookingWithRefs & { workspace: { name: string; slug: string }; eventType: { slug?: string; active?: boolean } | null },
  eventTypeSlug: string | null,
): PublicBookingResponse {
  return {
    title: b.title,
    startAt: b.startAt.toISOString(),
    endAt: b.endAt.toISOString(),
    timezone: b.timezone,
    status: b.status,
    hostName: b.host.name,
    workspaceName: b.workspace.name,
    inviteeName: b.inviteeName,
    locationType: b.locationType,
    location: b.location,
    meetingUrl: b.meetingUrl,
    bookingPath: eventTypeSlug ? `/book/${b.workspace.slug}/${eventTypeSlug}` : null,
    canChange: b.status === 'CONFIRMED' && b.startAt.getTime() > Date.now(),
  };
}
