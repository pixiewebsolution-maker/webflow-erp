import { Body, Controller, Get, HttpCode, Inject, Logger, Post, Query, Req, Res } from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import {
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  signupSchema,
  signupStartSchema,
  signupGoogleSchema,
  tokenSchema,
  type ForgotPasswordInput,
  type LoginInput,
  type ResetPasswordInput,
  type SignupInput,
  type SignupStartInput,
  type SignupGoogleInput,
  type TokenInput,
} from '@wtflo/shared';
import type { Response } from 'express';
import { CurrentUser, Public } from '../common/decorators.js';
import { clientMeta, readCookie, type AppRequest, type AuthUser } from '../common/request.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { AuthService } from './auth.service.js';
import { GOOGLE_STATE_COOKIE, GoogleSignInService } from './google-sign-in.service.js';

/** Tight limit for endpoints that attackers like to hammer. */
const STRICT = { default: { limit: 10, ttl: 60_000 } };

@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    private readonly auth: AuthService,
    private readonly google: GoogleSignInService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Which sign-in buttons to show. */
  @Public()
  @Get('providers')
  providers() {
    return { google: this.google.configured };
  }

  /** "Continue with Google": the browser opens this link and is sent to Google's account picker. */
  @Public()
  @Throttle(STRICT)
  @Get('google/start')
  googleStart(@Res() res: Response) {
    if (!this.google.configured) return res.redirect(`${this.env.APP_URL}/login?error=${encodeURIComponent("Google sign-in isn't set up yet.")}`);
    const { nonce, state } = this.google.newState();
    res.cookie(GOOGLE_STATE_COOKIE, nonce, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.env.NODE_ENV === 'production',
      maxAge: 10 * 60_000,
      path: '/',
    });
    return res.redirect(this.google.authUrl(state));
  }

  /**
   * Google sends the browser back here. Existing account: signed in, off to the dashboard.
   * New person: off to the sign-up page to add their company.
   */
  @Public()
  @SkipThrottle()
  @Get('google/callback')
  async googleCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Req() req: AppRequest,
    @Res() res: Response,
  ) {
    const fail = (message: string) => res.redirect(`${this.env.APP_URL}/login?error=${encodeURIComponent(message)}`);
    const nonce = readCookie(req, GOOGLE_STATE_COOKIE);
    res.clearCookie(GOOGLE_STATE_COOKIE, { path: '/' });
    if (error) return fail(error === 'access_denied' ? 'Google sign-in was cancelled.' : 'Google sign-in failed. Please try again.');
    if (!code || !this.google.checkState(state, nonce)) return fail('That Google sign-in link expired. Please try again.');
    try {
      const profile = await this.google.profile(code);
      const result = await this.auth.googleSignIn(profile, res, clientMeta(req));
      if ('pending' in result) return res.redirect(`${this.env.APP_URL}/signup?google=${encodeURIComponent(result.pending)}`);
      return res.redirect(`${this.env.APP_URL}/app`);
    } catch (err) {
      this.logger.warn(`Google sign-in failed: ${(err as Error).message}`);
      return fail((err as Error).message);
    }
  }

  /** Finishes sign-up for a new Google user: company name and logo. */
  @Public()
  @Throttle(STRICT)
  @Post('signup/google')
  signupGoogle(
    @Body({ schema: signupGoogleSchema }) body: SignupGoogleInput,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.signupWithGoogle(body, res, clientMeta(req));
  }

  /** Step 1: saves name and email; 409 if the email already has an account. */
  @Public()
  @Throttle(STRICT)
  @HttpCode(204)
  @Post('signup/start')
  async signupStart(@Body({ schema: signupStartSchema }) body: SignupStartInput) {
    await this.auth.signupStart(body);
  }

  @Public()
  @Throttle(STRICT)
  @Post('signup')
  signup(
    @Body({ schema: signupSchema }) body: SignupInput,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.signup(body, res, clientMeta(req));
  }

  @Public()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post('login')
  login(
    @Body({ schema: loginSchema }) body: LoginInput,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.login(body, res, clientMeta(req));
  }

  @Public()
  @HttpCode(204)
  @Post('logout')
  async logout(@Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(req.sessionId, res);
  }

  @Public()
  @Throttle(STRICT)
  @HttpCode(204)
  @Post('verify-email')
  async verifyEmail(@Body({ schema: tokenSchema }) body: TokenInput) {
    await this.auth.verifyEmail(body.token);
  }

  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @HttpCode(204)
  @Post('resend-verification')
  async resendVerification(@CurrentUser() user: AuthUser) {
    await this.auth.sendVerification(user.id);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(204)
  @Post('forgot-password')
  async forgotPassword(@Body({ schema: forgotPasswordSchema }) body: ForgotPasswordInput) {
    await this.auth.forgotPassword(body.email);
  }

  @Public()
  @Throttle(STRICT)
  @HttpCode(204)
  @Post('reset-password')
  async resetPassword(@Body({ schema: resetPasswordSchema }) body: ResetPasswordInput) {
    await this.auth.resetPassword(body);
  }
}
