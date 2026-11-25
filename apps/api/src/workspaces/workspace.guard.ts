import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '@wtflo/db';
import { LIMITED_LEAD_COUNT, WORKSPACE_HEADER } from '@wtflo/shared';
import { computeAccess } from '../billing/access.js';
import { ALLOW_LIMITED_KEY, PAID_FEATURE_KEY, ROLES_KEY } from '../common/decorators.js';
import type { AppRequest } from '../common/request.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Resolves the active workspace from the X-Workspace-Id header, checks the user belongs to it,
 * enforces @Roles(), and puts the membership on `req.membership`.
 * Also enforces the free trial: once it is over and unpaid, only reading is allowed (and only
 * the first few leads), except routes marked @AllowWhenLimited; @PaidFeature routes are closed.
 * Every query in a workspace route must filter by `membership.workspaceId`.
 */
@Injectable()
export class WorkspaceGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    if (!req.user) throw new UnauthorizedException('Please sign in');

    const header = req.headers[WORKSPACE_HEADER];
    const workspaceId = Array.isArray(header) ? header[0] : header;
    if (!workspaceId) throw new BadRequestException('Missing X-Workspace-Id header');

    const membership = await this.prisma.membership.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: req.user.id } },
      select: {
        id: true,
        workspaceId: true,
        userId: true,
        role: true,
        workspace: {
          select: {
            country: true,
            currency: true,
            timezone: true,
            agentsSeeOwnLeadsOnly: true,
            trialEndsAt: true,
            freeAccessAt: true,
            freeAccessUntil: true,
            subscription: { select: { status: true, currentPeriodEnd: true } },
          },
        },
      },
    });
    if (!membership) throw new ForbiddenException('You are not a member of this workspace');

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (roles && !roles.includes(membership.role)) {
      throw new ForbiddenException('Your role does not allow this action');
    }

    const { trialEndsAt, subscription, freeAccessAt, freeAccessUntil, ...workspace } = membership.workspace;
    const access = computeAccess({ trialEndsAt, subscription, freeAccessAt, freeAccessUntil });
    const result = { ...membership, workspace, access } as NonNullable<AppRequest['membership']>;

    if (access === 'limited') {
      const targets = [ctx.getHandler(), ctx.getClass()];
      const paidFeature = this.reflector.getAllAndOverride<boolean | undefined>(PAID_FEATURE_KEY, targets);
      const allowed = this.reflector.getAllAndOverride<boolean | undefined>(ALLOW_LIMITED_KEY, targets);
      const reading = req.method === 'GET' || req.method === 'HEAD';
      if (paidFeature || (!reading && !allowed)) {
        throw new HttpException(
          { statusCode: 402, code: 'TRIAL_ENDED', message: 'Your free trial has ended. Choose a plan to keep using Wtflo.' },
          HttpStatus.PAYMENT_REQUIRED,
        );
      }
      // The first few leads stay visible (agents limited to their own leads: their first few).
      const ownOnly = membership.role === 'AGENT' && workspace.agentsSeeOwnLeadsOnly;
      const first = await this.prisma.lead.findMany({
        where: { workspaceId, deletedAt: null, ...(ownOnly ? { ownerId: req.user.id } : {}) },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: LIMITED_LEAD_COUNT,
        select: { id: true },
      });
      result.limitedLeadIds = first.map((l) => l.id);
    }

    req.membership = result;
    return true;
  }
}
