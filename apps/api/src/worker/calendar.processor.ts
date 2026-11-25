import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { JOBS, QUEUES } from '@wtflo/shared';
import type { Job } from 'bullmq';
import { BookingEffectsService, type ReminderJob, type WhatsappJob } from '../scheduling/booking-effects.service.js';
import type { BookingJob } from '../scheduling/bookings.service.js';

@Processor(QUEUES.calendar, { concurrency: 5 })
export class CalendarProcessor extends WorkerHost {
  private readonly logger = new Logger(CalendarProcessor.name);

  constructor(private readonly effects: BookingEffectsService) {
    super();
  }

  async process(job: Job): Promise<unknown> {
    switch (job.name) {
      case JOBS.bookingCreated:
        return this.effects.created(job.data as BookingJob);
      case JOBS.bookingRescheduled:
        return this.effects.rescheduled(job.data as BookingJob);
      case JOBS.bookingCancelled:
        return this.effects.cancelled(job.data as BookingJob);
      case JOBS.bookingReminder:
        return this.effects.reminder(job.data as ReminderJob);
      case JOBS.bookingWhatsapp:
        return this.effects.whatsapp(job.data as WhatsappJob);
      default:
        this.logger.warn(`Unknown job "${job.name}" on ${QUEUES.calendar}`);
        return undefined;
    }
  }
}
