import { Body, Controller, Headers, HttpCode, Inject, Logger, NotFoundException, Post, UnauthorizedException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { leadDisplayName, splitFullName } from '@wtflo/shared';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { Public } from '../common/decorators.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LeadIntakeService } from './lead-intake.service.js';

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

export const websiteLeadSchema = z
  .object({
    name: text(120),
    email: z.email().max(200),
    phone: text(40),
    company: text(160),
    teamSize: text(40),
    interest: text(80),
    message: text(2000),
    /** Which form on the site, e.g. "Demo request" or "Free trial". */
    formName: text(80),
    pageUrl: text(500),
    utm: z.record(z.string().max(40), z.string().max(200)).optional(),
  })
  .strict();
export type WebsiteLeadInput = z.infer<typeof websiteLeadSchema>;

const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
const WEBSITE_TAG = 'Website';

/**
 * Leads from the marketing website (the separate "Wtflo landing page" app).
 * The site's server calls this with a shared secret, so the secret never reaches browsers.
 * Off (404) until WEBSITE_LEADS_WORKSPACE and WEBSITE_LEADS_SECRET are set.
 */
@Public()
@Controller('public/website-leads')
export class WebsiteLeadsController {
  private readonly logger = new Logger(WebsiteLeadsController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly intake: LeadIntakeService,
    private readonly mail: MailService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @HttpCode(201)
  @Post()
  async create(@Headers('authorization') auth: string | undefined, @Body({ schema: websiteLeadSchema }) body: WebsiteLeadInput) {
    const slug = this.env.WEBSITE_LEADS_WORKSPACE;
    const secret = this.env.WEBSITE_LEADS_SECRET;
    if (!slug || !secret) throw new NotFoundException();
    if (!sameSecret(auth?.replace(/^Bearer\s+/i, '') ?? '', secret)) throw new UnauthorizedException();

    const workspace = await this.prisma.workspace.findUnique({ where: { slug }, select: { id: true, name: true, country: true } });
    if (!workspace) {
      this.logger.error(`WEBSITE_LEADS_WORKSPACE "${slug}" does not match any workspace`);
      throw new NotFoundException();
    }

    const formName = body.formName ?? 'Website form';
    const answers = [
      ['Name', body.name],
      ['Email', body.email],
      ['Phone', body.phone],
      ['Company', body.company],
      ['Team size', body.teamSize],
      ['Interested in', body.interest],
      ['Message', body.message],
      ['Page', body.pageUrl],
    ]
      .filter((a): a is [string, string] => !!a[1])
      .map(([label, value]) => ({ label, value }));

    const utm = Object.fromEntries(Object.entries(body.utm ?? {}).filter(([k, v]) => UTM_KEYS.includes(k) && v));
    const tag = await this.websiteTag(workspace.id);

    const { firstName, lastName } = splitFullName(body.name);
    const { lead, outcome } = await this.intake.intake(
      { workspaceId: workspace.id, country: workspace.country, actorId: null },
      {
        firstName,
        lastName,
        email: body.email,
        phone: body.phone,
        company: body.company,
        tagIds: [tag.id],
        utm: Object.keys(utm).length ? utm : null,
        activityExtra: { formName, answers },
      },
      { source: 'API' },
    );

    await this.notify(workspace, lead.id, formName, answers).catch((err: Error) =>
      this.logger.warn(`New website lead email failed: ${err.message}`),
    );
    return { ok: true, outcome };
  }

  /** The "Website" tag, created on first use. */
  private async websiteTag(workspaceId: string): Promise<{ id: string }> {
    const find = () =>
      this.prisma.tenant.tag.findFirst({ where: { workspaceId, name: WEBSITE_TAG }, select: { id: true } });
    const existing = await find();
    if (existing) return existing;
    try {
      return await this.prisma.tenant.tag.create({
        data: { workspaceId, name: WEBSITE_TAG, color: '#2864d9' },
        select: { id: true },
      });
    } catch (err) {
      // Two submissions at once: the other one created it.
      const raced = await find();
      if (raced) return raced;
      throw err;
    }
  }

  /** Same "new lead" email as Meta leads: to the owner, or the admins when unassigned. */
  private async notify(
    workspace: { id: string; name: string },
    leadId: string,
    formName: string,
    answers: { label: string; value: string }[],
  ) {
    const lead = await this.prisma.tenant.lead.findFirst({
      where: { id: leadId, workspaceId: workspace.id },
      include: { owner: { select: { name: true, email: true } } },
    });
    if (!lead) return;
    const recipients = lead.owner
      ? [lead.owner]
      : (
          await this.prisma.membership.findMany({
            where: { workspaceId: workspace.id, role: { in: ['OWNER', 'ADMIN'] } },
            include: { user: { select: { name: true, email: true } } },
          })
        ).map((m) => m.user);
    for (const r of recipients) {
      await this.mail.send({
        to: r.email,
        template: 'new-lead',
        workspaceId: workspace.id,
        data: {
          recipientName: r.name,
          leadName: leadDisplayName(lead),
          sourceLabel: 'Website',
          formName,
          answers,
          assigned: !!lead.owner,
          leadUrl: `${this.env.APP_URL}/app/leads/${lead.id}`,
          workspaceName: workspace.name,
        },
      });
    }
  }
}

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
