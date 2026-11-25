import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import { MetaLeadsService } from './meta-leads.service.js';

/** "Import past leads": skip leads still in the CRM, bring back deleted ones. */
describe('Import past leads', () => {
  const form = { id: 'f1', workspaceId: 'w1', formId: 'FORM', active: true, page: { id: 'p1', pageTokenEnc: 'enc', subscribed: true } };

  function setup(receipts: { metaLeadId: string; leadId: string | null; outcome: string }[], aliveLeadIds: string[]) {
    const prisma = {
      tenant: { metaLeadForm: { findFirst: vi.fn().mockResolvedValue(form) } },
      metaLeadReceipt: { findMany: vi.fn().mockResolvedValue(receipts), deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
      lead: { findMany: vi.fn().mockResolvedValue(aliveLeadIds.map((id) => ({ id }))) },
      metaLeadForm: { update: vi.fn() },
    };
    const graph = {
      formLeads: vi.fn().mockResolvedValue(['L1', 'L2', 'L3', 'L4'].map((id) => ({ id, created_time: '2026-11-19T10:00:00+0000' }))),
    };
    const meta = { decryptToken: () => 'token' };
    const queue = { add: vi.fn() };
    const svc = new MetaLeadsService(prisma as never, graph as never, meta as never, {} as never, {} as never, queue as never, {} as Env);
    return { svc, prisma, queue };
  }

  it('re-imports deleted leads, skips ones still in the CRM, and imports new ones', async () => {
    const { svc, prisma, queue } = setup(
      [
        { metaLeadId: 'L1', leadId: 'crm-1', outcome: 'created' }, // still in the CRM
        { metaLeadId: 'L2', leadId: 'crm-2', outcome: 'created' }, // deleted from the CRM
        { metaLeadId: 'L3', leadId: null, outcome: 'failed' }, // failed before
      ],
      ['crm-1'],
    );
    const queued = await svc.importPast('w1', 'f1', 30);
    expect(queued).toBe(3);
    const queuedIds = queue.add.mock.calls.map((c) => c[1].leadgenId);
    expect(queuedIds).toEqual(['L2', 'L3', 'L4']);
    expect(prisma.metaLeadReceipt.deleteMany).toHaveBeenCalledWith({ where: { workspaceId: 'w1', metaLeadId: { in: ['L2', 'L3'] } } });
    // Re-imports need a fresh job id, or BullMQ would drop them as already done.
    const jobIds = queue.add.mock.calls.map((c) => c[2].jobId as string);
    expect(jobIds[0]).toMatch(/^meta-lead-w1-L2-again-/);
    expect(jobIds[2]).toBe('meta-lead-w1-L4');
  });

  it('says 0 when every lead is still in the CRM', async () => {
    const { svc, queue } = setup(
      ['L1', 'L2', 'L3', 'L4'].map((id) => ({ metaLeadId: id, leadId: `crm-${id}`, outcome: 'created' })),
      ['crm-L1', 'crm-L2', 'crm-L3', 'crm-L4'],
    );
    expect(await svc.importPast('w1', 'f1', 30)).toBe(0);
    expect(queue.add).not.toHaveBeenCalled();
  });
});
