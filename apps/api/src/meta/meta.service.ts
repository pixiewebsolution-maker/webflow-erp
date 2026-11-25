import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { MetaLeadForm, Prisma } from '@wtflo/db';
import {
  META_QUESTION_DEFAULTS,
  type MetaConnectionResponse,
  type MetaFormResponse,
  type MetaQuestion,
  type UpdateMetaFormInput,
} from '@wtflo/shared';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { AuditService } from '../audit/audit.service.js';
import { decrypt, encrypt, randomToken } from '../common/crypto.js';
import type { WorkspaceMembership } from '../common/request.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { GraphClient, GraphError } from './graph.client.js';

const SCOPES = ['pages_show_list', 'pages_read_engagement', 'pages_manage_metadata', 'pages_manage_ads', 'leads_retrieval', 'business_management'];

export interface BackfillJob {
  workspaceId: string;
  formRowId: string;
  days: number;
}

/** Facebook connection, Pages, lead forms and their mapping (per workspace, admin-managed). */
@Injectable()
export class MetaService {
  private readonly logger = new Logger(MetaService.name);
  private readonly key: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    private readonly graph: GraphClient,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {
    this.key = Buffer.from(env.ENCRYPTION_KEY, 'base64');
  }

  get configured(): boolean {
    return !!this.env.META_APP_ID && !!this.env.META_APP_SECRET;
  }

  get redirectUri(): string {
    return `${this.env.APP_URL}/api/v1/integrations/meta/callback`;
  }

  decryptToken(enc: string): string {
    return decrypt(enc, this.key);
  }

  // ------------------------------------------------------------- OAuth

  makeState(userId: string, workspaceId: string): string {
    const payload = `${userId}.${workspaceId}.${Date.now() + 10 * 60_000}.${randomToken(8)}`;
    return `${Buffer.from(payload).toString('base64url')}.${this.sign(payload)}`;
  }

  readState(state: string): { userId: string; workspaceId: string } | null {
    const [encoded, sig] = state.split('.');
    if (!encoded || !sig) return null;
    const payload = Buffer.from(encoded, 'base64url').toString();
    const expected = Buffer.from(this.sign(payload));
    const given = Buffer.from(sig);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    const [userId, workspaceId, expires] = payload.split('.');
    if (!userId || !workspaceId || Number(expires) < Date.now()) return null;
    return { userId, workspaceId };
  }

  private sign(payload: string): string {
    return createHmac('sha256', this.key).update(`meta-oauth:${payload}`).digest('base64url');
  }

  authUrl(state: string): string {
    const params = new URLSearchParams({
      client_id: this.env.META_APP_ID ?? '',
      redirect_uri: this.redirectUri,
      state,
      response_type: 'code',
    });
    if (this.env.META_LOGIN_CONFIG_ID) params.set('config_id', this.env.META_LOGIN_CONFIG_ID);
    else params.set('scope', SCOPES.join(','));
    return `https://www.facebook.com/${this.env.META_GRAPH_VERSION}/dialog/oauth?${params}`;
  }

  /** Finishes Facebook Login: stores a long-lived token and loads the admin's Pages. */
  async connect(workspaceId: string, userId: string, code: string): Promise<void> {
    const short = await this.graph.exchangeCode(code, this.redirectUri);
    const long = await this.graph.longLivedToken(short.access_token);
    const me = await this.graph.me(long.access_token);
    const data = {
      fbUserId: me.id,
      fbUserName: me.name ?? null,
      userTokenEnc: encrypt(long.access_token, this.key),
      tokenExpiresAt: long.expires_in ? new Date(Date.now() + long.expires_in * 1000) : null,
      connectedById: userId,
      status: 'OK',
      lastError: null,
    };
    await this.prisma.tenant.metaConnection.upsert({
      where: { workspaceId },
      create: { workspaceId, ...data },
      update: data,
    });
    await this.syncPages(workspaceId);
    await this.audit.log({ workspaceId, actorId: userId, action: 'meta.connected', meta: { fbUser: me.name ?? me.id } });

    // One click: every Page picked on Facebook's screen starts sending leads right away (its forms
    // are switched on with standard fields mapped). A Page that fails keeps its error for the card
    // and the rest still connect. Pages can be turned off one by one afterwards.
    const off = await this.prisma.tenant.metaPage.findMany({ where: { workspaceId, subscribed: false } });
    for (const page of off) {
      await this.setSubscribed({ workspaceId, userId }, page.id, true).catch((err: unknown) => {
        this.logger.warn(`Auto-subscribing page ${page.pageId} failed: ${(err as Error).message}`);
      });
    }
  }

