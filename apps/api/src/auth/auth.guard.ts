import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SESSION_COOKIE } from '@wtflo/shared';
import type { Response } from 'express';
import { IS_PUBLIC_KEY } from '../common/decorators.js';
import { readCookie, type AppRequest } from '../common/request.js';
import { SessionService } from './session.service.js';

/**
 * Global guard: loads the session cookie into `req.user`.
 * Every route requires a signed-in user unless marked @Public().
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (ctx.getType() !== 'http') return true;

    const req = ctx.switchToHttp().getRequest<AppRequest>();
    const res = ctx.switchToHttp().getResponse<Response>();

    const token = readCookie(req, SESSION_COOKIE);
    if (token) {
      const result = await this.sessions.validate(token, res);
      if (result) {
        req.user = result.user;
        req.sessionId = result.sessionId;
      } else {
        this.sessions.clearCookie(res);
      }
    }

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (isPublic) return true;
    if (!req.user) throw new UnauthorizedException('Please sign in');
    return true;
  }
}
