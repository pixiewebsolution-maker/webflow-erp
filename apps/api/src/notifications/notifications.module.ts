import { Controller, Get, HttpCode, Module, Post, UseGuards } from '@nestjs/common';
import { AllowWhenLimited, CurrentMembership, CurrentUser } from '../common/decorators.js';
import type { AuthUser, WorkspaceMembership } from '../common/request.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { NotificationsService } from './notifications.service.js';

/** The bell in the top bar: what's new, and "mark all as read". */
@UseGuards(WorkspaceGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentMembership() m: WorkspaceMembership, @CurrentUser() user: AuthUser) {
    return this.notifications.list(m, user.timezone);
  }

  @AllowWhenLimited()
  @HttpCode(204)
  @Post('read')
  markSeen(@CurrentMembership() m: WorkspaceMembership) {
    return this.notifications.markSeen(m);
  }
}

@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, WorkspaceGuard],
})
export class NotificationsModule {}
