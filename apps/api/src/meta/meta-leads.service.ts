import { InjectQueue } from '@nestjs/bullmq';
import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@wtflo/db';
import { JOBS, QUEUES, leadDisplayName, splitFullName, type MetaQuestion } from '@wtflo/shared';
import { Queue } from 'bullmq';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { sanitizeCustomFields } from '../crm/custom-field-values.js';
import { LeadIntakeService, type IntakeData } from '../crm/lead-intake.service.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { GraphClient, GraphError, type GraphLead } from './graph.client.js';
import { MetaService, type BackfillJob } from './meta.service.js';

export interface FetchLeadJob {
  workspaceId: string;
  pageRowId: string;
  leadgenId: string;
  formId: string;
}

interface WebhookPayload {
  object?: string;
  entry?: { id?: string; changes?: { field?: string; value?: { leadgen_id?: string; page_id?: string; form_id?: string } }[] }[];
}

/** Turns Meta lead form submissions into CRM leads (webhook, polling and backfill). Runs mostly in the worker. */
@Injectable()
export class MetaLeadsService {
  private readonly logger = new Logger(MetaLeadsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly graph: GraphClient,
    private readonly meta: MetaService,
    private readonly intake: LeadIntakeService,
    private readonly mail: MailService,
    @InjectQueue(QUEUES.meta) private readonly queue: Queue,
    @Inject(ENV) private readonly env: Env,
  ) {}

  // ------------------------------------------------------------- Webhook (API process)

  /**
   * Stores the delivery and queues one fetch per lead per workspace using that Page.
   * Must be fast: Meta expects a 200 within seconds. Uses the plain client on purpose,
   * since one Page can be connected in several workspaces.
   */
  async handleWebhook(payload: WebhookPayload): Promise<void> {
    const event = await this.prisma.metaWebhookEvent.create({ data: { payload: payload as Prisma.InputJsonValue } });
    let queued = 0;
    try {
      if (payload.object === 'page') {
        for (const entry of payload.entry ?? []) {
          for (const change of entry.changes ?? []) {
            const v = change.value;
            if (change.field !== 'leadgen' || !v?.leadgen_id) continue;
            const pageId = v.page_id ?? entry.id;
            if (!pageId) continue;
            const pages = await this.prisma.metaPage.findMany({ where: { pageId, subscribed: true } });
            for (const p of pages) {
              await this.enqueueFetch({ workspaceId: p.workspaceId, pageRowId: p.id, leadgenId: v.leadgen_id, formId: v.form_id ?? '' });
              queued++;
            }
          }
        }
      }
      await this.prisma.metaWebhookEvent.update({
        where: { id: event.id },
        data: { status: queued ? 'PROCESSED' : 'IGNORED', processedAt: new Date() },
      });
    } catch (err) {
      await this.prisma.metaWebhookEvent.update({ where: { id: event.id }, data: { status: 'FAILED', error: (err as Error).message } });
      throw err;
    }
  }

  private enqueueFetch(job: FetchLeadJob, again = false) {
    return this.queue.add(JOBS.metaFetchLead, job, {
      // Same id = queued once. A re-import gets a fresh id, or BullMQ would ignore it as already done.
      jobId: `meta-lead-${job.workspaceId}-${job.leadgenId}${again ? `-again-${Date.now()}` : ''}`,
      attempts: 6,
      backoff: { type: 'exponential', delay: 15_000 },
      removeOnComplete: 1000,
      removeOnFail: 2000,
    });
  }

  // ------------------------------------------------------------- Fetch one lead (worker)

