import { Global, Injectable, Logger, Module } from '@nestjs/common';
import type { Prisma } from '@wtflo/db';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Records a sensitive action. Never throws: a failed audit write must not break the request. */
  async log(entry: {
    workspaceId: string;
    actorId: string | null;
    action: string;
    target?: string;
    meta?: Prisma.InputJsonValue;
  }): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          workspaceId: entry.workspaceId,
          actorId: entry.actorId,
          action: entry.action,
          target: entry.target ?? null,
          meta: entry.meta ?? {},
        },
      });
    } catch (err) {
      this.logger.error(`Audit log failed for ${entry.action}`, err as Error);
    }
  }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
