import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { JOBS, LOCATION_LABELS, QUEUES, normalizePhone, type BookingQuestion } from '@wtflo/shared';
import { Queue } from 'bullmq';
import { formatInTimeZone } from 'date-fns-tz';
import { decrypt } from '../common/crypto.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import type { BookingEmailDetails } from '../mail/booking-templates.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { BookingJob } from './bookings.service.js';
import { GoogleAuthError, GoogleCalendarService } from './google.service.js';
import { buildIcs } from './ics.js';
import { WhatsappPermanentError, WhatsappService } from './whatsapp.service.js';

export interface ReminderJob {
  bookingId: string;
  /** The start time this reminder was scheduled for; skipped if the meeting moved. */
  startAt: string;
  kind: '24h' | '1h' | '30m';
}

/** One WhatsApp message about a booking: the confirmation, or one of the reminders. */
export interface WhatsappJob {
  bookingId: string;
  /** The start time it was queued for; skipped if the meeting moved or was cancelled. */
  startAt: string;
  kind: 'confirmed' | ReminderJob['kind'];
}

const REMINDERS: { kind: ReminderJob['kind']; beforeMs: number; inLabel: string }[] = [
  { kind: '24h', beforeMs: 24 * 3600_000, inLabel: 'tomorrow' },
  { kind: '1h', beforeMs: 3600_000, inLabel: 'in 1 hour' },
  { kind: '30m', beforeMs: 30 * 60_000, inLabel: 'in 30 minutes' },
];

/**
 * What happens after a booking changes, run in the worker: Google Calendar sync, emails with
 * calendar invites, and reminders. Kept out of the request so a slow Google API or mail server
 * never slows down the booking page.
 */
