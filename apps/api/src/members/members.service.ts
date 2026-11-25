import { BillingService } from '../billing/billing.service.js';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { MemberResponse, UpdateMemberInput } from '@wtflo/shared';
import { AuditService } from '../audit/audit.service.js';
import type { WorkspaceMembership } from '../common/request.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly billing: BillingService,
  ) {}

  async list(workspaceId: string): Promise<MemberResponse[]> {
    const rows = await this.prisma.membership.findMany({
      where: { workspaceId },
      include: { user: { select: { name: true, email: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((m) => ({
      id: m.id,
      userId: m.userId,
      name: m.user.name,
      email: m.user.email,
      role: m.role,
      joinedAt: m.createdAt.toISOString(),
    }));
  }

  async updateRole(actor: WorkspaceMembership, memberId: string, input: UpdateMemberInput) {
    const target = await this.find(actor.workspaceId, memberId);
    if (target.id === actor.id) throw new BadRequestException("You can't change your own role");
    if (target.role === 'OWNER') throw new ForbiddenException("The owner's role can't be changed");

    await this.prisma.membership.update({ where: { id: target.id }, data: { role: input.role } });
    await this.audit.log({
      workspaceId: actor.workspaceId,
      actorId: actor.userId,
      action: 'member.role_changed',
      target: target.userId,
      meta: { from: target.role, to: input.role },
    });
  }

  /** Admins/owners can remove non-owners. Any non-owner can remove themselves (leave). */
  async remove(actor: WorkspaceMembership, memberId: string) {
    const target = await this.find(actor.workspaceId, memberId);
    const isSelf = target.id === actor.id;
    if (target.role === 'OWNER') {
      throw new ForbiddenException(isSelf ? "Owners can't leave their workspace" : "The owner can't be removed");
    }
    if (!isSelf && actor.role === 'AGENT') {
      throw new ForbiddenException('Your role does not allow this action');
    }

    const { workspaceId } = actor;
    const pipelines = await this.prisma.tenant.pipeline.findMany({
      where: { workspaceId, assigneeIds: { has: target.userId } },
      select: { id: true, assigneeIds: true },
    });
    await this.prisma.tenant.$transaction(async (tx) => {
      // Their leads and tasks become unassigned; they leave every round-robin rotation.
      await tx.lead.updateMany({ where: { workspaceId, ownerId: target.userId }, data: { ownerId: null } });
      await tx.task.updateMany({ where: { workspaceId, assigneeId: target.userId }, data: { assigneeId: null } });
      for (const p of pipelines) {
        await tx.pipeline.update({
          where: { id: p.id, workspaceId },
          data: { assigneeIds: p.assigneeIds.filter((id) => id !== target.userId) },
        });
      }
      await tx.membership.delete({ where: { id: target.id } });
    });
    await this.billing.syncUsers(workspaceId);
    await this.audit.log({
      workspaceId: actor.workspaceId,
      actorId: actor.userId,
      action: isSelf ? 'member.left' : 'member.removed',
      target: target.userId,
    });
  }

  private async find(workspaceId: string, memberId: string) {
    const m = await this.prisma.membership.findFirst({ where: { id: memberId, workspaceId } });
    if (!m) throw new NotFoundException('Member not found');
    return m;
  }
}