  async fetchLead(job: FetchLeadJob): Promise<string> {
    const { workspaceId, leadgenId } = job;
    // Claim the lead first: the receipt's unique key stops webhook + poller importing it twice.
    try {
      await this.prisma.metaLeadReceipt.create({ data: { workspaceId, metaLeadId: leadgenId, outcome: 'processing' } });
    } catch {
      return 'already processed';
    }

    try {
      const outcome = await this.importLead(job);
      return outcome;
    } catch (err) {
      const retryable = !(err instanceof GraphError && err.isAuth) && !(err instanceof PermanentError);
      if (retryable) {
        // Let the next attempt claim it again.
        await this.prisma.metaLeadReceipt.deleteMany({ where: { workspaceId, metaLeadId: leadgenId } });
        throw err;
      }
      if (err instanceof GraphError) await this.meta.markConnectionError(workspaceId, err);
      await this.prisma.metaLeadReceipt.update({
        where: { workspaceId_metaLeadId: { workspaceId, metaLeadId: leadgenId } },
        data: { outcome: 'failed', error: (err as Error).message.slice(0, 500) },
      });
      this.logger.warn(`Meta lead ${leadgenId} not imported: ${(err as Error).message}`);
      return 'failed';
    }
  }

  private async importLead(job: FetchLeadJob): Promise<string> {
    const { workspaceId, leadgenId } = job;
    const page = await this.prisma.tenant.metaPage.findFirst({ where: { id: job.pageRowId, workspaceId } });
    if (!page || !page.subscribed) return this.receipt(workspaceId, leadgenId, 'skipped', null, 'Page no longer connected');

    const raw = await this.graph.lead(leadgenId, this.meta.decryptToken(page.pageTokenEnc));
    const formId = raw.form_id ?? job.formId;
    let form = await this.prisma.tenant.metaLeadForm.findFirst({ where: { workspaceId, formId } });
    if (!form) {
      // A form created after we last looked: load the Page's forms and try again.
      await this.meta.syncForms(workspaceId, page.id).catch(() => undefined);
      form = await this.prisma.tenant.metaLeadForm.findFirst({ where: { workspaceId, formId } });
    }
    if (!form) throw new PermanentError(`Form ${formId} not found on the Page`);
    if (!form.active) return this.receipt(workspaceId, leadgenId, 'skipped', null, 'Form is turned off');

    const workspace = await this.prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { country: true } });
    const fields = await this.prisma.tenant.customField.findMany({ where: { workspaceId } });
    const { data, answers } = mapLead(raw, form.questions as unknown as MetaQuestion[], form.fieldMapping as Record<string, string>);
    data.customFields = sanitizeCustomFields(fields, data.customFields as Record<string, unknown>, { lenient: true });
    data.activityExtra = { formName: form.name, pageName: page.name, answers, platform: raw.platform ?? null, isOrganic: raw.is_organic ?? null };

    let result;
    try {
      result = await this.intake.intake({ workspaceId, country: workspace.country, actorId: null }, data, {
        source: 'META',
        pipelineId: form.pipelineId ?? undefined,
        stageId: form.stageId ?? undefined,
      });
    } catch (err) {
      // e.g. a form without name, email or phone
      throw new PermanentError((err as Error).message);
    }
    const { lead, outcome } = result;
    if (outcome === 'merged') {
      // Keep the Meta attribution on the existing lead if it had none.
      if (!lead.metaLeadId) {
        await this.prisma.tenant.lead.update({
          where: { id: lead.id, workspaceId },
          data: {
            metaLeadId: leadgenId,
            metaFormId: formId,
            metaPageId: page.pageId,
            metaAdId: raw.ad_id ?? null,
            metaAdsetId: raw.adset_id ?? null,
            metaCampaignId: raw.campaign_id ?? null,
          },
        }).catch(() => undefined);
      }
    }
    await this.prisma.tenant.metaLeadForm.update({
      where: { id: form.id, workspaceId },
      data: { leadCount: { increment: 1 }, lastLeadAt: new Date(raw.created_time || Date.now()) },
    });
    await this.receipt(workspaceId, leadgenId, outcome, lead.id, null);
    await this.notify(workspaceId, lead.id, form.name, answers);
    return outcome;
  }

  private async receipt(workspaceId: string, metaLeadId: string, outcome: string, leadId: string | null, error: string | null) {
    await this.prisma.metaLeadReceipt.update({
      where: { workspaceId_metaLeadId: { workspaceId, metaLeadId } },
      data: { outcome, leadId, error },
    });
    return outcome;
  }

  /** Emails the lead's owner (or the admins, if nobody owns it yet). */
  private async notify(workspaceId: string, leadId: string, formName: string, answers: { label: string; value: string }[]) {
    const lead = await this.prisma.tenant.lead.findFirst({
      where: { id: leadId, workspaceId },
      include: { owner: { select: { name: true, email: true } } },
    });
    if (!lead) return;
    const workspace = await this.prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { name: true } });
    const recipients = lead.owner
      ? [lead.owner]
      : (
          await this.prisma.membership.findMany({
            where: { workspaceId, role: { in: ['OWNER', 'ADMIN'] } },
            include: { user: { select: { name: true, email: true } } },
          })
        ).map((m) => m.user);
    for (const r of recipients) {
      await this.mail.send({
        to: r.email,
        template: 'new-lead',
        workspaceId,
        data: {
          recipientName: r.name,
          leadName: leadDisplayName(lead),
          sourceLabel: 'Meta lead ad',
          formName,
          answers: answers.slice(0, 15),
          assigned: !!lead.owner,
          leadUrl: `${this.env.APP_URL}/app/leads/${lead.id}`,
          workspaceName: workspace.name,
        },
      });
    }
  }

  // ------------------------------------------------------------- Polling & backfill (worker)

  /** Safety net for missed webhooks: fetches new leads on every active form (every minute by default). */
  async pollAll(): Promise<number> {
    const forms = await this.prisma.metaLeadForm.findMany({
      where: { active: true, page: { subscribed: true } },
      include: { page: true },
    });
    let queued = 0;
    for (const form of forms) {
      const since = form.lastSyncedAt ?? form.createdAt;
      queued += await this.queueFormLeads(form, since).catch((err: unknown) => {
        this.logger.warn(`Polling form ${form.formId} failed: ${(err as Error).message}`);
        return 0;
      });
    }
    if (queued) this.logger.log(`Meta poll queued ${queued} missed lead(s)`);
    return queued;
  }

  /**
   * "Import past leads", run right away in the API so the admin sees how many were found.
   * Each lead is then fetched by the worker within seconds.
   */
  async importPast(workspaceId: string, formRowId: string, days: number): Promise<number> {
    const form = await this.findActiveForm(workspaceId, formRowId);
    if (!form.active) throw new BadRequestException('Turn the form on first');
    return this.queueFormLeads(form, new Date(Date.now() - days * 24 * 3600_000), false, true).catch((err: unknown) => {
      throw new BadRequestException(`Facebook said: ${(err as Error).message}`);
    });
  }

  /** Picks up anything missed while a form was paused, as soon as it's switched back on. */
  async catchUp(workspaceId: string, formRowId: string): Promise<number> {
    const form = await this.findActiveForm(workspaceId, formRowId);
    if (!form.active || !form.page.subscribed) return 0;
    return this.queueFormLeads(form, form.lastSyncedAt ?? form.createdAt);
  }

  private async findActiveForm(workspaceId: string, formRowId: string) {
    const form = await this.prisma.tenant.metaLeadForm.findFirst({ where: { id: formRowId, workspaceId }, include: { page: true } });
    if (!form) throw new NotFoundException('Form not found');
    return form;
  }

  async backfill(job: BackfillJob): Promise<number> {
    const form = await this.prisma.tenant.metaLeadForm.findFirst({ where: { id: job.formRowId, workspaceId: job.workspaceId }, include: { page: true } });
    if (!form || !form.active || !form.page.subscribed) return 0;
    const queued = await this.queueFormLeads(form, new Date(Date.now() - job.days * 24 * 3600_000), false);
    this.logger.log(`Meta backfill for form ${form.formId}: queued ${queued} lead(s)`);
    return queued;
  }

  private async queueFormLeads(
    form: { id: string; workspaceId: string; formId: string; page: { id: string; pageTokenEnc: string } },
    since: Date,
    moveCheckpoint = true,
    /** "Import past leads": also bring back leads deleted from the CRM, and ones that failed or were skipped before. */
    reimport = false,
  ): Promise<number> {
    const startedAt = new Date();
    // Small overlap so leads created right at the checkpoint aren't missed; receipts prevent duplicates.
    const sinceUnix = Math.floor(since.getTime() / 1000) - 300;
    const leads = await this.graph.formLeads(form.formId, this.meta.decryptToken(form.page.pageTokenEnc), sinceUnix);
    const receipts = await this.prisma.metaLeadReceipt.findMany({
      where: { workspaceId: form.workspaceId, metaLeadId: { in: leads.map((l) => l.id) } },
      select: { metaLeadId: true, leadId: true, outcome: true },
    });
    let stale = new Set<string>();
    if (reimport && receipts.length) {
      // Still in the CRM = skip. Deleted (or never saved) = import it again.
      const alive = new Set(
        (
          await this.prisma.lead.findMany({
            where: { workspaceId: form.workspaceId, deletedAt: null, id: { in: receipts.flatMap((r) => (r.leadId ? [r.leadId] : [])) } },
            select: { id: true },
          })
        ).map((l) => l.id),
      );
      stale = new Set(receipts.filter((r) => r.outcome !== 'processing' && !(r.leadId && alive.has(r.leadId))).map((r) => r.metaLeadId));
      if (stale.size) {
        await this.prisma.metaLeadReceipt.deleteMany({ where: { workspaceId: form.workspaceId, metaLeadId: { in: [...stale] } } });
      }
    }
    const seen = new Set(receipts.map((r) => r.metaLeadId).filter((id) => !stale.has(id)));
    let queued = 0;
    for (const l of leads) {
      if (seen.has(l.id)) continue;
      await this.enqueueFetch({ workspaceId: form.workspaceId, pageRowId: form.page.id, leadgenId: l.id, formId: form.formId }, stale.has(l.id));
      queued++;
    }
    if (moveCheckpoint) {
      await this.prisma.metaLeadForm.update({ where: { id: form.id }, data: { lastSyncedAt: startedAt } });
    }
    return queued;
  }
}

