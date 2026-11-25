import type { Prisma } from '@wtflo/db';
import type { ActivityType } from '@wtflo/shared';
import type { TenantTx } from '../prisma/tenant-guard.js';

/** Adds an entry to a lead's timeline and bumps its "last activity" time. */
export async function logActivity(
  db: TenantTx,
  entry: {
    workspaceId: string;
    leadId: string;
    actorId: string | null;
    type: ActivityType;
    payload?: Prisma.InputJsonValue;
  },
): Promise<void> {
  const now = new Date();
  await db.activity.create({
    data: {
      workspaceId: entry.workspaceId,
      leadId: entry.leadId,
      actorId: entry.actorId,
      type: entry.type,
      payload: entry.payload ?? {},
      createdAt: now,
    },
  });
  await db.lead.update({
    where: { id: entry.leadId, workspaceId: entry.workspaceId },
    data: { lastActivityAt: now },
  });
}
