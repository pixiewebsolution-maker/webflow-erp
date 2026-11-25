import { computeAccess } from '../billing/access.js';
import { InjectQueue } from '@nestjs/bullmq';
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { LocationType, Prisma } from '@wtflo/db';
import {
  JOBS,
  QUEUES,
  leadDisplayName,
  splitFullName,
  type BookingResponse,
  type CalendarQuery,
  type CalendarResponse,
  type CancelBookingInput,
  type CreateBookingInput,
  type PublicBookInput,
  type PublicBookResult,
  type PublicBookingResponse,
  type PublicEventTypeResponse,
  type RescheduleInput,
  type SlotsQuery,
  type SlotsResponse,
  type UpdateBookingInput,
} from '@wtflo/shared';
import { Queue } from 'bullmq';
import { encrypt, randomToken, sha256 } from '../common/crypto.js';
import { isAdminRole, type WorkspaceMembership } from '../common/request.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { logActivity } from '../crm/activity.js';
import { LeadIntakeService } from '../crm/lead-intake.service.js';
import { scopedLeadWhere } from '../crm/lead-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AvailabilityService } from './availability.service.js';
import { GoogleCalendarService } from './google.service.js';
import { bookingInclude, eventTypeInclude, toBooking, toPublicBooking, type BookingWithRefs } from './serializers.js';
import { computeSlots, dateRangeToInstants, groupSlotsByDay, type Busy, type Slot } from './slots.js';
import { TurnstileService } from './turnstile.js';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export interface BookingJob {
  bookingId: string;
  /** For cancellations: who cancelled. */
  by?: 'invitee' | 'team';
}

type EventTypeWithHosts = Prisma.EventTypeGetPayload<{ include: typeof eventTypeInclude }>;

/** Postgres rejected an overlapping booking (exclusion constraint "Booking_no_overlap"). */
function isOverlapError(err: unknown): boolean {
  const text = `${(err as Error)?.message ?? ''} ${JSON.stringify(err ?? {})}`;
  return text.includes('Booking_no_overlap') || text.includes('23P01');
}

