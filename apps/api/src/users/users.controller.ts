import { Body, Controller, Get, HttpCode, Patch, Post, Req } from '@nestjs/common';
import {
  changePasswordSchema,
  updateMeSchema,
  type ChangePasswordInput,
  type UpdateMeInput,
} from '@wtflo/shared';
import { AuthService } from '../auth/auth.service.js';
import { CurrentUser } from '../common/decorators.js';
import type { AppRequest, AuthUser } from '../common/request.js';
import { UsersService } from './users.service.js';

@Controller('me')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly auth: AuthService,
  ) {}

  @Get()
  me(@CurrentUser() user: AuthUser) {
    return this.users.me(user.id);
  }

  @Patch()
  update(@CurrentUser() user: AuthUser, @Body({ schema: updateMeSchema }) body: UpdateMeInput) {
    return this.users.update(user.id, body);
  }

  @HttpCode(204)
  @Post('password')
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Req() req: AppRequest,
    @Body({ schema: changePasswordSchema }) body: ChangePasswordInput,
  ) {
    await this.auth.changePassword(user.id, req.sessionId!, body);
  }
}
