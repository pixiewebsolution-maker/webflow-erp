import { Module } from '@nestjs/common';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';

/** Read-only numbers for the Home page. */
@Module({
  controllers: [DashboardController],
  providers: [DashboardService, WorkspaceGuard],
})
export class DashboardModule {}
