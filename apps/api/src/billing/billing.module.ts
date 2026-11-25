import { Module } from '@nestjs/common';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { AdminController } from './admin.controller.js';
import { AdminGuard } from './admin.guard.js';
import { AdminService } from './admin.service.js';
import { BillingController, RazorpayWebhookController } from './billing.controller.js';
import { BillingService } from './billing.service.js';
import { RazorpayClient } from './razorpay.client.js';

/** Free trial, Razorpay subscriptions and the platform admin dashboard. */
@Module({
  controllers: [BillingController, RazorpayWebhookController, AdminController],
  providers: [RazorpayClient, BillingService, AdminService, AdminGuard, WorkspaceGuard],
  exports: [BillingService],
})
export class BillingModule {}
