import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  Inject,
  Logger,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Public } from '../common/decorators.js';
import { randomToken } from '../common/crypto.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { MetaLeadsService } from './meta-leads.service.js';
import { MetaService } from './meta.service.js';

/** Endpoints Meta calls. Public, signature-verified, never rate limited (Meta sends bursts). */
@Public()
@SkipThrottle()
@Controller('webhooks/meta')
export class MetaWebhookController {
  private readonly logger = new Logger(MetaWebhookController.name);

  constructor(
    private readonly leads: MetaLeadsService,
    private readonly meta: MetaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Meta's one-time check when you save the webhook URL in the app dashboard. */
  @Get()
  verify(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
    @Res() res: Response,
  ) {
    const expected = this.env.META_WEBHOOK_VERIFY_TOKEN;
    if (mode !== 'subscribe' || !expected || token !== expected) throw new ForbiddenException('Verification failed');
    res.type('text/plain').send(challenge);
  }

  /** Lead form submissions. Answered quickly; the lead itself is fetched in the background. */
  @HttpCode(200)
  @Post()
  async receive(@Req() req: RawBodyRequest<Request>, @Headers('x-hub-signature-256') signature: string | undefined) {
    if (!this.validSignature(req.rawBody, signature)) {
      this.logger.warn('Rejected Meta webhook with a bad signature');
      throw new UnauthorizedException('Invalid signature');
    }
    await this.leads.handleWebhook(req.body as Parameters<MetaLeadsService['handleWebhook']>[0]);
    return { received: true };
  }

  /** Required by Meta: a user asks to delete the data our app holds about them. */
  @HttpCode(200)
  @Post('data-deletion')
  async dataDeletion(@Body('signed_request') signed: string | undefined) {
    const data = signed ? this.meta.parseSignedRequest(signed) : null;
    if (!data?.user_id) throw new UnauthorizedException('Invalid signed request');
    await this.meta.deleteFacebookUserData(data.user_id);
    const code = randomToken(9);
    return { url: `${this.env.APP_URL}/data-deletion?code=${code}`, confirmation_code: code };
  }

  /** Called when someone removes our app from their Facebook account. */
  @HttpCode(200)
  @Post('deauthorize')
  async deauthorize(@Body('signed_request') signed: string | undefined) {
    const data = signed ? this.meta.parseSignedRequest(signed) : null;
    if (!data?.user_id) throw new UnauthorizedException('Invalid signed request');
    await this.meta.markDeauthorized(data.user_id);
    return { ok: true };
  }

  private validSignature(raw: Buffer | undefined, header: string | undefined): boolean {
    const secret = this.env.META_APP_SECRET;
    if (!secret || !raw || !header?.startsWith('sha256=')) return false;
    const expected = Buffer.from(createHmac('sha256', secret).update(raw).digest('hex'));
    const given = Buffer.from(header.slice('sha256='.length));
    return expected.length === given.length && timingSafeEqual(expected, given);
  }
}
