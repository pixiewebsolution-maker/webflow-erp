import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { JOBS, QUEUES } from '@wtflo/shared';
import type { Job } from 'bullmq';
import type { SendEmailJob } from '../mail/mail.service.js';
import { renderEmail, type TemplateData } from '../mail/templates.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MailerService } from './mailer.service.js';

@Processor(QUEUES.notify, { concurrency: 5 })
export class NotifyProcessor extends WorkerHost {
  private readonly logger = new Logger(NotifyProcessor.name);

  constructor(
    private readonly mailer: MailerService,
    private readonly prisma: PrismaService,
  ) {
    super();
  }

  async process(job: Job): Promise<unknown> {
    switch (job.name) {
      case JOBS.sendEmail:
        return this.sendEmail(job as Job<SendEmailJob>);
      default:
        this.logger.warn(`Unknown job "${job.name}" on ${QUEUES.notify}`);
        return undefined;
    }
  }

  private async sendEmail(job: Job<SendEmailJob>) {
    const { emailLogId, to, template, data, ics } = job.data;
    try {
      const rendered = renderEmail(template, data as TemplateData[typeof template]);
      const messageId = await this.mailer.send(to, rendered, ics);
      await this.prisma.emailLog.update({
        where: { id: emailLogId },
        data: { status: 'SENT', messageId: messageId ?? null, error: null },
      });
      return { messageId };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const finalAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      await this.prisma.emailLog
        .update({
          where: { id: emailLogId },
          data: { status: finalAttempt ? 'FAILED' : 'QUEUED', error: message.slice(0, 1000) },
        })
        .catch(() => undefined);
      this.logger.error(`Email ${emailLogId} failed (attempt ${job.attemptsMade + 1}): ${message}`);
      throw err;
    }
  }
}
