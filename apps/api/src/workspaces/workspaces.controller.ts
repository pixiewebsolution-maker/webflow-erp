import { Body, Controller, Get, Patch, Post, UseGuards } from '@nestjs/common';
import {
  createWorkspaceSchema,
  updateWorkspaceSchema,
  type CreateWorkspaceInput,
  type UpdateWorkspaceInput,
} from '@wtflo/shared';
import { AuditService } from '../audit/audit.service.js';
import { CurrentMembership, CurrentUser, Roles } from '../common/decorators.js';
import type { AuthUser, WorkspaceMembership } from '../common/request.js';
import { WorkspaceGuard } from './workspace.guard.js';
import { toWorkspaceResponse, WorkspacesService } from './workspaces.service.js';

@Controller()
export class WorkspacesController {
  constructor(
    private readonly workspaces: WorkspacesService,
    private readonly audit: AuditService,
  ) {}

  /** Create an additional workspace; the caller becomes its owner. */
  @Post('workspaces')
  async create(
    @CurrentUser() user: AuthUser,
    @Body({ schema: createWorkspaceSchema }) body: CreateWorkspaceInput,
  ) {
    const w = await this.workspaces.create(user.id, { name: body.name, timezone: user.timezone });
    return toWorkspaceResponse(w);
  }

  /** The active workspace (from X-Workspace-Id). */
  @UseGuards(WorkspaceGuard)
  @Get('workspace')
  get(@CurrentMembership() m: WorkspaceMembership) {
    return this.workspaces.get(m.workspaceId);
  }

  @UseGuards(WorkspaceGuard)
  @Roles('OWNER', 'ADMIN')
  @Patch('workspace')
  async update(
    @CurrentMembership() m: WorkspaceMembership,
    @Body({ schema: updateWorkspaceSchema }) body: UpdateWorkspaceInput,
  ) {
    const result = await this.workspaces.update(m.workspaceId, body);
    await this.audit.log({
      workspaceId: m.workspaceId,
      actorId: m.userId,
      action: 'workspace.updated',
      meta: body,
    });
    return result;
  }
}
