import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@wtflo/shared';
import { CrmCoreModule } from '../crm/crm.module.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { GraphClient } from './graph.client.js';
import { MetaLeadsService } from './meta-leads.service.js';
import { MetaWebhookController } from './meta-webhook.controller.js';
import { MetaController } from './meta.controller.js';
import { MetaService } from './meta.service.js';

/** Meta services shared by the HTTP app and the worker. */
@Module({
  imports: [CrmCoreModule, BullModule.registerQueue({ name: QUEUES.meta })],
  providers: [GraphClient, MetaService, MetaLeadsService],
  exports: [MetaService, MetaLeadsService, BullModule],
})
export class MetaCoreModule {}

/** Facebook connection settings, webhooks and compliance callbacks. */
@Module({
  imports: [MetaCoreModule],
  controllers: [MetaController, MetaWebhookController],
  providers: [WorkspaceGuard],
})
export class MetaModule {}
