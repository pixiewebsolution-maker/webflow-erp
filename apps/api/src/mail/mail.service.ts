import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { JOBS, QUEUES, type EmailTemplate } from '@wtflo/shared';
import { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service.js';
import { renderEmail, type TemplateData } from './templates.js';

export interface SendEmailJob {
  emailLogId: string;
  to: string;
  template: EmailTemplate;
  data: unknown;
  /** Calendar invite sent as a proper invitation (text/calendar), not just an attachment. */
  ics?: { method: 'REQUEST' | 'CANCEL'; content: string };
}

/** Queues emails. The worker process renders and sends them (see worker/notify.processor.ts). */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(
    @InjectQueue(QUEUES.notify) private readonly queue: Queue,
    private readonly prisma: PrismaService,
  ) {}

  async send<T extends EmailTemplate>(opts: {
    to: string;
    template: T;
    data: TemplateData[T];
    workspaceId?: string;
    ics?: SendEmailJob['ics'];
  }): Promise<void> {
    const { subject } = renderEmail(opts.template, opts.data);
    const log = await this.prisma.emailLog.create({
      data: { to: opts.to, subject, template: opts.template, workspaceId: opts.workspaceId ?? null },
    });
    const job: SendEmailJob = { emailLogId: log.id, to: opts.to, template: opts.template, data: opts.data, ics: opts.ics };
    await this.queue.add(JOBS.sendEmail, job, {
      attempts: 5,
      backoff: { type: 'exponential', delay: 10_000 },
      removeOnComplete: 1000,
      removeOnFail: 5000,
    });
    this.logger.log(`Queued "${opts.template}" email (${log.id})`);
  }
}
