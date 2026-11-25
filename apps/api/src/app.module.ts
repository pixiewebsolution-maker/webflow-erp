import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthController } from './auth/auth.controller.js';
import { AuthGuard } from './auth/auth.guard.js';
import { AuthService } from './auth/auth.service.js';
import { GoogleSignInService } from './auth/google-sign-in.service.js';
import { SessionService } from './auth/session.service.js';
import { TokensService } from './auth/tokens.service.js';
import { CoreModule } from './core.module.js';
import { CrmModule } from './crm/crm.module.js';
import { SchedulingModule } from './scheduling/scheduling.module.js';
import { MetaModule } from './meta/meta.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { BillingModule } from './billing/billing.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { HealthController } from './health/health.controller.js';
import { InvitationsController } from './invitations/invitations.controller.js';
import { InvitationsService } from './invitations/invitations.service.js';
import { MembersController } from './members/members.controller.js';
import { MembersService } from './members/members.service.js';
import { UsersController } from './users/users.controller.js';
import { UsersService } from './users/users.service.js';
import { WorkspaceGuard } from './workspaces/workspace.guard.js';
import { WorkspacesController } from './workspaces/workspaces.controller.js';
import { WorkspacesService } from './workspaces/workspaces.service.js';

@Module({
  imports: [
    CoreModule,
    CrmModule,
    SchedulingModule,
    MetaModule,
    DashboardModule,
    BillingModule,
    NotificationsModule,
    // Default: 300 requests per minute per IP. Sensitive routes set stricter limits with @Throttle.
    ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 300 }] }),
  ],
  controllers: [
    HealthController,
    AuthController,
    UsersController,
    WorkspacesController,
    MembersController,
    InvitationsController,
  ],
  providers: [
    // Guards run in this order: rate limit first, then session check.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    SessionService,
    TokensService,
    AuthService,
    GoogleSignInService,
    UsersService,
    WorkspacesService,
    WorkspaceGuard,
    MembersService,
    InvitationsService,
  ],
})
export class AppModule {}
