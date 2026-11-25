import type { Prisma } from '@wtflo/db';
import type { BoardQuery, ListLeadsQuery } from '@wtflo/shared';
import type { WorkspaceMembership } from '../common/request.js';

/** Leads this member may see: their workspace, not deleted, and (for limited agents) only their own. */
export function leadScope(m: WorkspaceMembership): Prisma.LeadWhereInput {
  const where: Prisma.LeadWhereInput = { workspaceId: m.workspaceId, deletedAt: null };
  if (m.role === 'AGENT' && m.workspace.agentsSeeOwnLeadsOnly) where.ownerId = m.userId;
  // Trial over and unpaid: only the first few leads (see WorkspaceGuard).
  if (m.access === 'limited') where.id = { in: m.limitedLeadIds ?? [] };
  return where;
}

/** Turns list/board filters into a Prisma where clause (to be ANDed with leadScope). */
export function leadFilters(
  m: WorkspaceMembership,
  q: Partial<Pick<ListLeadsQuery, 'q' | 'pipelineId' | 'stageId' | 'ownerId' | 'source' | 'tagId' | 'minScore'>> &
    Partial<Pick<BoardQuery, 'q'>>,
): Prisma.LeadWhereInput {
  const and: Prisma.LeadWhereInput[] = [];

  if (q.q) {
    const term = q.q.trim();
    const or: Prisma.LeadWhereInput[] = [
      { firstName: { contains: term, mode: 'insensitive' } },
      { lastName: { contains: term, mode: 'insensitive' } },
      { email: { contains: term, mode: 'insensitive' } },
      { company: { contains: term, mode: 'insensitive' } },
    ];
    const digits = term.replace(/\D/g, '');
    if (digits.length >= 3) or.push({ phone: { contains: digits } });
    // "Priya Sharma" should match first + last name.
    const [first, ...rest] = term.split(/\s+/);
    if (first && rest.length > 0) {
      or.push({
        AND: [
          { firstName: { contains: first, mode: 'insensitive' } },
          { lastName: { contains: rest.join(' '), mode: 'insensitive' } },
        ],
      });
    }
    and.push({ OR: or });
  }
  if (q.pipelineId) and.push({ pipelineId: q.pipelineId });
  if (q.stageId) and.push({ stageId: q.stageId });
  if (q.ownerId === 'me') and.push({ ownerId: m.userId });
  else if (q.ownerId === 'none') and.push({ ownerId: null });
  else if (q.ownerId) and.push({ ownerId: q.ownerId });
  if (q.source) and.push({ source: q.source });
  if (q.tagId) and.push({ tags: { some: { tagId: q.tagId } } });
  if (q.minScore !== undefined) and.push({ score: { gte: q.minScore } });

  return and.length ? { AND: and } : {};
}

/** leadScope AND filters, in a shape the tenant guard recognises (workspaceId at the top). */
export function scopedLeadWhere(m: WorkspaceMembership, ...extra: Prisma.LeadWhereInput[]): Prisma.LeadWhereInput {
  return { ...leadScope(m), AND: extra.filter((e) => Object.keys(e).length > 0) };
}
