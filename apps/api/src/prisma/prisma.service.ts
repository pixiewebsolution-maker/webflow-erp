import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient, prismaOptions } from '@wtflo/db';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { withTenantGuard, type TenantClient } from './tenant-guard.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  /** Use for workspace data (leads, pipelines, ...): rejects queries not scoped to a workspace. */
  readonly tenant: TenantClient;

  constructor(@Inject(ENV) env: Env) {
    super(prismaOptions(env.DATABASE_URL));
    this.tenant = withTenantGuard(this);
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
