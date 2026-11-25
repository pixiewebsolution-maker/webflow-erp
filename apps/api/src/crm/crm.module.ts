import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@wtflo/shared';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { ImportsService } from './imports.service.js';
import { LeadIntakeService } from './lead-intake.service.js';
import { LeadsController } from './leads.controller.js';
import { LeadsService } from './leads.service.js';
import { PipelinesController } from './pipelines.controller.js';
import { PipelinesService } from './pipelines.service.js';
import { ScoringService } from './scoring.service.js';
import { CustomFieldsController, ScoringRulesController, TagsController } from './settings.controller.js';
import { CrmSettingsService } from './settings.service.js';
import { TasksController } from './tasks.controller.js';
import { TasksService } from './tasks.service.js';
import { WebsiteLeadsController } from './website-leads.controller.js';

/** Services shared by the HTTP app and the worker (lead intake, scoring, imports). */
@Module({
  imports: [BullModule.registerQueue({ name: QUEUES.crm })],
  providers: [ScoringService, LeadIntakeService, ImportsService],
  exports: [ScoringService, LeadIntakeService, ImportsService, BullModule],
})
export class CrmCoreModule {}

/** Leads, pipelines, tasks, tags, custom fields and scoring rules API. */
@Module({
  imports: [CrmCoreModule],
  controllers: [
    PipelinesController,
    LeadsController,
    TasksController,
    TagsController,
    CustomFieldsController,
    ScoringRulesController,
    WebsiteLeadsController,
  ],
  providers: [PipelinesService, LeadsService, TasksService, CrmSettingsService, WorkspaceGuard],
})
export class CrmModule {}
