import { InjectQueue } from '@nestjs/bullmq';
import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { QUEUES } from '@wtflo/shared';
import { Queue } from 'bullmq';
import { Public } from '../common/decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Resolves "ok" if the call succeeds within 3 seconds, otherwise "down". */
function probe(call: PromiseLike<unknown>): Promise<'ok' | 'down'> {
  const timeout = new Promise<'down'>((resolve) => setTimeout(() => resolve('down'), 3000).unref());
  return Promise.race([Promise.resolve(call).then(() => 'ok' as const, () => 'down' as const), timeout]);
}

@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(QUEUES.notify) private readonly queue: Queue,
  ) {}

  /** For uptime monitors. Returns 503 if the database or Redis is unreachable. */
  @Public()
  @SkipThrottle()
  @Get()
  async check() {
    const [db, redis] = await Promise.all([
      probe(this.prisma.$queryRaw`SELECT 1`),
      probe(this.queue.getJobCounts('waiting')),
    ]);
    const body = { status: db === 'ok' && redis === 'ok' ? 'ok' : 'degraded', db, redis };
    if (body.status !== 'ok') throw new ServiceUnavailableException(body);
    return body;
  }
}