  async disconnect(m: WorkspaceMembership): Promise<void> {
    const pages = await this.prisma.tenant.metaPage.findMany({ where: { workspaceId: m.workspaceId, subscribed: true } });
    for (const p of pages) {
      // Only stop Meta sending webhooks if no other workspace still uses this Page.
      const others = await this.prisma.metaPage.count({ where: { pageId: p.pageId, subscribed: true, workspaceId: { not: m.workspaceId } } });
      if (others === 0) {
        await this.graph.unsubscribe(p.pageId, this.decryptToken(p.pageTokenEnc)).catch((err: unknown) => {
          this.logger.warn(`Unsubscribing page ${p.pageId} failed: ${(err as Error).message}`);
        });
      }
    }
    await this.prisma.tenant.metaConnection.deleteMany({ where: { workspaceId: m.workspaceId } });
    await this.audit.log({ workspaceId: m.workspaceId, actorId: m.userId, action: 'meta.disconnected' });
  }

  // ------------------------------------------------------------- Status

  async status(workspaceId: string): Promise<MetaConnectionResponse> {
    const conn = await this.prisma.tenant.metaConnection.findFirst({
      where: { workspaceId },
      include: { pages: { include: { forms: { orderBy: { name: 'asc' } } }, orderBy: { name: 'asc' } } },
    });
    return {
      available: this.configured,
      connected: !!conn,
      fbUserName: conn?.fbUserName ?? null,
      status: (conn?.status as 'OK' | 'ERROR' | undefined) ?? null,
      lastError: conn?.lastError ?? null,
      tokenExpiresAt: conn?.tokenExpiresAt?.toISOString() ?? null,
      pages: (conn?.pages ?? []).map((p) => ({
        id: p.id,
        pageId: p.pageId,
        name: p.name,
        subscribed: p.subscribed,
        lastError: p.lastError,
        forms: p.forms.map(toForm),
      })),
    };
  }

  // ------------------------------------------------------------- Pages & forms

  /** Refreshes the list of Pages (and their tokens) the connected admin can manage. */
  async syncPages(workspaceId: string): Promise<void> {
    const conn = await this.prisma.tenant.metaConnection.findFirst({ where: { workspaceId } });
    if (!conn) throw new BadRequestException('Connect Facebook first');
    let pages;
    try {
      pages = await this.graph.pages(this.decryptToken(conn.userTokenEnc));
    } catch (err) {
      await this.markConnectionError(workspaceId, err);
      throw new BadRequestException(`Facebook said: ${(err as Error).message}`);
    }
    const seen = new Set<string>();
    for (const p of pages) {
      seen.add(p.id);
      await this.prisma.tenant.metaPage.upsert({
        where: { workspaceId_pageId: { workspaceId, pageId: p.id }, workspaceId },
        create: { workspaceId, connectionId: conn.id, pageId: p.id, name: p.name, pageTokenEnc: encrypt(p.access_token, this.key) },
        update: { connectionId: conn.id, name: p.name, pageTokenEnc: encrypt(p.access_token, this.key), lastError: null },
      });
    }
    // Pages the admin can no longer manage: keep subscribed ones (their token still works) but flag them.
    await this.prisma.tenant.metaPage.updateMany({
      where: { workspaceId, pageId: { notIn: [...seen] }, subscribed: true },
      data: { lastError: 'Your Facebook account no longer manages this Page.' },
    });
    await this.prisma.tenant.metaPage.deleteMany({ where: { workspaceId, pageId: { notIn: [...seen] }, subscribed: false } });
    await this.prisma.tenant.metaConnection.update({ where: { id: conn.id, workspaceId }, data: { status: 'OK', lastError: null } });

    const subscribed = await this.prisma.tenant.metaPage.findMany({ where: { workspaceId, subscribed: true } });
    for (const p of subscribed) await this.syncForms(workspaceId, p.id).catch(() => undefined);
  }

