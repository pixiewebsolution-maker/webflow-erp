import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';

/** Cloudflare Turnstile bot check for public forms. Off when no secret key is configured. */
@Injectable()
export class TurnstileService {
  private readonly logger = new Logger(TurnstileService.name);

  constructor(@Inject(ENV) private readonly env: Env) {}

  get siteKey(): string | null {
    return this.env.TURNSTILE_SECRET_KEY ? (this.env.TURNSTILE_SITE_KEY ?? null) : null;
  }

  async verify(token: string | null | undefined, ip: string | null): Promise<void> {
    if (!this.env.TURNSTILE_SECRET_KEY) return;
    if (!token) throw new BadRequestException('Please complete the "I am human" check');
    try {
      const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ secret: this.env.TURNSTILE_SECRET_KEY, response: token, remoteip: ip ?? undefined }),
      });
      const body = (await res.json()) as { success?: boolean };
      if (!body.success) throw new BadRequestException('The "I am human" check failed. Please try again.');
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      // Cloudflare unreachable: don't block real customers from booking.
      this.logger.warn(`Turnstile verification unavailable: ${(err as Error).message}`);
    }
  }
}
