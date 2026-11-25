import { CanActivate, ExecutionContext, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { AppRequest } from '../common/request.js';
import { ENV, type Env } from '../config/env.js';

/** Platform admin routes: only emails listed in PLATFORM_ADMIN_EMAILS. Others get a plain 404. */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(@Inject(ENV) private readonly env: Env) {}

  canActivate(ctx: ExecutionContext): boolean {
    const user = ctx.switchToHttp().getRequest<AppRequest>().user;
    if (!user || !this.env.PLATFORM_ADMIN_EMAILS.includes(user.email.toLowerCase())) throw new NotFoundException();
    return true;
  }
}
