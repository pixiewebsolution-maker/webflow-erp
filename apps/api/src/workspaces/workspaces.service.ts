import { Injectable } from '@nestjs/common';
import type { Prisma, Workspace } from '@wtflo/db';
import { TRIAL_DAYS, type UpdateWorkspaceInput, type WorkspaceResponse } from '@wtflo/shared';
import { randomToken } from '../common/crypto.js';
import { slugify } from '../common/slug.js';
import { ensureDefaultPipeline } from '../crm/defaults.js';
import { freeUntil } from '../billing/access.js';
import { PrismaService } from '../prisma/prisma.service.js';

type Tx = Prisma.TransactionClient;

export function toWorkspaceResponse(w: Workspace): WorkspaceResponse {
  return {
    id: w.id,
    name: w.name,
    slug: w.slug,
    timezone: w.timezone,
    currency: w.currency,
    country: w.country,
    agentsSeeOwnLeadsOnly: w.agentsSeeOwnLeadsOnly,
    logoUrl: w.logoUrl,
    createdAt: w.createdAt.toISOString(),
  };
}

@Injectable()
export class WorkspacesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Creates a workspace with the given user as OWNER. Pass `tx` to run inside an existing transaction. */
  async create(
    ownerId: string,
    input: { name: string; timezone?: string; logoUrl?: string | null },
    tx: Tx = this.prisma,
  ): Promise<Workspace> {
    const slug = await this.uniqueSlug(input.name, tx);
    const workspace = await tx.workspace.create({
      data: {
        name: input.name,
        slug,
        timezone: input.timezone ?? 'UTC',
        logoUrl: input.logoUrl ?? null,
        trialEndsAt: new Date(Date.now() + TRIAL_DAYS * 86_400_000),
        memberships: { create: { userId: ownerId, role: 'OWNER' } },
      },
    });
    await ensureDefaultPipeline(tx, workspace.id);
    return this.applyFreeAccessInvite(ownerId, workspace, tx);
  }

  /** An admin promised this person free access before they signed up: their first workspace gets it. */
  private async applyFreeAccessInvite(ownerId: string, workspace: Workspace, tx: Tx): Promise<Workspace> {
    const owner = await tx.user.findUnique({ where: { id: ownerId }, select: { email: true } });
    if (!owner) return workspace;
    const invite = await tx.freeAccessInvite.findFirst({ where: { email: owner.email.toLowerCase(), usedAt: null } });
    if (!invite) return workspace;
    const now = new Date();
    await tx.freeAccessInvite.update({ where: { id: invite.id }, data: { usedAt: now, workspaceId: workspace.id } });
    return tx.workspace.update({
      where: { id: workspace.id },
      data: { freeAccessAt: now, freeAccessUntil: freeUntil(invite.months, now), freeAccessNote: invite.note },
    });
  }

  async get(workspaceId: string): Promise<WorkspaceResponse> {
    const w = await this.prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
    return toWorkspaceResponse(w);
  }

  async update(workspaceId: string, input: UpdateWorkspaceInput): Promise<WorkspaceResponse> {
    const w = await this.prisma.workspace.update({ where: { id: workspaceId }, data: input });
    return toWorkspaceResponse(w);
  }

  private async uniqueSlug(name: string, tx: Tx): Promise<string> {
    const base = slugify(name);
    let slug = base;
    for (let attempt = 0; attempt < 10; attempt++) {
      const taken = await tx.workspace.findUnique({ where: { slug }, select: { id: true } });
      if (!taken) return slug;
      slug = `${base}-${randomToken(3).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 4) || attempt}`;
    }
    return `${base}-${Date.now().toString(36)}`;
  }
}
