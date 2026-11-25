import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { dashboardQuerySchema, type DashboardQuery } from '@wtflo/shared';
import { CurrentMembership } from '../common/decorators.js';
import type { WorkspaceMembership } from '../common/request.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { DashboardService } from './dashboard.service.js';

@UseGuards(WorkspaceGuard)
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('summary')
  summary(@CurrentMembership() m: WorkspaceMembership, @Query({ schema: dashboardQuerySchema }) q: DashboardQuery) {
    return this.dashboard.summary(m, q.days);
  }
}
