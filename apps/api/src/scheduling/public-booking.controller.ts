import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  cancelBookingSchema,
  publicBookSchema,
  rescheduleSchema,
  slotsQuerySchema,
  type CancelBookingInput,
  type PublicBookInput,
  type RescheduleInput,
  type SlotsQuery,
} from '@wtflo/shared';
import { z } from 'zod';
import { Public } from '../common/decorators.js';
import { clientMeta, type AppRequest } from '../common/request.js';
import { BookingsService } from './bookings.service.js';

const slotsQuery = slotsQuerySchema.extend({ reschedule: z.string().max(200).optional() });

/** The public booking page and the invitee's reschedule/cancel page. No login. */
@Public()
@Controller('public')
export class PublicBookingController {
  constructor(private readonly bookings: BookingsService) {}

  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Get('book/:workspace/:event')
  event(@Param('workspace') workspace: string, @Param('event') event: string) {
    return this.bookings.publicEvent(workspace, event);
  }

  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Get('book/:workspace/:event/slots')
  slots(
    @Param('workspace') workspace: string,
    @Param('event') event: string,
    @Query({ schema: slotsQuery }) q: SlotsQuery & { reschedule?: string },
  ) {
    return this.bookings.publicSlots(workspace, event, { ...q, rescheduleToken: q.reschedule });
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('book/:workspace/:event')
  book(
    @Param('workspace') workspace: string,
    @Param('event') event: string,
    @Body({ schema: publicBookSchema }) body: PublicBookInput,
    @Req() req: AppRequest,
  ) {
    return this.bookings.publicBook(workspace, event, body, clientMeta(req).ip);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get('bookings/:token')
  booking(@Param('token') token: string) {
    return this.bookings.publicGet(token);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('bookings/:token/reschedule')
  reschedule(@Param('token') token: string, @Body({ schema: rescheduleSchema }) body: RescheduleInput) {
    return this.bookings.publicReschedule(token, body);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('bookings/:token/cancel')
  cancel(@Param('token') token: string, @Body({ schema: cancelBookingSchema }) body: CancelBookingInput) {
    return this.bookings.publicCancel(token, body);
  }
}
