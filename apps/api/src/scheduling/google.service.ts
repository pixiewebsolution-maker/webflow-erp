import { Inject, Injectable, Logger } from '@nestjs/common';
import type { GoogleCalendarListItem } from '@wtflo/shared';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { decrypt, encrypt, randomToken } from '../common/crypto.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const API = 'https://www.googleapis.com/calendar/v3';
/** Write events + read free/busy and the calendar list. */
const SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.readonly',
];

export class GoogleAuthError extends Error {}

export interface GoogleEventInput {
  calendarId: string;
  requestId: string;
  summary: string;
  description: string;
  start: Date;
  end: Date;
  location?: string | null;
  attendee?: { email: string; name: string } | null;
  addMeet: boolean;
}

/** Google Calendar over plain HTTPS (no SDK). Tokens are stored encrypted. */
@Injectable()
export class GoogleCalendarService {
  private readonly logger = new Logger(GoogleCalendarService.name);
  private readonly key: Buffer;
  /** Short cache so a booking page loading many days doesn't hit Google for each request. */
  private readonly busyCache = new Map<string, { at: number; busy: { start: Date; end: Date }[] }>();

  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {
    this.key = Buffer.from(env.ENCRYPTION_KEY, 'base64');
  }

  get configured(): boolean {
    return !!this.env.GOOGLE_CLIENT_ID && !!this.env.GOOGLE_CLIENT_SECRET;
  }

  get redirectUri(): string {
    // Through the app domain, so the browser sends the session cookie on the callback.
    return `${this.env.APP_URL}/api/v1/integrations/google/callback`;
  }

  // ------------------------------------------------------------- OAuth

  /** Signed, expiring state that ties the callback to the user who started it. */
  makeState(userId: string): string {
    const payload = `${userId}.${Date.now() + 10 * 60_000}.${randomToken(8)}`;
    return `${Buffer.from(payload).toString('base64url')}.${this.sign(payload)}`;
  }

  readState(state: string): string | null {
    const [encoded, sig] = state.split('.');
    if (!encoded || !sig) return null;
    const payload = Buffer.from(encoded, 'base64url').toString();
    const expected = Buffer.from(this.sign(payload));
    const given = Buffer.from(sig);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    const [userId, expires] = payload.split('.');
    if (!userId || Number(expires) < Date.now()) return null;
    return userId;
  }

  private sign(payload: string): string {
    return createHmac('sha256', this.key).update(`google-oauth:${payload}`).digest('base64url');
  }

  authUrl(state: string): string {
    const params = new URLSearchParams({
      client_id: this.env.GOOGLE_CLIENT_ID ?? '',
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: SCOPES.join(' '),
      access_type: 'offline',
      prompt: 'consent', // always return a refresh token
      include_granted_scopes: 'true',
      state,
    });
    return `${AUTH_URL}?${params}`;
  }

