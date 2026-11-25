import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  acceptInvitationSchema,
  createInvitationSchema,
  type AcceptInvitationInput,
  type CreateInvitationInput,
} from '@wtflo/shared';
import type { Response } from 'express';
import { CurrentMembership, Public, Roles } from '../common/decorators.js';
import { clientMeta, type AppRequest, type WorkspaceMembership } from '../common/request.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { InvitationsService } from './invitations.service.js';

@Controller('invitations')
export class InvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @UseGuards(WorkspaceGuard)
  @Roles('OWNER', 'ADMIN')
  @Get()
  list(@CurrentMembership() m: WorkspaceMembership) {
    return this.invitations.listPending(m.workspaceId);
  }

  @UseGuards(WorkspaceGuard)
  @Roles('OWNER', 'ADMIN')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post()
  create(
    @CurrentMembership() m: WorkspaceMembership,
    @Body({ schema: createInvitationSchema }) body: CreateInvitationInput,
  ) {
    return this.invitations.create(m, body);
  }

  @UseGuards(WorkspaceGuard)
  @Roles('OWNER', 'ADMIN')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(':id/resend')
  resend(@CurrentMembership() m: WorkspaceMembership, @Param('id') id: string) {
    return this.invitations.resend(m, id);
  }

  @UseGuards(WorkspaceGuard)
  @Roles('OWNER', 'ADMIN')
  @HttpCode(204)
  @Delete(':id')
  async revoke(@CurrentMembership() m: WorkspaceMembership, @Param('id') id: string) {
    await this.invitations.revoke(m, id);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('lookup/:token')
  lookup(@Param('token') token: string) {
    return this.invitations.lookup(token);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('accept')
  accept(
    @Body({ schema: acceptInvitationSchema }) body: AcceptInvitationInput,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.invitations.accept(body, req.user, res, clientMeta(req));
  }
}
