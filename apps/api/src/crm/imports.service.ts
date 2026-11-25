import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@wtflo/db';
import { JOBS, QUEUES, splitFullName, STAGE_COLORS, type ImportLeadsInput, type LeadImportResponse } from '@wtflo/shared';
import { Queue } from 'bullmq';
import type { WorkspaceMembership } from '../common/request.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { sanitizeCustomFields, type FieldDef } from './custom-field-values.js';
import { LeadIntakeService, type IntakeData } from './lead-intake.service.js';
import { toLeadImport } from './serializers.js';

export interface ImportJob {
  importId: string;
  workspaceId: string;
  country: string | null;
  actorId: string;
  pipelineId: string;
  stageId: string;
  rows: Record<string, string>[];
}

const MAX_STORED_ERRORS = 50;

@Injectable()
export class ImportsService {
  private readonly logger = new Logger(ImportsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly intake: LeadIntakeService,
    @InjectQueue(QUEUES.crm) private readonly queue: Queue,
  ) {}

  async start(m: WorkspaceMembership, input: ImportLeadsInput): Promise<LeadImportResponse> {
    const { workspaceId } = m;
    const { pipeline, stageId } = await this.intake.resolveTarget(workspaceId, input.pipelineId, input.stageId);
    const record = await this.prisma.tenant.leadImport.create({
      data: {
        workspaceId,
        createdById: m.userId,
        fileName: input.fileName,
        pipelineId: pipeline.id,
        stageId,
        total: input.rows.length,
      },
    });
    const job: ImportJob = {
      importId: record.id,
      workspaceId,
      country: m.workspace.country,
      actorId: m.userId,
      pipelineId: pipeline.id,
      stageId,
      rows: input.rows,
    };
    // One attempt: a retry would re-run rows already imported (they'd merge, but counts would be off).
    await this.queue.add(JOBS.importLeads, job, { attempts: 1, removeOnComplete: 50, removeOnFail: 200 });
    return toLeadImport(record);
  }

  async get(m: WorkspaceMembership, importId: string): Promise<LeadImportResponse> {
    const record = await this.prisma.tenant.leadImport.findFirst({ where: { id: importId, workspaceId: m.workspaceId } });
    if (!record) throw new NotFoundException('Import not found');
    return toLeadImport(record);
  }

  /** Runs in the worker. */
  async process(job: ImportJob): Promise<void> {
    const { workspaceId, importId } = job;
    const where = { id: importId, workspaceId };
    await this.prisma.tenant.leadImport.update({ where, data: { status: 'PROCESSING' } });

    try {
      const defs: FieldDef[] = await this.prisma.tenant.customField.findMany({ where: { workspaceId } });
      const tagIdByName = new Map(
        (await this.prisma.tenant.tag.findMany({ where: { workspaceId } })).map((t) => [t.name.toLowerCase(), t.id]),
      );
      const ctx = { workspaceId, country: job.country, actorId: job.actorId };
      let created = 0;
      let merged = 0;
      let failed = 0;
      const errors: { row: number; message: string }[] = [];

      for (const [i, row] of job.rows.entries()) {
        try {
          const data = rowToIntake(row, defs);
          data.tagIds = await this.tagIdsFor(workspaceId, row.tags, tagIdByName);
          const { outcome } = await this.intake.intake(ctx, data, {
            source: 'IMPORT',
            pipelineId: job.pipelineId,
            stageId: job.stageId,
          });
          if (outcome === 'created') created++;
          else merged++;
        } catch (err) {
          failed++;
          if (errors.length < MAX_STORED_ERRORS) {
            // +2: row 1 of the file is the header.
            errors.push({ row: i + 2, message: err instanceof Error ? err.message : 'Could not import this row' });
          }
        }
        if ((i + 1) % 25 === 0) {
          await this.prisma.tenant.leadImport.update({
            where,
            data: { processed: i + 1, created, merged, failed, errors: errors as Prisma.InputJsonValue },
          });
        }
      }

      await this.prisma.tenant.leadImport.update({
        where,
        data: {
          status: 'DONE',
          processed: job.rows.length,
          created,
          merged,
          failed,
          errors: errors as Prisma.InputJsonValue,
          finishedAt: new Date(),
        },
      });
      this.logger.log(`Import ${importId}: ${created} created, ${merged} merged, ${failed} failed`);
    } catch (err) {
      await this.prisma.tenant.leadImport.update({
        where,
        data: {
          status: 'FAILED',
          finishedAt: new Date(),
          errors: [{ row: 0, message: err instanceof Error ? err.message : 'Import failed' }],
        },
      });
      throw err;
    }
  }

  /** "Hot, Retail" -> tag ids, creating tags that don't exist yet. */
  private async tagIdsFor(workspaceId: string, raw: string | undefined, cache: Map<string, string>): Promise<string[]> {
    const names = [...new Set((raw ?? '').split(',').map((t) => t.trim()).filter(Boolean))].slice(0, 20);
    const ids: string[] = [];
    for (const name of names) {
      const key = name.toLowerCase();
      let id = cache.get(key);
      if (!id) {
        const tag = await this.prisma.tenant.tag.upsert({
          where: { workspaceId_name: { workspaceId, name: name.slice(0, 40) }, workspaceId },
          create: { workspaceId, name: name.slice(0, 40), color: STAGE_COLORS[cache.size % STAGE_COLORS.length]! },
          update: {},
        });
        id = tag.id;
        cache.set(key, id);
      }
      ids.push(id);
    }
    return ids;
  }
}

/** One mapped CSV row -> lead fields. */
export function rowToIntake(row: Record<string, string>, defs: FieldDef[]): IntakeData {
  const get = (k: string) => row[k]?.trim() || null;
  let firstName = get('firstName');
  let lastName = get('lastName');
  if (!firstName && !lastName && get('fullName')) ({ firstName, lastName } = splitFullName(get('fullName')));

  const rawValue = get('value');
  const parsed = rawValue ? Number(rawValue.replace(/[^\d.-]/g, '')) : NaN;

  const custom: Record<string, string> = {};
  for (const [k, v] of Object.entries(row)) {
    if (k.startsWith('custom:') && v?.trim()) custom[k.slice('custom:'.length)] = v;
  }

  return {
    firstName: firstName?.slice(0, 80) ?? null,
    lastName: lastName?.slice(0, 80) ?? null,
    email: get('email'),
    phone: get('phone'),
    company: get('company')?.slice(0, 120) ?? null,
    value: Number.isFinite(parsed) && parsed >= 0 ? parsed : null,
    customFields: sanitizeCustomFields(defs, custom, { lenient: true }),
  };
}
