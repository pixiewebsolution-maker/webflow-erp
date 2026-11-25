import { Inject, Injectable } from '@nestjs/common';
import type { MeResponse, UpdateMeInput } from '@wtflo/shared';
import { ENV, type Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async me(userId: string): Promise<MeResponse> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        memberships: {
          include: { workspace: { select: { id: true, name: true, slug: true, logoUrl: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      timezone: user.timezone,
      avatarUrl: user.avatarUrl,
      emailVerified: user.emailVerifiedAt !== null,
      isPlatformAdmin: this.env.PLATFORM_ADMIN_EMAILS.includes(user.email.toLowerCase()),
      workspaces: user.memberships.map((m) => ({
        id: m.workspace.id,
        name: m.workspace.name,
        slug: m.workspace.slug,
        role: m.role,
        logoUrl: m.workspace.logoUrl,
      })),
    };
  }

  async update(userId: string, input: UpdateMeInput): Promise<MeResponse> {
    await this.prisma.user.update({ where: { id: userId }, data: input });
    return this.me(userId);
  }
}