/** An error retrying won't fix (bad data, missing form). */
class PermanentError extends Error {}

/** Meta's field_data + the form's mapping -> lead fields, plus every answer for the timeline. */
export function mapLead(
  raw: GraphLead,
  questions: MetaQuestion[],
  mapping: Record<string, string>,
): { data: IntakeData; answers: { label: string; value: string }[] } {
  const labelOf = (key: string) => questions.find((q) => q.key === key)?.label ?? key.replace(/_/g, ' ');
  const data: IntakeData = {
    metaLeadId: raw.id,
    metaFormId: raw.form_id ?? null,
    metaAdId: raw.ad_id ?? null,
    metaAdsetId: raw.adset_id ?? null,
    metaCampaignId: raw.campaign_id ?? null,
    customFields: {},
  };
  const custom: Record<string, string> = {};
  const answers: { label: string; value: string }[] = [];
  let fullName: string | null = null;

  for (const f of raw.field_data ?? []) {
    const value = (f.values ?? []).join(', ').trim();
    if (!value) continue;
    answers.push({ label: labelOf(f.name), value: value.slice(0, 1000) });
    const target = mapping[f.name] ?? defaultFor(f.name);
    switch (target) {
      case 'firstName':
      case 'lastName':
      case 'email':
      case 'phone':
      case 'company':
        data[target] = value.slice(0, target === 'company' ? 120 : 254);
        break;
      case 'fullName':
        fullName = value;
        break;
      default:
        if (target.startsWith('custom:')) custom[target.slice(7)] = value;
    }
  }
  if (fullName && !data.firstName && !data.lastName) Object.assign(data, splitFullName(fullName));
  data.customFields = custom;
  return { data, answers };
}

/** Meta's standard field names, for forms synced before a mapping existed. */
function defaultFor(name: string): string {
  const n = name.toLowerCase();
  if (n === 'full_name' || n === 'name') return 'fullName';
  if (n === 'first_name') return 'firstName';
  if (n === 'last_name') return 'lastName';
  if (n === 'email' || n === 'work_email') return 'email';
  if (n === 'phone_number' || n === 'phone' || n === 'work_phone_number') return 'phone';
  if (n === 'company_name') return 'company';
  return 'ignore';
}
