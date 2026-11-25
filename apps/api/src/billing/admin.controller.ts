import { Body, Controller, Delete, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import {
  adminFreeAccessSchema,
  adminGrantFreeAccessSchema,
  adminTrialSchema,
  type AdminFreeAccessInput,
  type AdminGrantFreeAccessInput,
  type AdminTrialInput,
} from '@wtflo/shared';
import { AdminGuard } from './admin.guard.js';
import { AdminService } from './admin.service.js';

/** Platform admin dashboard: every client, their plan, payments and revenue. */
@UseGuards(AdminGuard)
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('overview')
  overview() {
    return this.admin.overview();
  }

  @Get('clients')
  clients() {
    return this.admin.clients();
  }

  @Get('clients/:id')
  client(@Param('id') id: string) {
    return this.admin.client(id);
  }

  @HttpCode(200)
  @Post('clients/:id/trial')
  setTrial(@Param('id') id: string, @Body({ schema: adminTrialSchema }) body: AdminTrialInput) {
    return this.admin.setTrial(id, body.days);
  }

  /** Free access for one client (months: null = no end date). */
  @HttpCode(200)
  @Post('clients/:id/free-access')
  setFreeAccess(@Param('id') id: string, @Body({ schema: adminFreeAccessSchema }) body: AdminFreeAccessInput) {
    return this.admin.setFreeAccess(id, body);
  }

  @Delete('clients/:id/free-access')
  removeFreeAccess(@Param('id') id: string) {
    return this.admin.removeFreeAccess(id);
  }

  /** Free access by email: applied now, or when they sign up. */
  @HttpCode(200)
  @Post('free-access')
  grant(@Body({ schema: adminGrantFreeAccessSchema }) body: AdminGrantFreeAccessInput) {
    return this.admin.grantByEmail(body);
  }

  @Get('free-access/invites')
  invites() {
    return this.admin.invites();
  }

  @HttpCode(204)
  @Delete('free-access/invites/:id')
  deleteInvite(@Param('id') id: string) {
    return this.admin.deleteInvite(id);
  }
}
