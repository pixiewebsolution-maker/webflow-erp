import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Logger,
  Patch,
  Query,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { googleSettingsSchema, type GoogleConnectionResponse, type GoogleSettingsInput } from '@wtflo/shared';
import type { Response } from 'express';
import { CurrentUser } from '../common/decorators.js';
import type { AuthUser } from '../common/request.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { GoogleCalendarService } from './google.service.js';

/** Each user connects their own Google Calendar (used in every workspace they belong to). */
@Controller('integrations/google')
export class GoogleController {
  private readonly logger = new Logger(GoogleController.name);

  constructor(
    private readonly google: GoogleCalendarService,
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Get()
  async status(@CurrentUser() user: AuthUser): Promise<GoogleConnectionResponse> {
    const conn = await this.prisma.googleCalendarConnection.findUnique({ where: { userId: user.id } });
    return {
      available: this.google.configured,
      connected: !!conn,
      googleEmail: conn?.googleEmail ?? null,
      status: (conn?.status as 'OK' | 'ERROR' | undefined) ?? null,
      lastError: conn?.lastError ?? null,
      busyCalendarIds: conn?.busyCalendarIds ?? [],
      targetCalendarId: conn?.targetCalendarId ?? null,
    };
  }

  /** Returns Google's consent-screen URL; the browser navigates there. */
  @Get('connect')
  connect(@CurrentUser() user: AuthUser) {
    if (!this.google.configured) {
      throw new ServiceUnavailableException('Google Calendar is not set up on this server yet');
    }
    return { url: this.google.authUrl(this.google.makeState(user.id)) };
  }

  /** Google redirects here (through the app domain, so the session cookie is present). */
  @SkipThrottle()
  @Get('callback')
  async callback(
    @CurrentUser() user: AuthUser,
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Res() res: Response,
  ) {
    const back = (params: string) => res.redirect(`${this.env.APP_URL}/app/settings/integrations?${params}`);
    if (error) return back(`google=error&reason=${encodeURIComponent(error === 'access_denied' ? 'You cancelled the Google sign-in.' : error)}`);
    if (!code || !state || this.google.readState(state) !== user.id) {
      return back(`google=error&reason=${encodeURIComponent('The sign-in link expired. Please try again.')}`);
    }
    try {
      await this.google.connect(user.id, code);
      return back('google=connected');
    } catch (err) {
      this.logger.warn(`Google connect failed for ${user.id}: ${(err as Error).message}`);
      return back(`google=error&reason=${encodeURIComponent((err as Error).message)}`);
    }
  }

  @Get('calendars')
  calendars(@CurrentUser() user: AuthUser) {
    return this.google.listCalendars(user.id);
  }

  @Patch()
  async update(@CurrentUser() user: AuthUser, @Body({ schema: googleSettingsSchema }) body: GoogleSettingsInput) {
    const conn = await this.prisma.googleCalendarConnection.findUnique({ where: { userId: user.id } });
    if (!conn) throw new BadRequestException('Connect Google Calendar first');
    await this.prisma.googleCalendarConnection.update({
      where: { userId: user.id },
      data: { busyCalendarIds: [...new Set(body.busyCalendarIds)], targetCalendarId: body.targetCalendarId },
    });
    return this.status(user);
  }

  @HttpCode(204)
  @Delete()
  async disconnect(@CurrentUser() user: AuthUser) {
    await this.google.disconnect(user.id);
  }
}
