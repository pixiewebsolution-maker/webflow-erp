import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Logger,
  Param,
  Patch,
  Post,
  Query,
  Res,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import {
  metaBackfillSchema,
  metaPageSubscriptionSchema,
  updateMetaFormSchema,
  type MetaBackfillInput,
  type MetaPageSubscriptionInput,
  type UpdateMetaFormInput,
} from '@wtflo/shared';
import type { Response } from 'express';
import { CurrentMembership, CurrentUser, Roles } from '../common/decorators.js';
import { isAdminRole, type AuthUser, type WorkspaceMembership } from '../common/request.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { MetaLeadsService } from './meta-leads.service.js';
import { MetaService } from './meta.service.js';

@Controller('integrations/meta')
export class MetaController {
  private readonly logger = new Logger(MetaController.name);

  constructor(
    private readonly meta: MetaService,
    private readonly leads: MetaLeadsService,
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @UseGuards(WorkspaceGuard)
  @Get()
  status(@CurrentMembership() m: WorkspaceMembership) {
    return this.meta.status(m.workspaceId);
  }

  /** Facebook Login URL for this workspace; the browser navigates there. */
  @UseGuards(WorkspaceGuard)
  @Roles('OWNER', 'ADMIN')
  @Get('connect')
  connect(@CurrentMembership() m: WorkspaceMembership) {
    if (!this.meta.configured) throw new ServiceUnavailableException('Meta lead ads are not set up on this server yet');
    return { url: this.meta.authUrl(this.meta.makeState(m.userId, m.workspaceId)) };
  }

  /**
   * Facebook redirects the browser here (through the app domain, so the session cookie is sent).
   * There's no workspace header on a redirect, so the workspace comes from the signed state.
   */
  @SkipThrottle()
  @Get('callback')
  async callback(
    @CurrentUser() user: AuthUser,
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error_reason') errorReason: string | undefined,
    @Query('error_description') errorDescription: string | undefined,
    @Res() res: Response,
  ) {
    const back = (params: string) => res.redirect(`${this.env.APP_URL}/app/settings/integrations?${params}`);
    const fail = (reason: string) => back(`meta=error&reason=${encodeURIComponent(reason)}`);
    if (errorReason || errorDescription) {
      return fail(errorReason === 'user_denied' ? 'You cancelled the Facebook login.' : (errorDescription ?? 'Facebook login failed'));
    }
    const parsed = state ? this.meta.readState(state) : null;
    if (!code || !parsed || parsed.userId !== user.id) return fail('The login link expired. Please try again.');
    const membership = await this.prisma.membership.findUnique({
      where: { workspaceId_userId: { workspaceId: parsed.workspaceId, userId: user.id } },
    });
    if (!membership || !isAdminRole(membership.role)) return fail('Only owners and admins can connect Facebook.');
    try {
      await this.meta.connect(parsed.workspaceId, user.id, code);
      return back('meta=connected');
    } catch (err) {
      this.logger.warn(`Meta connect failed: ${(err as Error).message}`);
      return fail((err as Error).message);
    }
  }

  @UseGuards(WorkspaceGuard)
  @Roles('OWNER', 'ADMIN')
  @HttpCode(200)
  @Post('sync')
  async sync(@CurrentMembership() m: WorkspaceMembership) {
    await this.meta.syncPages(m.workspaceId);
    return this.meta.status(m.workspaceId);
  }

  @UseGuards(WorkspaceGuard)
  @Roles('OWNER', 'ADMIN')
  @Patch('pages/:id')
  async page(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Body({ schema: metaPageSubscriptionSchema }) body: MetaPageSubscriptionInput,
  ) {
    await this.meta.setSubscribed(m, id, body.subscribed);
    return this.meta.status(m.workspaceId);
  }

  @UseGuards(WorkspaceGuard)
  @Roles('OWNER', 'ADMIN')
  @HttpCode(200)
  @Post('pages/:id/sync-forms')
  async syncForms(@CurrentMembership() m: WorkspaceMembership, @Param('id') id: string) {
    await this.meta.syncForms(m.workspaceId, id);
    return this.meta.status(m.workspaceId);
  }

  @UseGuards(WorkspaceGuard)
  @Roles('OWNER', 'ADMIN')
  @Patch('forms/:id')
  async updateForm(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Body({ schema: updateMetaFormSchema }) body: UpdateMetaFormInput,
  ) {
    const form = await this.meta.updateForm(m, id, body);
    // Switched on: fetch anything that came in while it was paused, now rather than at the next check.
    if (body.active) {
      await this.leads.catchUp(m.workspaceId, id).catch((err: unknown) => this.logger.warn(`Catch-up for form ${id} failed: ${(err as Error).message}`));
    }
    return form;
  }

  @UseGuards(WorkspaceGuard)
  @Roles('OWNER', 'ADMIN')
  @HttpCode(200)
  @Post('forms/:id/backfill')
  async backfill(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Body({ schema: metaBackfillSchema }) body: MetaBackfillInput,
  ) {
    // Runs now (not in a queue), so the admin is told straight away how many leads were found.
    const queued = await this.leads.importPast(m.workspaceId, id, body?.days ?? 90);
    return { queued };
  }

  @UseGuards(WorkspaceGuard)
  @Roles('OWNER', 'ADMIN')
  @HttpCode(204)
  @Delete()
  async disconnect(@CurrentMembership() m: WorkspaceMembership) {
    await this.meta.disconnect(m);
  }
}
