import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role } from '@wtflo/db';
import type { AppRequest } from './request.js';

export const IS_PUBLIC_KEY = 'wtflo:isPublic';
/** Route needs no session. A session, if present, is still loaded into `req.user`. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const ROLES_KEY = 'wtflo:roles';
/** Limit a workspace route to these roles. Requires WorkspaceGuard. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

export const ALLOW_LIMITED_KEY = 'wtflo:allowLimited';
/**
 * Lets a changing request (POST/PATCH/DELETE) through when the trial is over and unpaid,
 * e.g. paying. Reading requests are allowed by default.
 */
export const AllowWhenLimited = () => SetMetadata(ALLOW_LIMITED_KEY, true);

export const PAID_FEATURE_KEY = 'wtflo:paidFeature';
/** Blocks even reading when the trial is over and unpaid (calendar, booking, tasks, timelines). */
export const PaidFeature = () => SetMetadata(PAID_FEATURE_KEY, true);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AppRequest>().user,
);

export const CurrentMembership = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AppRequest>().membership,
);
