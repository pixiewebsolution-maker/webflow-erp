import { BillingService } from '../billing/billing.service.js';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Invitation } from '@wtflo/db';
import type {
  AcceptInvitationInput,
  CreateInvitationInput,
  InvitationLookupResponse,
  InvitationResponse,
} from '@wtflo/shared';
import type { Response } from 'express';
import { AuditService } from '../audit/audit.service.js';
import { hashPassword } from '../auth/password.js';
import { SessionService } from '../auth/session.service.js';
import { randomToken, sha256 } from '../common/crypto.js';
import type { AuthUser, WorkspaceMembership } from '../common/request.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const INVITE_DAYS = 7;

function toResponse(i: Invitation): InvitationResponse {
  return {
    id: i.id,
    email: i.email,
    role: i.role,
    expiresAt: i.expiresAt.toISOString(),
    createdAt: i.createdAt.toISOString(),
  };
}

@Injectable()
export class InvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
    private readonly billing: BillingService,
  ) {}

  async listPending(workspaceId: string): Promise<InvitationResponse[]> {
    const rows = await this.prisma.invitation.findMany({
      where: { workspaceId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toResponse);
  }

  async create(actor: WorkspaceMembership, input: CreateInvitationInput): Promise<InvitationResponse> {
    const alreadyMember = await this.prisma.membership.findFirst({
      where: { workspaceId: actor.workspaceId, user: { email: input.email } },
    });
    if (alreadyMember) throw new ConflictException('This person is already a member');

    // Replace any earlier pending invitation for the same email.
    await this.prisma.invitation.updateMany({
      where: { workspaceId: actor.workspaceId, email: input.email, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    const token = randomToken();
    const invitation = await this.prisma.invitation.create({
      data: {
        workspaceId: actor.workspaceId,
        email: input.email,
        role: input.role,
        tokenHash: sha256(token),
        invitedById: actor.userId,
        expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000),
      },
    });
    await this.sendEmail(invitation, token);
    await this.audit.log({
      workspaceId: actor.workspaceId,
      actorId: actor.userId,
      action: 'invitation.created',
      target: input.email,
      meta: { role: input.role },
    });
    return toResponse(invitation);
  }

  /** Issues a fresh link (old link stops working) and re-sends the email. */
  async resend(actor: WorkspaceMembership, id: string): Promise<InvitationResponse> {
    const existing = await this.findPending(actor.workspaceId, id);
    const token = randomToken();
    const invitation = await this.prisma.invitation.update({
      where: { id: existing.id },
      data: {
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000),
      },
    });
    await this.sendEmail(invitation, token);
    return toResponse(invitation);
  }

  async revoke(actor: WorkspaceMembership, id: string): Promise<void> {
    const existing = await this.findPending(actor.workspaceId, id);
    await this.prisma.invitation.update({ where: { id: existing.id }, data: { revokedAt: new Date() } });
    await this.audit.log({
      workspaceId: actor.workspaceId,
      actorId: actor.userId,
      action: 'invitation.revoked',
      target: existing.email,
    });
  }

  async lookup(token: string): Promise<InvitationLookupResponse> {
    const inv = await this.byToken(token);
    const hasAccount = (await this.prisma.user.count({ where: { email: inv.email } })) > 0;
    return {
      email: inv.email,
      role: inv.role,
      workspaceName: inv.workspace.name,
      hasAccount,
      expired: inv.expiresAt <= new Date(),
    };
  }

  /**
   * Accepts an invitation.
   * - Signed in: the account email must match the invitation.
   * - Not signed in, no account yet: creates the account from name + password and signs in.
   * - Not signed in, account exists: asks the user to sign in first.
   */
  async accept(
    input: AcceptInvitationInput,
    currentUser: AuthUser | undefined,
    res: Response,
    meta: { ip: string | null; userAgent: string | null },
  ): Promise<{ workspaceId: string }> {
    const inv = await this.byToken(input.token);
    if (inv.expiresAt <= new Date()) throw new BadRequestException('This invitation has expired');

    let userId: string;
    if (currentUser) {
      if (currentUser.email !== inv.email) {
        throw new ForbiddenException(`This invitation was sent to ${inv.email}. Sign in with that email to accept it.`);
      }
      userId = currentUser.id;
    } else {
      const existing = await this.prisma.user.findUnique({ where: { email: inv.email } });
      if (existing) throw new UnauthorizedException('Sign in to accept this invitation');
      if (!input.name || !input.password) {
        throw new BadRequestException('Name and password are required to create your account');
      }
      const user = await this.prisma.user.create({
        data: {
          email: inv.email,
          name: input.name,
          passwordHash: await hashPassword(input.password),
          // They followed a link sent to this address, so the email is verified.
          emailVerifiedAt: new Date(),
        },
      });
      userId = user.id;
    }

    await this.prisma.$transaction([
      this.prisma.membership.upsert({
        where: { workspaceId_userId: { workspaceId: inv.workspaceId, userId } },
        create: { workspaceId: inv.workspaceId, userId, role: inv.role },
        update: {},
      }),
      this.prisma.invitation.update({ where: { id: inv.id }, data: { acceptedAt: new Date() } }),
    ]);

    // A paying agency is billed for the extra user from its next billing cycle.
    await this.billing.syncUsers(inv.workspaceId);
    if (!currentUser) await this.sessions.create(userId, res, meta);
    await this.audit.log({
      workspaceId: inv.workspaceId,
      actorId: userId,
      action: 'invitation.accepted',
      target: inv.email,
    });
    return { workspaceId: inv.workspaceId };
  }

  private async byToken(token: string) {
    const inv = await this.prisma.invitation.findUnique({
      where: { tokenHash: sha256(token) },
      include: { workspace: { select: { name: true } } },
    });
    if (!inv || inv.acceptedAt || inv.revokedAt) {
      throw new NotFoundException('This invitation is no longer valid');
    }
    return inv;
  }

  private async findPending(workspaceId: string, id: string) {
    const inv = await this.prisma.invitation.findFirst({
      where: { id, workspaceId, acceptedAt: null, revokedAt: null },
    });
    if (!inv) throw new NotFoundException('Invitation not found');
    return inv;
  }

  private async sendEmail(invitation: Invitation, token: string) {
    const [workspace, inviter] = await Promise.all([
      this.prisma.workspace.findUniqueOrThrow({ where: { id: invitation.workspaceId } }),
      invitation.invitedById
        ? this.prisma.user.findUnique({ where: { id: invitation.invitedById } })
        : null,
    ]);
    await this.mail.send({
      to: invitation.email,
      template: 'invitation',
      workspaceId: invitation.workspaceId,
      data: {
        inviterName: inviter?.name ?? 'A teammate',
        workspaceName: workspace.name,
        role: invitation.role,
        url: `${this.env.APP_URL}/invite/${token}`,
      },
    });
  }
}
