import { Module } from '@nestjs/common';
import { CoreModule } from '../core.module.js';
import { CrmCoreModule } from '../crm/crm.module.js';
import { CrmProcessor } from './crm.processor.js';
import { SchedulingCoreModule } from '../scheduling/scheduling.module.js';
import { CalendarProcessor } from './calendar.processor.js';
import { MetaCoreModule } from '../meta/meta.module.js';
import { MetaProcessor } from './meta.processor.js';
import { MailerService } from './mailer.service.js';
import { NotifyProcessor } from './notify.processor.js';

/** Background job processors. Runs in its own process (src/worker.ts), never inside the HTTP app. */
@Module({
  imports: [CoreModule, CrmCoreModule, SchedulingCoreModule, MetaCoreModule],
  providers: [MailerService, NotifyProcessor, CrmProcessor, CalendarProcessor, MetaProcessor],
})
export class WorkerModule {}
