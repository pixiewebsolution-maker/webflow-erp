import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@wtflo/shared';
import { CrmCoreModule } from '../crm/crm.module.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { AvailabilityService } from './availability.service.js';
import { BookingEffectsService } from './booking-effects.service.js';
import { BookingsService } from './bookings.service.js';
import { EventTypesService } from './event-types.service.js';
import { GoogleController } from './google.controller.js';
import { GoogleCalendarService } from './google.service.js';
import { PublicBookingController } from './public-booking.controller.js';
import { SchedulingController } from './scheduling.controller.js';
import { TurnstileService } from './turnstile.js';
import { WhatsappService } from './whatsapp.service.js';

/** Scheduling services shared by the HTTP app and the worker. */
@Module({
  imports: [CrmCoreModule, BullModule.registerQueue({ name: QUEUES.calendar })],
  providers: [AvailabilityService, GoogleCalendarService, TurnstileService, BookingsService, BookingEffectsService, WhatsappService],
  exports: [AvailabilityService, GoogleCalendarService, BookingsService, BookingEffectsService, BullModule],
})
export class SchedulingCoreModule {}

/** Availability, booking pages, bookings, public booking and Google Calendar API. */
@Module({
  imports: [SchedulingCoreModule],
  controllers: [SchedulingController, PublicBookingController, GoogleController],
  providers: [EventTypesService, WorkspaceGuard],
})
export class SchedulingModule {}
