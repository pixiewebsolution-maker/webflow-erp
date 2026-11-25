import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { QUEUES } from '@wtflo/shared';
import { MailService } from './mail.service.js';

@Global()
@Module({
  imports: [BullModule.registerQueue({ name: QUEUES.notify })],
  providers: [MailService],
  exports: [MailService, BullModule],
})
export class MailModule {}
