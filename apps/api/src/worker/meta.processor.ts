import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { JOBS, QUEUES } from '@wtflo/shared';
import { Queue, type Job } from 'bullmq';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { MetaLeadsService, type FetchLeadJob } from '../meta/meta-leads.service.js';
import type { BackfillJob } from '../meta/meta.service.js';

@Processor(QUEUES.meta, { concurrency: 5 })
export class MetaProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(MetaProcessor.name);

  constructor(
    private readonly leads: MetaLeadsService,
    @InjectQueue(QUEUES.meta) private readonly queue: Queue,
    @Inject(ENV) private readonly env: Env,
  ) {
    super();
  }

  /** Schedules the lead poller (every minute by default). Safe on every start: it replaces the old interval. */
  async onApplicationBootstrap() {
    await this.queue.upsertJobScheduler('meta-poll-forms', { every: this.env.META_POLL_EVERY_SECONDS * 1000 }, { name: JOBS.metaPollForms, data: {} });
  }

  async process(job: Job): Promise<unknown> {
    switch (job.name) {
      case JOBS.metaFetchLead:
        return this.leads.fetchLead(job.data as FetchLeadJob);
      case JOBS.metaPollForms:
        return this.leads.pollAll();
      case JOBS.metaBackfillForm:
        return this.leads.backfill(job.data as BackfillJob);
      default:
        this.logger.warn(`Unknown job "${job.name}" on ${QUEUES.meta}`);
        return undefined;
    }
  }
}