  /** Exchanges the OAuth code and stores the connection for this user. */
  async connect(userId: string, code: string): Promise<string> {
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: this.env.GOOGLE_CLIENT_ID ?? '',
        client_secret: this.env.GOOGLE_CLIENT_SECRET ?? '',
        redirect_uri: this.redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    const body = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      id_token?: string;
      scope?: string;
      error_description?: string;
    };
    if (!res.ok || !body.access_token) throw new Error(body.error_description ?? 'Google sign-in failed');
    if (!body.refresh_token) throw new Error('Google did not return offline access. Please try again.');
    if (!body.scope?.includes('calendar.events')) {
      throw new Error('Calendar access was not granted. Tick the calendar boxes on the Google screen.');
    }
    // The ID token comes straight from Google over TLS, so reading its payload is enough here.
    const claims = JSON.parse(Buffer.from(body.id_token?.split('.')[1] ?? 'e30', 'base64url').toString()) as {
      email?: string;
    };
    const data = {
      googleEmail: claims.email ?? 'unknown',
      refreshTokenEnc: encrypt(body.refresh_token, this.key),
      accessTokenEnc: encrypt(body.access_token, this.key),
      accessExpiresAt: new Date(Date.now() + (body.expires_in ?? 3600) * 1000),
      status: 'OK',
      lastError: null,
    };
    await this.prisma.googleCalendarConnection.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
    this.clearCache(userId);
    return data.googleEmail;
  }

  async disconnect(userId: string): Promise<void> {
    const conn = await this.prisma.googleCalendarConnection.findUnique({ where: { userId } });
    if (!conn) return;
    try {
      await fetch(`${REVOKE_URL}?token=${encodeURIComponent(decrypt(conn.refreshTokenEnc, this.key))}`, { method: 'POST' });
    } catch (err) {
      this.logger.warn(`Revoking Google token failed: ${(err as Error).message}`);
    }
    await this.prisma.googleCalendarConnection.delete({ where: { userId } });
    this.clearCache(userId);
  }

  /** A valid access token, refreshed when it's about to expire. Marks the connection broken on revoke. */
  private async accessToken(userId: string): Promise<string | null> {
    const conn = await this.prisma.googleCalendarConnection.findUnique({ where: { userId } });
    if (!conn || conn.status !== 'OK' || !this.configured) return null;
    if (conn.accessTokenEnc && conn.accessExpiresAt && conn.accessExpiresAt.getTime() > Date.now() + 60_000) {
      return decrypt(conn.accessTokenEnc, this.key);
    }
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.env.GOOGLE_CLIENT_ID ?? '',
        client_secret: this.env.GOOGLE_CLIENT_SECRET ?? '',
        refresh_token: decrypt(conn.refreshTokenEnc, this.key),
        grant_type: 'refresh_token',
      }),
    });
    const body = (await res.json()) as { access_token?: string; expires_in?: number; error?: string };
    if (!res.ok || !body.access_token) {
      if (body.error === 'invalid_grant') {
        await this.markBroken(userId, 'Google access was revoked or expired. Reconnect your calendar.');
        return null;
      }
      throw new GoogleAuthError(`Token refresh failed: ${body.error ?? res.status}`);
    }
    await this.prisma.googleCalendarConnection.update({
      where: { userId },
      data: {
        accessTokenEnc: encrypt(body.access_token, this.key),
        accessExpiresAt: new Date(Date.now() + (body.expires_in ?? 3600) * 1000),
      },
    });
    return body.access_token;
  }

  private async markBroken(userId: string, message: string) {
    await this.prisma.googleCalendarConnection.update({ where: { userId }, data: { status: 'ERROR', lastError: message } });
    this.logger.warn(`Google connection for ${userId} broken: ${message}`);
  }

  private async call<T>(userId: string, path: string, init: RequestInit = {}): Promise<T | null> {
    const token = await this.accessToken(userId);
    if (!token) return null;
    const res = await fetch(`${API}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init.headers as Record<string, string> | undefined) },
    });
    if (res.status === 401 || res.status === 403) {
      const text = await res.text();
      if (res.status === 401 || /insufficient/i.test(text)) {
        await this.markBroken(userId, 'Google rejected the calendar access. Reconnect your calendar.');
      }
      throw new GoogleAuthError(`Google API ${res.status}: ${text.slice(0, 200)}`);
    }
    if (res.status === 204 || res.status === 410) return null; // deleted / already gone
    if (!res.ok) throw new Error(`Google API ${res.status}: ${(await res.text()).slice(0, 300)}`);
    return (await res.json()) as T;
  }

  // ------------------------------------------------------------- Calendar operations

  async listCalendars(userId: string): Promise<GoogleCalendarListItem[]> {
    const data = await this.call<{ items?: { id: string; summary: string; primary?: boolean; accessRole: string }[] }>(
      userId,
      '/users/me/calendarList?minAccessRole=reader',
    );
    return (data?.items ?? []).map((c) => ({ id: c.id, summary: c.summary, primary: !!c.primary, accessRole: c.accessRole }));
  }

  /** Busy times from the user's chosen calendars. Never throws: on error, returns [] (and logs). */
  async busy(userId: string, from: Date, to: Date): Promise<{ start: Date; end: Date }[]> {
    const cacheKey = `${userId}:${from.getTime()}:${to.getTime()}`;
    const hit = this.busyCache.get(cacheKey);
    if (hit && Date.now() - hit.at < 60_000) return hit.busy;
    try {
      const conn = await this.prisma.googleCalendarConnection.findUnique({ where: { userId } });
      if (!conn || conn.status !== 'OK' || conn.busyCalendarIds.length === 0) return [];
      const data = await this.call<{ calendars?: Record<string, { busy?: { start: string; end: string }[] }> }>(
        userId,
        '/freeBusy',
        {
          method: 'POST',
          body: JSON.stringify({
            timeMin: from.toISOString(),
            timeMax: to.toISOString(),
            items: conn.busyCalendarIds.map((id) => ({ id })),
          }),
        },
      );
      const busy = Object.values(data?.calendars ?? {})
        .flatMap((c) => c.busy ?? [])
        .map((b) => ({ start: new Date(b.start), end: new Date(b.end) }));
      this.busyCache.set(cacheKey, { at: Date.now(), busy });
      if (this.busyCache.size > 500) this.busyCache.clear();
      return busy;
    } catch (err) {
      this.logger.warn(`Google free/busy failed for ${userId}: ${(err as Error).message}`);
      return [];
    }
  }

  /** Creates the event (Google emails the attendee its own invite). Returns null if not connected. */
  async createEvent(userId: string, e: GoogleEventInput): Promise<{ id: string; meetUrl: string | null } | null> {
    const data = await this.call<{ id: string; hangoutLink?: string }>(
      userId,
      `/calendars/${encodeURIComponent(e.calendarId)}/events?conferenceDataVersion=1&sendUpdates=all`,
      { method: 'POST', body: JSON.stringify(this.eventBody(e)) },
    );
    this.clearCache(userId);
    return data ? { id: data.id, meetUrl: data.hangoutLink ?? null } : null;
  }

  async updateEvent(userId: string, calendarId: string, eventId: string, e: Pick<GoogleEventInput, 'start' | 'end' | 'summary'>) {
    await this.call(userId, `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?sendUpdates=all`, {
      method: 'PATCH',
      body: JSON.stringify({
        summary: e.summary,
        start: { dateTime: e.start.toISOString() },
        end: { dateTime: e.end.toISOString() },
      }),
    });
    this.clearCache(userId);
  }

  async deleteEvent(userId: string, calendarId: string, eventId: string) {
    await this.call(userId, `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?sendUpdates=all`, {
      method: 'DELETE',
    });
    this.clearCache(userId);
  }

  private eventBody(e: GoogleEventInput) {
    return {
      summary: e.summary,
      description: e.description,
      location: e.location ?? undefined,
      start: { dateTime: e.start.toISOString() },
      end: { dateTime: e.end.toISOString() },
      attendees: e.attendee ? [{ email: e.attendee.email, displayName: e.attendee.name }] : [],
      reminders: { useDefault: true },
      ...(e.addMeet
        ? { conferenceData: { createRequest: { requestId: e.requestId, conferenceSolutionKey: { type: 'hangoutsMeet' } } } }
        : {}),
    };
  }

  private clearCache(userId: string) {
    for (const key of this.busyCache.keys()) if (key.startsWith(`${userId}:`)) this.busyCache.delete(key);
  }
}
