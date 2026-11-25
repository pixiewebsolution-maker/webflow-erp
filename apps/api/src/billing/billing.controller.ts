import { Body, Controller, Get, Headers, HttpCode, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import {
  checkoutSchema,
  verifyPaymentSchema,
  type CheckoutInput,
  type VerifyPaymentInput,
} from '@wtflo/shared';
import type { Request } from 'express';
import { AllowWhenLimited, CurrentMembership, CurrentUser, Public, Roles } from '../common/decorators.js';
import type { AuthUser, WorkspaceMembership } from '../common/request.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { BillingService } from './billing.service.js';
import { RazorpayClient } from './razorpay.client.js';

/** The agency's plan: trial status, subscribing through Razorpay Checkout, cancelling. */
@UseGuards(WorkspaceGuard)
@Controller('billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  summary(@CurrentMembership() m: WorkspaceMembership) {
    return this.billing.summary(m);
  }

  @AllowWhenLimited()
  @Roles('OWNER', 'ADMIN')
  @Post('checkout')
  checkout(
    @CurrentMembership() m: WorkspaceMembership,
    @CurrentUser() user: AuthUser,
    @Body({ schema: checkoutSchema }) body: CheckoutInput,
  ) {
    return this.billing.checkout(m, user, body.period);
  }

  @AllowWhenLimited()
  @Roles('OWNER', 'ADMIN')
  @HttpCode(200)
  @Post('verify')
  verify(@CurrentMembership() m: WorkspaceMembership, @Body({ schema: verifyPaymentSchema }) body: VerifyPaymentInput) {
    return this.billing.verify(m, body);
  }

  @Roles('OWNER')
  @HttpCode(200)
  @Post('cancel')
  cancel(@CurrentMembership() m: WorkspaceMembership) {
    return this.billing.cancel(m);
  }
}

/** Razorpay calls this on renewals, failed payments and cancellations. Signature-verified. */
@Public()
@SkipThrottle()
@Controller('webhooks/razorpay')
export class RazorpayWebhookController {
  constructor(
    private readonly billing: BillingService,
    private readonly razorpay: RazorpayClient,
  ) {}

  @HttpCode(200)
  @Post()
  async receive(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-razorpay-signature') signature: string | undefined,
    @Headers('x-razorpay-event-id') eventId: string | undefined,
    @Body() body: Parameters<BillingService['handleWebhook']>[1],
  ) {
    if (!this.razorpay.validWebhookSignature(req.rawBody, signature)) throw new UnauthorizedException('Bad signature');
    await this.billing.handleWebhook(eventId, body);
    return { ok: true };
  }
}