@Injectable()
export class BookingEffectsService {
  private readonly logger = new Logger(BookingEffectsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly google: GoogleCalendarService,
    private readonly mail: MailService,
    private readonly whatsappApi: WhatsappService,
    @InjectQueue(QUEUES.calendar) private readonly queue: Queue,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private load(id: string) {
    return this.prisma.booking.findUnique({
      where: { id },
      include: {
        host: { select: { id: true, name: true, email: true, timezone: true, googleCalendar: true } },
        workspace: { select: { name: true, slug: true, timezone: true, country: true } },
        eventType: { select: { slug: true, active: true, questions: true } },
      },
    });
  }

  private manageUrl(tokenEnc: string): string {
    return `${this.env.APP_URL}/booking/${decrypt(tokenEnc, Buffer.from(this.env.ENCRYPTION_KEY, 'base64'))}`;
  }

  private when(date: Date, timezone: string): string {
    return `${formatInTimeZone(date, timezone, "EEEE d MMMM yyyy, h:mm a")} (${timezone})`;
  }

  // ------------------------------------------------------------- Created

  async created({ bookingId }: BookingJob): Promise<void> {
    let b = await this.load(bookingId);
    if (!b || b.status !== 'CONFIRMED') return;
    const inviteInvitee = b.notifyInvitee && !!b.inviteeEmail;
    let googleInvited = false;

    // 1. Google Calendar (the host's), with a Meet link when asked. Google emails the invitee itself.
    if (b.host.googleCalendar?.status === 'OK' && !b.googleEventId) {
      try {
        const event = await this.google.createEvent(b.hostUserId, {
          calendarId: b.host.googleCalendar.targetCalendarId,
          requestId: b.id,
          summary: inviteInvitee ? `${b.title}: ${b.inviteeName} & ${b.host.name}` : `${b.title}: ${b.inviteeName}`,
          description: this.description(b),
          start: b.startAt,
          end: b.endAt,
          location: b.location,
          attendee: inviteInvitee ? { email: b.inviteeEmail!, name: b.inviteeName } : null,
          addMeet: b.locationType === 'GOOGLE_MEET',
        });
        if (event) {
          await this.prisma.booking.update({
            where: { id: b.id },
            data: {
              googleEventId: event.id,
              googleCalendarId: b.host.googleCalendar.targetCalendarId,
              ...(b.locationType === 'GOOGLE_MEET' && event.meetUrl ? { meetingUrl: event.meetUrl } : {}),
            },
          });
          googleInvited = inviteInvitee;
        }
      } catch (err) {
        // Auth problems: carry on without Google (the connection is marked broken). Anything else: retry the job.
        if (!(err instanceof GoogleAuthError)) throw err;
        this.logger.warn(`Google event not created for booking ${b.id}: ${err.message}`);
      }
      b = (await this.load(bookingId))!;
    }

    const details = this.details(b);
    // 2. Invitee confirmation (+ our own calendar invite when Google didn't send one).
    if (inviteInvitee) {
      await this.mail.send({
        to: b.inviteeEmail!,
        template: 'booking-confirmed',
        workspaceId: b.workspaceId,
        data: { ...details(b.timezone), inviteeName: b.inviteeName, manageUrl: this.manageUrl(b.manageTokenEnc) },
        ics: googleInvited ? undefined : { method: 'REQUEST', content: this.ics(b, 'REQUEST') },
      });
    }
    // 3. WhatsApp confirmation, right away (its own job, so a WhatsApp hiccup never re-sends the email).
    await this.queueWhatsapp(b.id, b.startAt, 'confirmed');
    // 4. Tell the host, unless they booked it themselves.
    if (b.createdById !== b.hostUserId) await this.notifyHost(b, 'new');
    // 5. Reminders (email and WhatsApp): 24 hours, 1 hour and 30 minutes before.
    await this.scheduleReminders(b.id, b.startAt);
  }

  // ------------------------------------------------------------- Rescheduled

  async rescheduled({ bookingId }: BookingJob): Promise<void> {
    const b = await this.load(bookingId);
    if (!b || b.status !== 'CONFIRMED') return;
    let googleUpdated = false;
    if (b.googleEventId && b.googleCalendarId && b.host.googleCalendar?.status === 'OK') {
      try {
        await this.google.updateEvent(b.hostUserId, b.googleCalendarId, b.googleEventId, {
          start: b.startAt,
          end: b.endAt,
          summary: b.title,
        });
        googleUpdated = true;
      } catch (err) {
        if (!(err instanceof GoogleAuthError)) throw err;
      }
    }
    if (b.notifyInvitee && b.inviteeEmail) {
      await this.mail.send({
        to: b.inviteeEmail,
        template: 'booking-rescheduled',
        workspaceId: b.workspaceId,
        data: { ...this.details(b)(b.timezone), inviteeName: b.inviteeName, manageUrl: this.manageUrl(b.manageTokenEnc) },
        ics: googleUpdated ? undefined : { method: 'REQUEST', content: this.ics(b, 'REQUEST') },
      });
    }
    await this.notifyHost(b, 'rescheduled');
    await this.scheduleReminders(b.id, b.startAt);
  }

  // ------------------------------------------------------------- Cancelled

  async cancelled({ bookingId, by }: BookingJob): Promise<void> {
    const b = await this.load(bookingId);
    if (!b || b.status !== 'CANCELLED') return;
    let googleCancelled = false;
    if (b.googleEventId && b.googleCalendarId && b.host.googleCalendar?.status === 'OK') {
      try {
        await this.google.deleteEvent(b.hostUserId, b.googleCalendarId, b.googleEventId);
        googleCancelled = true;
      } catch (err) {
        if (!(err instanceof GoogleAuthError)) throw err;
      }
    }
    if (b.notifyInvitee && b.inviteeEmail) {
      const rebookUrl = b.eventType?.active ? `${this.env.APP_URL}/book/${b.workspace.slug}/${b.eventType.slug}` : null;
      await this.mail.send({
        to: b.inviteeEmail,
        template: 'booking-cancelled',
        workspaceId: b.workspaceId,
        data: { ...this.details(b)(b.timezone), recipientName: b.inviteeName, reason: b.cancelReason, rebookUrl },
        ics: googleCancelled ? undefined : { method: 'CANCEL', content: this.ics(b, 'CANCEL') },
      });
    }
    if (by === 'invitee') await this.notifyHost(b, 'cancelled');
  }

  // ------------------------------------------------------------- Reminders

  async scheduleReminders(bookingId: string, startAt: Date): Promise<void> {
    for (const r of REMINDERS) {
      const delay = startAt.getTime() - r.beforeMs - Date.now();
      if (delay <= 0) continue;
      const job: ReminderJob = { bookingId, startAt: startAt.toISOString(), kind: r.kind };
      await this.queue.add(JOBS.bookingReminder, job, {
        delay,
        // One job per booking, kind and start time: rescheduling creates new ones, old ones skip themselves.
        jobId: `reminder-${bookingId}-${r.kind}-${startAt.getTime()}`,
        attempts: 3,
        backoff: { type: 'exponential', delay: 30_000 },
        removeOnComplete: 500,
        removeOnFail: 500,
      });
    }
  }

  async reminder(job: ReminderJob): Promise<void> {
    const b = await this.load(job.bookingId);
    if (!b || b.status !== 'CONFIRMED' || b.startAt.toISOString() !== job.startAt) return;
    await this.queueWhatsapp(b.id, b.startAt, job.kind);
    if (!b.notifyInvitee || !b.inviteeEmail) return;
    const r = REMINDERS.find((x) => x.kind === job.kind)!;
    await this.mail.send({
      to: b.inviteeEmail,
      template: 'booking-reminder',
      workspaceId: b.workspaceId,
      data: {
        ...this.details(b)(b.timezone),
        inviteeName: b.inviteeName,
        manageUrl: this.manageUrl(b.manageTokenEnc),
        inLabel: r.inLabel,
      },
    });
  }

  // ------------------------------------------------------------- WhatsApp

  private async queueWhatsapp(bookingId: string, startAt: Date, kind: WhatsappJob['kind']): Promise<void> {
    if (!this.whatsappApi.configured) return;
    const job: WhatsappJob = { bookingId, startAt: startAt.toISOString(), kind };
    await this.queue.add(JOBS.bookingWhatsapp, job, {
      jobId: `whatsapp-${bookingId}-${kind}-${startAt.getTime()}`,
      attempts: 4,
      backoff: { type: 'exponential', delay: 30_000 },
      removeOnComplete: 500,
      removeOnFail: 1000,
    });
  }

  /**
   * Sends one WhatsApp message to the invitee. Template parameters, in order:
   * {{1}} first name, {{2}} meeting title, {{3}} company (workspace) name,
   * {{4}} when (with "in 30 minutes" etc. for reminders), {{5}} join or manage link.
   */
  async whatsapp(job: WhatsappJob): Promise<void> {
    if (!this.whatsappApi.configured) return;
    const b = await this.load(job.bookingId);
    if (!b || b.status !== 'CONFIRMED' || b.startAt.toISOString() !== job.startAt) return;
    if (!b.notifyWhatsapp || !b.inviteePhone) return;
    const to = normalizePhone(b.inviteePhone, b.workspace.country ?? undefined);
    if (!to) {
      this.logger.warn(`WhatsApp skipped for booking ${b.id}: "${b.inviteePhone}" isn't a valid phone number`);
      return;
    }
    const when = this.when(b.startAt, b.timezone);
    const reminder = REMINDERS.find((r) => r.kind === job.kind);
    const params = [
      b.inviteeName.split(/\s+/)[0] ?? b.inviteeName,
      b.title,
      b.workspace.name,
      reminder ? `${reminder.inLabel}, ${when}` : when,
      b.meetingUrl ?? this.manageUrl(b.manageTokenEnc),
    ];
    try {
      await this.whatsappApi.sendTemplate(to, job.kind === 'confirmed' ? 'confirmed' : 'reminder', params);
    } catch (err) {
      // Retrying won't fix a bad number or an unapproved template: log it and stop.
      if (err instanceof WhatsappPermanentError) {
        this.logger.warn(`WhatsApp not sent for booking ${b.id}: ${err.message}`);
        return;
      }
      throw err;
    }
  }

  // ------------------------------------------------------------- Helpers

  private async notifyHost(b: NonNullable<Awaited<ReturnType<typeof this.load>>>, kind: 'new' | 'rescheduled' | 'cancelled') {
    const questions = (b.eventType?.questions ?? []) as unknown as BookingQuestion[];
    const answers = Object.entries((b.answers ?? {}) as Record<string, string>).map(([id, value]) => ({
      label: questions.find((q) => q.id === id)?.label ?? id,
      value,
    }));
    if (b.notes) answers.push({ label: 'Notes', value: b.notes });
    const hostTz = b.host.timezone !== 'UTC' ? b.host.timezone : b.workspace.timezone;
    await this.mail.send({
      to: b.host.email,
      template: 'booking-host',
      workspaceId: b.workspaceId,
      data: {
        ...this.details(b)(hostTz),
        kind,
        inviteeName: b.inviteeName,
        inviteeEmail: b.inviteeEmail,
        inviteePhone: b.inviteePhone,
        answers,
        reason: kind === 'cancelled' ? b.cancelReason : null,
        leadUrl: `${this.env.APP_URL}/app/leads/${b.leadId}`,
      },
    });
  }

  private details(b: NonNullable<Awaited<ReturnType<typeof this.load>>>) {
    return (timezone: string): BookingEmailDetails => ({
      title: b.title,
      when: this.when(b.startAt, timezone),
      durationMin: Math.round((b.endAt.getTime() - b.startAt.getTime()) / 60_000),
      hostName: b.host.name,
      workspaceName: b.workspace.name,
      location: b.location ?? (b.locationType === 'GOOGLE_MEET' && !b.meetingUrl ? 'Video call (link to follow)' : LOCATION_LABELS[b.locationType]),
      meetingUrl: b.meetingUrl,
    });
  }

  private description(b: NonNullable<Awaited<ReturnType<typeof this.load>>>): string {
    const lines = [`Booked with ${b.workspace.name} via Wtflo CRM.`];
    if (b.inviteePhone) lines.push(`Phone: ${b.inviteePhone}`);
    if (b.notes) lines.push(`Notes: ${b.notes}`);
    lines.push('', `Reschedule or cancel: ${this.manageUrl(b.manageTokenEnc)}`);
    return lines.join('\n');
  }

  private ics(b: NonNullable<Awaited<ReturnType<typeof this.load>>>, method: 'REQUEST' | 'CANCEL'): string {
    return buildIcs({
      uid: `${b.id}@wtflo`,
      sequence: b.sequence,
      start: b.startAt,
      end: b.endAt,
      summary: `${b.title} with ${b.host.name}`,
      description: this.description(b),
      location: b.meetingUrl ?? b.location,
      url: b.meetingUrl,
      organizer: { name: b.host.name, email: b.host.email },
      attendee: { name: b.inviteeName, email: b.inviteeEmail ?? '' },
      method,
    });
  }
}
