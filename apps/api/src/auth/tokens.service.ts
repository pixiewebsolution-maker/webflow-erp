import { BadRequestException, Injectable } from '@nestjs/common';
import type { TokenType } from '@wtflo/db';
import { randomToken, sha256 } from '../common/crypto.js';
import { PrismaService } from '../prisma/prisma.service.js';

const LIFETIME_MS: Record<TokenType, number> = {
  EMAIL_VERIFY: 24 * 60 * 60 * 1000,
  PASSWORD_RESET: 60 * 60 * 1000,
};

/** One-time tokens for email verification and password reset. */
@Injectable()
export class TokensService {
  constructor(private readonly prisma: PrismaService) {}

  /** Creates a new token and invalidates older unused ones of the same type. Returns the raw token. */
  async issue(userId: string, type: TokenType): Promise<string> {
    const token = randomToken();
    await this.prisma.$transaction([
      this.prisma.userToken.updateMany({
        where: { userId, type, usedAt: null },
        data: { usedAt: new Date() },
      }),
      this.prisma.userToken.create({
        data: {
          userId,
          type,
          tokenHash: sha256(token),
          expiresAt: new Date(Date.now() + LIFETIME_MS[type]),
        },
      }),
    ]);
    return token;
  }

  /** Marks the token used and returns its user id. Throws if invalid, used or expired. */
  async consume(token: string, type: TokenType): Promise<string> {
    const record = await this.prisma.userToken.findUnique({ where: { tokenHash: sha256(token) } });
    if (!record || record.type !== type || record.usedAt || record.expiresAt <= new Date()) {
      throw new BadRequestException('This link is invalid or has expired');
    }
    const { count } = await this.prisma.userToken.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (count === 0) throw new BadRequestException('This link has already been used');
    return record.userId;
  }
}
