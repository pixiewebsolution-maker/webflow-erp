import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AuditModule } from './audit/audit.service.js';
import { ConfigModule } from './config/config.module.js';
import { ENV, redisConnection, type Env } from './config/env.js';
import { MailModule } from './mail/mail.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

/** Shared infrastructure used by both the HTTP app and the worker. */
@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    BullModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        connection: redisConnection(env.REDIS_URL),
        prefix: 'wtflo',
      }),
    }),
    MailModule,
    AuditModule,
  ],
  exports: [ConfigModule, PrismaModule, BullModule, MailModule, AuditModule],
})
export class CoreModule {}
