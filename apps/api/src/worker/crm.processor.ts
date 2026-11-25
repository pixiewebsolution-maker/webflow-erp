import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { JOBS, QUEUES } from '@wtflo/shared';
import type { Job } from 'bullmq';
import { ImportsService, type ImportJob } from '../crm/imports.service.js';
import { ScoringService, type RescoreJob } from '../crm/scoring.service.js';

@Processor(QUEUES.crm, { concurrency: 2 })
export class CrmProcessor extends WorkerHost {
  private readonly logger = new Logger(CrmProcessor.name);

  constructor(
    private readonly imports: ImportsService,
    private readonly scoring: ScoringService,
  ) {
    super();
  }

  async process(job: Job): Promise<unknown> {
    switch (job.name) {
      case JOBS.importLeads:
        return this.imports.process(job.data as ImportJob);
      case JOBS.rescoreLeads:
        return this.scoring.rescoreWorkspace((job.data as RescoreJob).workspaceId);
      default:
        this.logger.warn(`Unknown job "${job.name}" on ${QUEUES.crm}`);
        return undefined;
    }
  }
}
