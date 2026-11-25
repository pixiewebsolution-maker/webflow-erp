import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';

export * from './generated/prisma/client.js';

/** Options for `new PrismaClient(...)` using the node-postgres driver adapter (required by Prisma 7). */
export function prismaOptions(connectionString: string) {
  return { adapter: new PrismaPg({ connectionString }) };
}

export function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient(prismaOptions(connectionString));
}
