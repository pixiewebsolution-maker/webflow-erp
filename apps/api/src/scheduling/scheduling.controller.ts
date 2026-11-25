import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import {
  calendarQuerySchema,
  cancelBookingSchema,
  createBookingSchema,
  createEventTypeSchema,
  updateAvailabilitySchema,
  updateBookingSchema,
  updateEventTypeSchema,
  type CalendarQuery,
  type CancelBookingInput,
  type CreateBookingInput,
  type CreateEventTypeInput,
  type UpdateAvailabilityInput,
  type UpdateBookingInput,
  type UpdateEventTypeInput,
} from '@wtflo/shared';
import { z } from 'zod';
import { CurrentMembership, PaidFeature, Roles } from '../common/decorators.js';
import type { WorkspaceMembership } from '../common/request.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { AvailabilityService } from './availability.service.js';
import { BookingsService } from './bookings.service.js';
import { EventTypesService } from './event-types.service.js';

const userQuery = z.object({ userId: z.string().max(64).optional() });
const leadQuery = z.object({ leadId: z.string().min(1).max(64) });

// Calendar, booking pages and meetings need a plan once the free trial is over.
@PaidFeature()
@UseGuards(WorkspaceGuard)
@Controller()
export class SchedulingController {
  constructor(
    private readonly availability: AvailabilityService,
    private readonly eventTypes: EventTypesService,
    private readonly bookings: BookingsService,
  ) {}

  // ------------------------------------------------------------- Availability

  @Get('availability')
  getAvailability(@CurrentMembership() m: WorkspaceMembership, @Query({ schema: userQuery }) q: { userId?: string }) {
    return this.availability.get(m.workspaceId, q.userId ?? m.userId);
  }

  @Put('availability')
  updateAvailability(
    @CurrentMembership() m: WorkspaceMembership,
    @Query({ schema: userQuery }) q: { userId?: string },
    @Body({ schema: updateAvailabilitySchema }) body: UpdateAvailabilityInput,
  ) {
    return this.availability.update(m, q.userId ?? m.userId, body);
  }

  // ------------------------------------------------------------- Event types (booking pages)

  @Get('event-types')
  listEventTypes(@CurrentMembership() m: WorkspaceMembership) {
    return this.eventTypes.list(m);
  }

  @Roles('OWNER', 'ADMIN')
  @Post('event-types')
  createEventType(@CurrentMembership() m: WorkspaceMembership, @Body({ schema: createEventTypeSchema }) body: CreateEventTypeInput) {
    return this.eventTypes.create(m, body);
  }

  @Get('event-types/:id')
  getEventType(@CurrentMembership() m: WorkspaceMembership, @Param('id') id: string) {
    return this.eventTypes.get(m, id);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('event-types/:id')
  updateEventType(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Body({ schema: updateEventTypeSchema }) body: UpdateEventTypeInput,
  ) {
    return this.eventTypes.update(m, id, body);
  }

  @Roles('OWNER', 'ADMIN')
  @HttpCode(204)
  @Delete('event-types/:id')
  async removeEventType(@CurrentMembership() m: WorkspaceMembership, @Param('id') id: string) {
    await this.eventTypes.remove(m, id);
  }

  // ------------------------------------------------------------- Bookings

  @Get('calendar')
  calendar(@CurrentMembership() m: WorkspaceMembership, @Query({ schema: calendarQuerySchema }) q: CalendarQuery) {
    return this.bookings.calendar(m, q);
  }

  @Get('bookings')
  listBookings(@CurrentMembership() m: WorkspaceMembership, @Query({ schema: leadQuery }) q: { leadId: string }) {
    return this.bookings.list(m, q.leadId);
  }

  @Post('bookings')
  createBooking(@CurrentMembership() m: WorkspaceMembership, @Body({ schema: createBookingSchema }) body: CreateBookingInput) {
    return this.bookings.create(m, body);
  }

  @Patch('bookings/:id')
  updateBooking(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Body({ schema: updateBookingSchema }) body: UpdateBookingInput,
  ) {
    return this.bookings.update(m, id, body);
  }

  @HttpCode(200)
  @Post('bookings/:id/cancel')
  cancelBooking(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Body({ schema: cancelBookingSchema }) body: CancelBookingInput,
  ) {
    return this.bookings.cancel(m, id, body.reason ?? null);
  }
}
