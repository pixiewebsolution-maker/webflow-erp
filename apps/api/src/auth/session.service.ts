import { Inject, Injectable } from '@nestjs/common';
import { SESSION_COOKIE } from '@wtflo/shared';
import type { Response } from 'express';
import { randomToken, sha256 } from '../common/crypto.js';
import type { AuthUser } from '../common/request.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';

const SESSION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Extend a session when less than this much time is left. */
const RENEW_WHEN_LEFT_MS = 15 * DAY_MS;
/** Only write lastSeenAt this often, to avoid a DB write on every request. */
const TOUCH_EVERY_MS = 60 * 60 * 1000;

const userSelect = {
  id: true,
  email: true,
  name: true,
  timezone: true,
  avatarUrl: true,
  emailVerifiedAt: true,
} as const;

@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async create(
    userId: string,
    res: Response,
    meta: { ip: string | null; userAgent: string | null },
  ): Promise<void> {
    const token = randomToken();
    const expiresAt = new Date(Date.now() + SESSION_DAYS * DAY_MS);
    await this.prisma.session.create({
      data: { userId, tokenHash: sha256(token), expiresAt, ip: meta.ip, userAgent: meta.userAgent },
    });
    this.setCookie(res, token, expiresAt);
  }

  /** Returns the session's user, or null when the token is unknown or expired. Renews long-lived sessions. */
  async validate(
    token: string,
    res: Response,
  ): Promise<{ sessionId: string; user: AuthUser } | null> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: sha256(token) },
      include: { user: { select: userSelect } },
    });
    if (!session) return null;

    const now = Date.now();
    if (session.expiresAt.getTime() <= now) {
      await this.prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
      return null;
    }

    const renew = session.expiresAt.getTime() - now < RENEW_WHEN_LEFT_MS;
    const touch = now - session.lastSeenAt.getTime() > TOUCH_EVERY_MS;
    if (renew || touch) {
      const expiresAt = renew ? new Date(now + SESSION_DAYS * DAY_MS) : session.expiresAt;
      await this.prisma.session.update({
        where: { id: session.id },
        data: { lastSeenAt: new Date(now), expiresAt },
      });
      if (renew) this.setCookie(res, token, expiresAt);
    }

    return { sessionId: session.id, user: session.user };
  }

  async destroy(sessionId: string, res: Response): Promise<void> {
    await this.prisma.session.deleteMany({ where: { id: sessionId } });
    this.clearCookie(res);
  }

  /** Signs the user out everywhere, optionally keeping one session (the current one). */
  async destroyAllForUser(userId: string, exceptSessionId?: string): Promise<void> {
    await this.prisma.session.deleteMany({
      where: { userId, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
    });
  }

  clearCookie(res: Response): void {
    res.clearCookie(SESSION_COOKIE, this.cookieOptions());
  }

  private setCookie(res: Response, token: string, expiresAt: Date): void {
    res.cookie(SESSION_COOKIE, token, { ...this.cookieOptions(), expires: expiresAt });
  }

  private cookieOptions() {
    return {
      httpOnly: true,
      secure: this.env.NODE_ENV === 'production',
      sameSite: 'lax' as const,
      path: '/',
      domain: this.env.COOKIE_DOMAIN,
    };
  }
}