  async setSubscribed(
    m: Pick<WorkspaceMembership, 'workspaceId' | 'userId'>,
    pageRowId: string,
    subscribed: boolean,
  ): Promise<void> {
    const page = await this.findPage(m.workspaceId, pageRowId);
    const token = this.decryptToken(page.pageTokenEnc);
    try {
      if (subscribed) await this.graph.subscribe(page.pageId, token);
      else {
        const others = await this.prisma.metaPage.count({ where: { pageId: page.pageId, subscribed: true, workspaceId: { not: m.workspaceId } } });
        if (others === 0) await this.graph.unsubscribe(page.pageId, token);
      }
    } catch (err) {
      await this.prisma.tenant.metaPage.update({ where: { id: page.id, workspaceId: m.workspaceId }, data: { lastError: (err as Error).message } });
      throw new BadRequestException(`Facebook said: ${(err as Error).message}`);
    }
    await this.prisma.tenant.metaPage.update({ where: { id: page.id, workspaceId: m.workspaceId }, data: { subscribed, lastError: null } });
    if (subscribed) await this.syncForms(m.workspaceId, page.id);
    await this.audit.log({
      workspaceId: m.workspaceId,
      actorId: m.userId,
      action: subscribed ? 'meta.page_subscribed' : 'meta.page_unsubscribed',
      target: page.pageId,
      meta: { name: page.name },
    });
  }

  /** Loads the Page's lead forms. New forms start active with standard fields mapped. */
  async syncForms(workspaceId: string, pageRowId: string): Promise<void> {
    const page = await this.findPage(workspaceId, pageRowId);
    let forms;
    try {
      forms = await this.graph.forms(page.pageId, this.decryptToken(page.pageTokenEnc));
    } catch (err) {
      await this.prisma.tenant.metaPage.update({ where: { id: page.id, workspaceId }, data: { lastError: (err as Error).message } });
      throw new BadRequestException(`Facebook said: ${(err as Error).message}`);
    }
    for (const f of forms) {
      const questions: MetaQuestion[] = (f.questions ?? []).map((q) => ({ key: q.key, label: q.label ?? q.key, type: q.type }));
      const existing = await this.prisma.tenant.metaLeadForm.findFirst({ where: { workspaceId, formId: f.id } });
      if (existing) {
        // Keep the admin's mapping; add defaults for questions that are new on the form.
        const mapping = { ...(existing.fieldMapping as Record<string, string>) };
        for (const q of questions) if (!(q.key in mapping)) mapping[q.key] = defaultTarget(q);
        await this.prisma.tenant.metaLeadForm.update({
          where: { id: existing.id, workspaceId },
          data: { name: f.name, formStatus: f.status ?? null, questions: questions as unknown as Prisma.InputJsonValue, fieldMapping: mapping, metaPageId: page.id },
        });
      } else {
        await this.prisma.tenant.metaLeadForm.create({
          data: {
            workspaceId,
            metaPageId: page.id,
            formId: f.id,
            name: f.name,
            formStatus: f.status ?? null,
            questions: questions as unknown as Prisma.InputJsonValue,
            fieldMapping: Object.fromEntries(questions.map((q) => [q.key, defaultTarget(q)])),
            active: true,
            // Leads created before connecting are fetched only on request (backfill).
            lastSyncedAt: new Date(),
          },
        });
      }
    }
  }