const TAKEN = 'That time was just booked. Please pick another time.';

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly availability: AvailabilityService,
    private readonly google: GoogleCalendarService,
    private readonly intake: LeadIntakeService,
    private readonly turnstile: TurnstileService,
    @InjectQueue(QUEUES.calendar) private readonly queue: Queue,
    @Inject(ENV) private readonly env: Env,
  ) {}

  // ================================================================ Availability

  /**
   * Busy times per host: confirmed bookings in ANY workspace (a person can't be in two meetings),
   * plus their Google Calendar busy times. Uses the plain client on purpose: only times are read.
   */
  private async busyByHost(hostIds: string[], from: Date, to: Date, excludeBookingId?: string) {
    const [bookings, googleBusy] = await Promise.all([
      this.prisma.booking.findMany({
        where: {
          hostUserId: { in: hostIds },
          status: 'CONFIRMED',
          blockedStart: { lt: to },
          blockedEnd: { gt: from },
          ...(excludeBookingId ? { id: { not: excludeBookingId } } : {}),
        },
        select: { hostUserId: true, blockedStart: true, blockedEnd: true },
      }),
      Promise.all(hostIds.map((id) => this.google.busy(id, from, to))),
    ]);
    // The booking being moved also exists in Google Calendar; don't let it block its own new time.
    const moving = excludeBookingId
      ? await this.prisma.booking.findUnique({ where: { id: excludeBookingId }, select: { hostUserId: true, startAt: true, endAt: true } })
      : null;
    const isMoving = (hostId: string, g: Busy) =>
      !!moving && moving.hostUserId === hostId && g.start.getTime() === moving.startAt.getTime() && g.end.getTime() === moving.endAt.getTime();

    const map = new Map<string, Busy[]>(hostIds.map((id) => [id, []]));
    for (const b of bookings) map.get(b.hostUserId)!.push({ start: b.blockedStart, end: b.blockedEnd });
    hostIds.forEach((id, i) => map.get(id)!.push(...googleBusy[i]!.filter((g) => !isMoving(id, g))));
    return map;
  }

  private async slots(et: EventTypeWithHosts, from: Date, to: Date, opts: { hostIds?: string[]; excludeBookingId?: string } = {}) {
    const hostIds = opts.hostIds ?? et.hosts.map((h) => h.userId);
    if (hostIds.length === 0) return [];
    const pad = (et.bufferBeforeMin + et.bufferAfterMin + et.durationMin) * MINUTE + DAY;
    const [hosts, busy] = await Promise.all([
      this.availability.forHosts(et.workspaceId, hostIds),
      this.busyByHost(hostIds, new Date(from.getTime() - pad), new Date(to.getTime() + pad), opts.excludeBookingId),
    ]);
    return computeSlots(
      et,
      hosts.map((h) => ({ ...h, busy: busy.get(h.userId) ?? [] })),
      from,
      to,
      new Date(),
    );
  }

  /** The slot at exactly `start`, if still free. */
  private async slotAt(et: EventTypeWithHosts, start: Date, opts: { hostIds?: string[]; excludeBookingId?: string } = {}) {
    const found = await this.slots(et, start, new Date(start.getTime() + MINUTE), opts);
    return found.find((s) => s.start.getTime() === start.getTime()) ?? null;
  }

  /** Spread bookings: the free host with the fewest upcoming bookings of this type. */
  private async pickHost(slot: Slot, eventTypeId: string): Promise<string> {
    if (slot.hostIds.length === 1) return slot.hostIds[0]!;
    const counts = await this.prisma.booking.groupBy({
      by: ['hostUserId'],
      where: {
        eventTypeId,
        status: 'CONFIRMED',
        hostUserId: { in: slot.hostIds },
        startAt: { gte: new Date(), lt: new Date(Date.now() + 14 * DAY) },
      },
      _count: { _all: true },
    });
    const countOf = (id: string) => counts.find((c) => c.hostUserId === id)?._count._all ?? 0;
    return [...slot.hostIds].sort((a, b) => countOf(a) - countOf(b))[0]!;
  }

  // ================================================================ Public booking page

  private async publicEventType(workspaceSlug: string, eventSlug: string) {
    const workspace = await this.prisma.workspace.findUnique({
      where: { slug: workspaceSlug },
      include: { subscription: { select: { status: true, currentPeriodEnd: true } } },
    });
    if (!workspace) throw new NotFoundException('Booking page not found');
    // The agency's free trial is over and unpaid: their booking pages take no new bookings.
    if (computeAccess(workspace) === 'limited') {
      throw new NotFoundException("This booking page isn't taking bookings right now");
    }
    const et = await this.prisma.tenant.eventType.findFirst({
      where: { workspaceId: workspace.id, slug: eventSlug, active: true },
      include: eventTypeInclude,
    });
    if (!et || et.hosts.length === 0) throw new NotFoundException('Booking page not found');
    return { workspace, et };
  }

  async publicEvent(workspaceSlug: string, eventSlug: string): Promise<PublicEventTypeResponse> {
    const { workspace, et } = await this.publicEventType(workspaceSlug, eventSlug);
    return {
      workspaceName: workspace.name,
      title: et.title,
      description: et.description,
      durationMin: et.durationMin,
      locationType: et.locationType,
      questions: et.questions as unknown as PublicEventTypeResponse['questions'],
      hostNames: et.hosts.map((h) => h.user.name),
      defaultTimezone: workspace.timezone,
      turnstileSiteKey: this.turnstile.siteKey,
    };
  }

  async publicSlots(
    workspaceSlug: string,
    eventSlug: string,
    q: SlotsQuery & { rescheduleToken?: string },
  ): Promise<SlotsResponse> {
    const { et } = await this.publicEventType(workspaceSlug, eventSlug);
    const { start, end } = dateRangeToInstants(q.from, q.to, q.timezone);
    if (end.getTime() - start.getTime() > 62 * DAY) throw new BadRequestException('Ask for at most 62 days at a time');
    if (end <= start) throw new BadRequestException('"to" must be on or after "from"');

    let opts: { hostIds?: string[]; excludeBookingId?: string } = {};
    if (q.rescheduleToken) {
      // Rescheduling keeps the same host and ignores the booking's current time.
      const b = await this.byToken(q.rescheduleToken);
      if (b.eventTypeId === et.id) opts = { hostIds: [b.hostUserId], excludeBookingId: b.id };
    }
    const slots = await this.slots(et, start, end, opts);
    return { timezone: q.timezone, days: groupSlotsByDay(slots, q.timezone) };
  }

  async publicBook(
    workspaceSlug: string,
    eventSlug: string,
    input: PublicBookInput,
    ip: string | null,
  ): Promise<PublicBookResult> {
    await this.turnstile.verify(input.turnstileToken, ip);
    const { workspace, et } = await this.publicEventType(workspaceSlug, eventSlug);
    const start = new Date(input.startAt);
    const slot = await this.slotAt(et, start);
    if (!slot) throw new ConflictException('That time is no longer available. Please pick another time.');

    // Required questions
    const questions = et.questions as unknown as { id: string; label: string; required?: boolean; options?: string[] }[];
    const answers: Record<string, string> = {};
    for (const q of questions) {
      const value = (input.answers?.[q.id] ?? '').trim();
      if (q.required && !value) throw new BadRequestException(`Please answer: ${q.label}`);
      if (value && q.options?.length && !q.options.includes(value)) throw new BadRequestException(`Pick an option for: ${q.label}`);
      if (value) answers[q.id] = value.slice(0, 2000);
    }

    const hostId = await this.pickHost(slot, et.id);
    const { firstName, lastName } = splitFullName(input.name);
    const { lead, outcome } = await this.intake.intake(
      { workspaceId: workspace.id, country: workspace.country, actorId: null },
      { firstName, lastName, email: input.email, phone: input.phone ?? null },
      { source: 'BOOKING', pipelineId: et.pipelineId ?? undefined, stageId: et.stageId ?? undefined, ownerId: hostId },
    );
    if (outcome === 'merged') {
      if (!lead.ownerId) {
        await this.prisma.tenant.lead.update({ where: { id: lead.id, workspaceId: workspace.id }, data: { ownerId: hostId } });
      }
      if (et.stageId) await this.intake.placeInStage(workspace.id, lead.id, et.stageId, null);
    }

    const { booking, token } = await this.insert({
      workspaceId: workspace.id,
      eventTypeId: et.id,
      hostUserId: hostId,
      leadId: lead.id,
      title: et.title,
      start,
      durationMin: et.durationMin,
      bufferBeforeMin: et.bufferBeforeMin,
      bufferAfterMin: et.bufferAfterMin,
      timezone: input.timezone,
      inviteeName: input.name,
      inviteeEmail: input.email,
      inviteePhone: input.phone ?? null,
      notifyInvitee: true,
      notifyWhatsapp: !!input.phone,
      answers,
      notes: input.notes ?? null,
      ...this.resolveLocation(et.locationType, et.locationValue),
      createdById: null,
    });
    await this.queue.add(JOBS.bookingCreated, { bookingId: booking.id } satisfies BookingJob, this.jobOpts());

    return { ...toPublicBooking({ ...booking, workspace }, et.slug), manageToken: token };
  }

  async publicGet(token: string): Promise<PublicBookingResponse> {
    const b = await this.byToken(token);
    return toPublicBooking(b, b.eventType?.active ? (b.eventType.slug ?? null) : null);
  }

  async publicReschedule(token: string, input: RescheduleInput): Promise<PublicBookingResponse> {
    const b = await this.byToken(token);
    if (b.status !== 'CONFIRMED' || b.startAt <= new Date()) throw new BadRequestException('This booking can no longer be changed');
    if (!b.eventTypeId) throw new BadRequestException('Please contact us to reschedule this meeting');
    const et = await this.prisma.tenant.eventType.findFirst({
      where: { id: b.eventTypeId, workspaceId: b.workspaceId, active: true },
      include: eventTypeInclude,
    });
    if (!et) throw new BadRequestException('Please contact us to reschedule this meeting');
    const start = new Date(input.startAt);
    const slot = await this.slotAt(et, start, { hostIds: [b.hostUserId], excludeBookingId: b.id });
    if (!slot) throw new ConflictException('That time is no longer available. Please pick another time.');

    await this.move(b, start, et.durationMin, et.bufferBeforeMin, et.bufferAfterMin, null, input.timezone);
    return this.publicGet(token);
  }

  async publicCancel(token: string, input: CancelBookingInput): Promise<PublicBookingResponse> {
    const b = await this.byToken(token);
    if (b.status !== 'CONFIRMED') throw new BadRequestException('This booking is already cancelled');
    await this.markCancelled(b, input.reason ?? null, null, 'invitee');
    return this.publicGet(token);
  }

  private async byToken(token: string) {
    const b = await this.prisma.booking.findUnique({
      where: { manageTokenHash: sha256(token) },
      include: {
        ...bookingInclude,
        eventType: { select: { id: true, title: true, color: true, slug: true, active: true } },
        workspace: { select: { name: true, slug: true } },
      },
    });
    if (!b) throw new NotFoundException('Booking not found');
    return b;
  }

  // ================================================================ Dashboard

  async list(m: WorkspaceMembership, leadId: string): Promise<BookingResponse[]> {
    const lead = await this.prisma.tenant.lead.findFirst({ where: scopedLeadWhere(m, { id: leadId }), select: { id: true } });
    if (!lead) throw new NotFoundException('Lead not found');
    const rows = await this.prisma.tenant.booking.findMany({
      where: { workspaceId: m.workspaceId, leadId },
      include: bookingInclude,
      orderBy: { startAt: 'desc' },
      take: 50,
    });
    return rows.map(toBooking);
  }

  async calendar(m: WorkspaceMembership, q: CalendarQuery): Promise<CalendarResponse> {
    const from = new Date(q.from);
    const to = new Date(q.to);
    if (to <= from || to.getTime() - from.getTime() > 62 * DAY) throw new BadRequestException('Pick a range of up to 62 days');

    let userIds = q.userIds ? q.userIds.split(',').filter(Boolean) : undefined;
    if (m.role === 'AGENT' && m.workspace.agentsSeeOwnLeadsOnly) userIds = [m.userId];

    const rows = await this.prisma.tenant.booking.findMany({
      where: {
        workspaceId: m.workspaceId,
        status: { not: 'CANCELLED' },
        startAt: { lt: to },
        endAt: { gt: from },
        ...(userIds ? { hostUserId: { in: userIds } } : {}),
      },
      include: bookingInclude,
      orderBy: { startAt: 'asc' },
    });

    // Google busy blocks for the people shown (at most 15 calendars per request).
    const busyUsers = (userIds ?? (await this.memberIds(m.workspaceId))).slice(0, 15);
    const connected = await this.prisma.googleCalendarConnection.findMany({
      where: { userId: { in: busyUsers }, status: 'OK' },
      select: { userId: true },
    });
    const busy: CalendarResponse['busy'] = [];
    await Promise.all(
      connected.map(async ({ userId }) => {
        for (const b of await this.google.busy(userId, from, to)) {
          // Skip busy blocks that are just our own bookings (they're written to Google too).
          const ours = rows.some((r) => r.hostUserId === userId && r.startAt.getTime() === b.start.getTime() && r.endAt.getTime() === b.end.getTime());
          if (!ours) busy.push({ userId, start: b.start.toISOString(), end: b.end.toISOString() });
        }
      }),
    );
    return { bookings: rows.map(toBooking), busy };
  }

  async create(m: WorkspaceMembership, input: CreateBookingInput): Promise<BookingResponse> {
    const { workspaceId } = m;
    const lead = await this.prisma.tenant.lead.findFirst({ where: scopedLeadWhere(m, { id: input.leadId }) });
    if (!lead) throw new NotFoundException('Lead not found');
    const hostUserId = input.hostUserId ?? m.userId;
    await this.intake.assertMember(workspaceId, hostUserId);

    let et: EventTypeWithHosts | null = null;
    if (input.eventTypeId) {
      et = await this.prisma.tenant.eventType.findFirst({ where: { id: input.eventTypeId, workspaceId }, include: eventTypeInclude });
      if (!et) throw new NotFoundException('Booking page not found');
    }
    const start = new Date(input.startAt);
    const end = new Date(start.getTime() + input.durationMin * MINUTE);
    await this.assertGoogleFree(hostUserId, start, end);

    const name = leadDisplayName(lead);
    const locationType = input.locationType ?? 'GOOGLE_MEET';
    const { booking } = await this.insert({
      workspaceId,
      eventTypeId: et?.id ?? null,
      hostUserId,
      leadId: lead.id,
      title: input.title ?? et?.title ?? `Meeting with ${name}`,
      start,
      durationMin: input.durationMin,
      bufferBeforeMin: et?.bufferBeforeMin ?? 0,
      bufferAfterMin: et?.bufferAfterMin ?? 0,
      timezone: m.workspace.timezone,
      inviteeName: name,
      inviteeEmail: lead.email,
      inviteePhone: lead.phone,
      notifyInvitee: (input.sendInvite ?? true) && !!lead.email,
      // The same "send invite" switch covers WhatsApp, when the lead has a phone number.
      notifyWhatsapp: (input.sendInvite ?? true) && !!lead.phone,
      answers: {},
      notes: input.notes ?? null,
      ...this.resolveLocation(locationType, input.location ?? null),
      createdById: m.userId,
    });
    await this.queue.add(JOBS.bookingCreated, { bookingId: booking.id } satisfies BookingJob, this.jobOpts());
    return toBooking(booking);
  }

  async update(m: WorkspaceMembership, id: string, input: UpdateBookingInput): Promise<BookingResponse> {
    const b = await this.find(m, id);
    if (input.startAt || input.durationMin) {
      if (b.status !== 'CONFIRMED') throw new BadRequestException('Only confirmed meetings can be moved');
      const start = input.startAt ? new Date(input.startAt) : b.startAt;
      const durationMin = input.durationMin ?? Math.round((b.endAt.getTime() - b.startAt.getTime()) / MINUTE);
      await this.assertGoogleFree(b.hostUserId, start, new Date(start.getTime() + durationMin * MINUTE), b);
      await this.move(
        b,
        start,
        durationMin,
        Math.round((b.startAt.getTime() - b.blockedStart.getTime()) / MINUTE),
        Math.round((b.blockedEnd.getTime() - b.endAt.getTime()) / MINUTE),
        m.userId,
      );
    }
    if (input.title !== undefined || input.notes !== undefined || input.status) {
      try {
        await this.prisma.tenant.booking.update({
          where: { id, workspaceId: m.workspaceId },
          data: { title: input.title, notes: input.notes, status: input.status },
        });
      } catch (err) {
        // Setting a past meeting back to CONFIRMED can collide with a newer booking.
        if (isOverlapError(err)) throw new ConflictException('That time is taken by another meeting');
        throw err;
      }
    }
    return toBooking(await this.find(m, id));
  }

  async cancel(m: WorkspaceMembership, id: string, reason: string | null): Promise<BookingResponse> {
    const b = await this.find(m, id);
    if (b.status === 'CANCELLED') return toBooking(b);
    await this.markCancelled(b, reason, m.userId, 'team');
    return toBooking(await this.find(m, id));
  }

  private async find(m: WorkspaceMembership, id: string): Promise<BookingWithRefs> {
    const b = await this.prisma.tenant.booking.findFirst({ where: { id, workspaceId: m.workspaceId }, include: bookingInclude });
    if (!b) throw new NotFoundException('Meeting not found');
    const limited = m.role === 'AGENT' && m.workspace.agentsSeeOwnLeadsOnly;
    if (limited && b.hostUserId !== m.userId && !isAdminRole(m.role)) throw new NotFoundException('Meeting not found');
    return b;
  }

  // ================================================================ Shared steps

  private resolveLocation(type: LocationType, value: string | null): { locationType: LocationType; location: string | null; meetingUrl: string | null } {
    switch (type) {
      case 'CUSTOM_LINK':
        return { locationType: type, location: value, meetingUrl: value };
      case 'IN_PERSON':
        return { locationType: type, location: value, meetingUrl: null };
      case 'PHONE':
        return { locationType: type, location: value || "We'll call you", meetingUrl: null };
      case 'GOOGLE_MEET':
        // The Meet link is created with the Google Calendar event (in the worker).
        return { locationType: type, location: null, meetingUrl: null };
    }
  }

  private async insert(d: {
    workspaceId: string;
    eventTypeId: string | null;
    hostUserId: string;
    leadId: string;
    title: string;
    start: Date;
    durationMin: number;
    bufferBeforeMin: number;
    bufferAfterMin: number;
    timezone: string;
    inviteeName: string;
    inviteeEmail: string | null;
    inviteePhone: string | null;
    notifyInvitee: boolean;
    notifyWhatsapp: boolean;
    answers: Record<string, string>;
    notes: string | null;
    locationType: LocationType;
    location: string | null;
    meetingUrl: string | null;
    createdById: string | null;
  }): Promise<{ booking: BookingWithRefs; token: string }> {
    const token = randomToken();
    const end = new Date(d.start.getTime() + d.durationMin * MINUTE);
    try {
      const booking = await this.prisma.tenant.$transaction(async (tx) => {
        const created = await tx.booking.create({
          data: {
            workspaceId: d.workspaceId,
            eventTypeId: d.eventTypeId,
            hostUserId: d.hostUserId,
            leadId: d.leadId,
            title: d.title,
            startAt: d.start,
            endAt: end,
            blockedStart: new Date(d.start.getTime() - d.bufferBeforeMin * MINUTE),
            blockedEnd: new Date(end.getTime() + d.bufferAfterMin * MINUTE),
            timezone: d.timezone,
            inviteeName: d.inviteeName,
            inviteeEmail: d.inviteeEmail,
            inviteePhone: d.inviteePhone,
            notifyInvitee: d.notifyInvitee,
            notifyWhatsapp: d.notifyWhatsapp,
            answers: d.answers,
            notes: d.notes,
            locationType: d.locationType,
            location: d.location,
            meetingUrl: d.meetingUrl,
            manageTokenHash: sha256(token),
            manageTokenEnc: encrypt(token, this.key),
            createdById: d.createdById,
          },
          include: bookingInclude,
        });
        await logActivity(tx, {
          workspaceId: d.workspaceId,
          leadId: d.leadId,
          actorId: d.createdById,
          type: 'BOOKING_CREATED',
          payload: { bookingId: created.id, title: d.title, startAt: d.start.toISOString(), hostId: d.hostUserId },
        });
        return created;
      });
      return { booking, token };
    } catch (err) {
      if (isOverlapError(err)) throw new ConflictException(TAKEN);
      throw err;
    }
  }

  private async move(
    b: { id: string; workspaceId: string; leadId: string; startAt: Date },
    start: Date,
    durationMin: number,
    bufferBeforeMin: number,
    bufferAfterMin: number,
    actorId: string | null,
    timezone?: string,
  ) {
    const end = new Date(start.getTime() + durationMin * MINUTE);
    try {
      await this.prisma.tenant.$transaction(async (tx) => {
        await tx.booking.update({
          where: { id: b.id, workspaceId: b.workspaceId },
          data: {
            startAt: start,
            endAt: end,
            blockedStart: new Date(start.getTime() - bufferBeforeMin * MINUTE),
            blockedEnd: new Date(end.getTime() + bufferAfterMin * MINUTE),
            sequence: { increment: 1 },
            ...(timezone ? { timezone } : {}),
          },
        });
        await logActivity(tx, {
          workspaceId: b.workspaceId,
          leadId: b.leadId,
          actorId,
          type: 'BOOKING_RESCHEDULED',
          payload: { bookingId: b.id, from: b.startAt.toISOString(), to: start.toISOString() },
        });
      });
    } catch (err) {
      if (isOverlapError(err)) throw new ConflictException(TAKEN);
      throw err;
    }
    await this.queue.add(JOBS.bookingRescheduled, { bookingId: b.id } satisfies BookingJob, this.jobOpts());
  }

  private async markCancelled(
    b: { id: string; workspaceId: string; leadId: string; title: string },
    reason: string | null,
    actorId: string | null,
    by: 'invitee' | 'team',
  ) {
    await this.prisma.tenant.$transaction(async (tx) => {
      await tx.booking.update({
        where: { id: b.id, workspaceId: b.workspaceId },
        data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason, sequence: { increment: 1 } },
      });
      await logActivity(tx, {
        workspaceId: b.workspaceId,
        leadId: b.leadId,
        actorId,
        type: 'BOOKING_CANCELLED',
        payload: { bookingId: b.id, title: b.title, by, reason },
      });
    });
    await this.queue.add(JOBS.bookingCancelled, { bookingId: b.id, by } satisfies BookingJob, this.jobOpts());
  }

  private async assertGoogleFree(userId: string, start: Date, end: Date, ignore?: { startAt: Date; endAt: Date }) {
    const busy = await this.google.busy(userId, new Date(start.getTime() - DAY), new Date(end.getTime() + DAY));
    const clash = busy.find(
      (x) =>
        x.start < end &&
        start < x.end &&
        !(ignore && x.start.getTime() === ignore.startAt.getTime() && x.end.getTime() === ignore.endAt.getTime()),
    );
    if (clash) throw new ConflictException('The host is busy at that time in Google Calendar');
  }

  private async memberIds(workspaceId: string): Promise<string[]> {
    const rows = await this.prisma.membership.findMany({ where: { workspaceId }, select: { userId: true } });
    return rows.map((r) => r.userId);
  }

  private get key(): Buffer {
    return Buffer.from(this.env.ENCRYPTION_KEY, 'base64');
  }

  private jobOpts() {
    return { attempts: 5, backoff: { type: 'exponential' as const, delay: 10_000 }, removeOnComplete: 500, removeOnFail: 1000 };
  }
}
