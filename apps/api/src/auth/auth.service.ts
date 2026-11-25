import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type {
  ChangePasswordInput,
  LoginInput,
  MeResponse,
  ResetPasswordInput,
  SignupInput,
  SignupStartInput,
  SignupGoogleInput,
} from '@wtflo/shared';
import type { Response } from 'express';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UsersService } from '../users/users.service.js';
import { WorkspacesService } from '../workspaces/workspaces.service.js';
import { GoogleSignInService, type GoogleProfile } from './google-sign-in.service.js';
import { hashPassword, verifyPassword } from './password.js';
import { SessionService } from './session.service.js';
import { TokensService } from './tokens.service.js';

type Meta = { ip: string | null; userAgent: string | null };

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly tokens: TokensService,
    private readonly mail: MailService,
    private readonly users: UsersService,
    private readonly workspaces: WorkspacesService,
    private readonly googleTokens: GoogleSignInService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /**
   * Step 1 of sign-up: keep the name and email (even if they never finish), and stop early if the
   * email already has an account.
   */
  async signupStart(input: SignupStartInput): Promise<void> {
    const existing = await this.prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
    if (existing) throw new ConflictException('An account with this email already exists. Sign in instead.');
    await this.prisma.signupLead.upsert({
      where: { email: input.email },
      create: { email: input.email, name: input.name },
      update: { name: input.name },
    });
  }

  async signup(input: SignupInput, res: Response, meta: Meta): Promise<MeResponse> {
    const existing = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (existing) throw new ConflictException('An account with this email already exists');

    const passwordHash = await hashPassword(input.password);
    const user = await this.prisma
      .$transaction(async (tx) => {
        const created = await tx.user.create({
          data: { email: input.email, name: input.name, passwordHash },
        });
        await this.workspaces.create(created.id, { name: input.workspaceName, logoUrl: input.logoUrl ?? null }, tx);
        await tx.signupLead.updateMany({ where: { email: input.email }, data: { completedAt: new Date() } });
        return created;
      })
      .catch((err: unknown) => {
        if ((err as { code?: string }).code === 'P2002') {
          throw new ConflictException('An account with this email already exists');
        }
        throw err;
      });

    await this.sessions.create(user.id, res, meta);
    await this.sendVerification(user.id);
    return this.users.me(user.id);
  }

  /**
   * After Google confirms who they are: signs in an existing account (same email), or returns a
   * token for the sign-up page so a new user only adds their company. Google has verified the
   * email, so an existing account's email counts as verified too.
   */
  async googleSignIn(profile: GoogleProfile, res: Response, meta: Meta): Promise<{ signedIn: true } | { pending: string }> {
    const user = await this.prisma.user.findUnique({ where: { email: profile.email } });
    if (user) {
      if (!user.emailVerifiedAt) {
        await this.prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
      }
      await this.sessions.create(user.id, res, meta);
      return { signedIn: true };
    }
    // Keep the contact, like step 1 of the normal sign-up.
    await this.prisma.signupLead.upsert({
      where: { email: profile.email },
      create: { email: profile.email, name: profile.name },
      update: { name: profile.name },
    });
    return { pending: this.googleTokens.pendingToken(profile) };
  }

  /** Creates the account for a new Google user (no password; they sign in with Google). */
  async signupWithGoogle(input: SignupGoogleInput, res: Response, meta: Meta): Promise<MeResponse> {
    const profile = this.googleTokens.readPending(input.token);
    if (!profile) throw new BadRequestException('Your Google sign-in expired. Please continue with Google again.');
    const existing = await this.prisma.user.findUnique({ where: { email: profile.email }, select: { id: true } });
    if (existing) throw new ConflictException('An account with this email already exists. Sign in instead.');

    const user = await this.prisma
      .$transaction(async (tx) => {
        const created = await tx.user.create({
          data: { email: profile.email, name: profile.name, passwordHash: null, emailVerifiedAt: new Date() },
        });
        await this.workspaces.create(created.id, { name: input.workspaceName, logoUrl: input.logoUrl ?? null }, tx);
        await tx.signupLead.updateMany({ where: { email: profile.email }, data: { completedAt: new Date() } });
        return created;
      })
      .catch((err: unknown) => {
        if ((err as { code?: string }).code === 'P2002') {
          throw new ConflictException('An account with this email already exists. Sign in instead.');
        }
        throw err;
      });

    await this.sessions.create(user.id, res, meta);
    return this.users.me(user.id);
  }

  async login(input: LoginInput, res: Response, meta: Meta): Promise<MeResponse> {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    const ok = await verifyPassword(user?.passwordHash ?? null, input.password);
    if (!user || !ok) throw new UnauthorizedException('Wrong email or password');
    await this.sessions.create(user.id, res, meta);
    return this.users.me(user.id);
  }

  async logout(sessionId: string | undefined, res: Response): Promise<void> {
    if (sessionId) await this.sessions.destroy(sessionId, res);
    else this.sessions.clearCookie(res);
  }

  async sendVerification(userId: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.emailVerifiedAt) return;
    const token = await this.tokens.issue(user.id, 'EMAIL_VERIFY');
    await this.mail.send({
      to: user.email,
      template: 'verify-email',
      data: { name: user.name, url: `${this.env.APP_URL}/verify-email?token=${token}` },
    });
  }

  async verifyEmail(token: string): Promise<void> {
    const userId = await this.tokens.consume(token, 'EMAIL_VERIFY');
    await this.prisma.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
  }

  /** Always succeeds, so the response doesn't reveal whether the email has an account. */
  async forgotPassword(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) return;
    const token = await this.tokens.issue(user.id, 'PASSWORD_RESET');
    await this.mail.send({
      to: user.email,
      template: 'reset-password',
      data: { name: user.name, url: `${this.env.APP_URL}/reset-password?token=${token}` },
    });
  }

  async resetPassword(input: ResetPasswordInput): Promise<void> {
    const userId = await this.tokens.consume(input.token, 'PASSWORD_RESET');
    await this.prisma.user.update({
      where: { id: userId },
      // Clicking the emailed link also proves the user owns the address.
      data: { passwordHash: await hashPassword(input.password), emailVerifiedAt: new Date() },
    });
    await this.sessions.destroyAllForUser(userId);
  }

  async changePassword(userId: string, sessionId: string, input: ChangePasswordInput): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await verifyPassword(user.passwordHash, input.currentPassword))) {
      throw new BadRequestException('Current password is wrong');
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await hashPassword(input.newPassword) },
    });
    await this.sessions.destroyAllForUser(userId, sessionId);
  }
}