  async updateForm(m: WorkspaceMembership, formRowId: string, input: UpdateMetaFormInput): Promise<MetaFormResponse> {
    const { workspaceId } = m;
    const form = await this.findForm(workspaceId, formRowId);
    if (input.stageId) {
      const stage = await this.prisma.tenant.stage.findFirst({ where: { id: input.stageId, workspaceId } });
      if (!stage) throw new BadRequestException('Stage not found');
      if (input.pipelineId && stage.pipelineId !== input.pipelineId) throw new BadRequestException('That stage belongs to a different pipeline');
    } else if (input.pipelineId) {
      const p = await this.prisma.tenant.pipeline.findFirst({ where: { id: input.pipelineId, workspaceId } });
      if (!p) throw new BadRequestException('Pipeline not found');
    }
    if (input.fieldMapping) {
      const customKeys = Object.values(input.fieldMapping).filter((t) => t.startsWith('custom:')).map((t) => t.slice(7));
      if (customKeys.length) {
        const found = await this.prisma.tenant.customField.count({ where: { workspaceId, key: { in: [...new Set(customKeys)] } } });
        if (found !== new Set(customKeys).size) throw new BadRequestException('A mapped custom field no longer exists');
      }
    }
    const stagePipeline = input.stageId
      ? (await this.prisma.tenant.stage.findFirst({ where: { id: input.stageId, workspaceId } }))?.pipelineId
      : undefined;
    const updated = await this.prisma.tenant.metaLeadForm.update({
      where: { id: form.id, workspaceId },
      data: {
        active: input.active,
        pipelineId: input.pipelineId === undefined ? stagePipeline : input.pipelineId,
        stageId: input.stageId === undefined ? undefined : input.stageId,
        fieldMapping: input.fieldMapping ? { ...(form.fieldMapping as Record<string, string>), ...input.fieldMapping } : undefined,
      },
    });
    return toForm(updated);
  }

  // ------------------------------------------------------------- Meta compliance callbacks

  /** Parses and verifies a Meta `signed_request` (data deletion / deauthorize callbacks). */
  parseSignedRequest(signed: string): { user_id?: string } | null {
    const [sig, payload] = signed.split('.');
    if (!sig || !payload || !this.env.META_APP_SECRET) return null;
    const expected = createHmac('sha256', this.env.META_APP_SECRET).update(payload).digest();
    const given = Buffer.from(sig.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    return JSON.parse(Buffer.from(payload, 'base64url').toString()) as { user_id?: string };
  }

  /** Deletes all Facebook data (tokens, pages, forms) linked to this Facebook user. */
  async deleteFacebookUserData(fbUserId: string): Promise<number> {
    const { count } = await this.prisma.metaConnection.deleteMany({ where: { fbUserId } });
    this.logger.log(`Meta data deletion for user ${fbUserId}: ${count} connection(s) removed`);
    return count;
  }

  async markDeauthorized(fbUserId: string): Promise<void> {
    await this.prisma.metaConnection.updateMany({
      where: { fbUserId },
      data: { status: 'ERROR', lastError: 'Facebook access was removed. Reconnect to keep receiving leads.' },
    });
  }

  // ------------------------------------------------------------- Helpers

  async markConnectionError(workspaceId: string, err: unknown): Promise<void> {
    if (err instanceof GraphError && err.isAuth) {
      await this.prisma.tenant.metaConnection.updateMany({
        where: { workspaceId },
        data: { status: 'ERROR', lastError: 'Facebook access expired or was removed. Reconnect to continue.' },
      });
    }
  }

  async findPage(workspaceId: string, pageRowId: string) {
    const page = await this.prisma.tenant.metaPage.findFirst({ where: { id: pageRowId, workspaceId } });
    if (!page) throw new NotFoundException('Page not found');
    return page;
  }

  async findForm(workspaceId: string, formRowId: string) {
    const form = await this.prisma.tenant.metaLeadForm.findFirst({ where: { id: formRowId, workspaceId } });
    if (!form) throw new NotFoundException('Form not found');
    return form;
  }
}

function defaultTarget(q: MetaQuestion): string {
  return META_QUESTION_DEFAULTS[q.type] ?? 'ignore';
}

export function toForm(f: MetaLeadForm): MetaFormResponse {
  return {
    id: f.id,
    formId: f.formId,
    name: f.name,
    formStatus: f.formStatus,
    questions: f.questions as unknown as MetaQuestion[],
    active: f.active,
    pipelineId: f.pipelineId,
    stageId: f.stageId,
    fieldMapping: f.fieldMapping as Record<string, string>,
    lastLeadAt: f.lastLeadAt?.toISOString() ?? null,
    lastSyncedAt: f.lastSyncedAt?.toISOString() ?? null,
    leadCount: f.leadCount,
  };
}
