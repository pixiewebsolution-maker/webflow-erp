import type { Prisma, PrismaClient, StageKind } from '@wtflo/db';

export interface DefaultStage {
  name: string;
  color: string;
  kind: StageKind;
  capiEventName: string | null;
}

/** The pipeline every new workspace starts with. CAPI events take effect once Meta is connected (Phase 4). */
export const DEFAULT_STAGES: DefaultStage[] = [
  { name: 'New', color: '#3b82f6', kind: 'OPEN', capiEventName: null },
  { name: 'Contacted', color: '#8b5cf6', kind: 'OPEN', capiEventName: null },
  { name: 'Qualified', color: '#f59e0b', kind: 'OPEN', capiEventName: 'QualifiedLead' },
  { name: 'Meeting booked', color: '#06b6d4', kind: 'OPEN', capiEventName: 'Schedule' },
  { name: 'Proposal', color: '#ec4899', kind: 'OPEN', capiEventName: null },
  { name: 'Won', color: '#10b981', kind: 'WON', capiEventName: 'Purchase' },
  { name: 'Lost', color: '#ef4444', kind: 'LOST', capiEventName: null },
];

type Db = PrismaClient | Prisma.TransactionClient;

/** Creates a pipeline with its stages. Callers must pass the workspace explicitly. */
export async function createPipelineWithStages(
  db: Db,
  workspaceId: string,
  input: { name: string; isDefault: boolean; position: number; stages: DefaultStage[] },
) {
  const pipeline = await db.pipeline.create({
    data: { workspaceId, name: input.name, isDefault: input.isDefault, position: input.position },
  });
  await db.stage.createMany({
    data: input.stages.map((s, i) => ({
      workspaceId,
      pipelineId: pipeline.id,
      name: s.name,
      color: s.color,
      kind: s.kind,
      capiEventName: s.capiEventName,
      position: i,
    })),
  });
  return pipeline;
}

/** Gives a workspace its default "Sales" pipeline if it has none (new and pre-Phase-1 workspaces). */
export async function ensureDefaultPipeline(db: Db, workspaceId: string): Promise<void> {
  const existing = await db.pipeline.count({ where: { workspaceId } });
  if (existing > 0) return;
  await createPipelineWithStages(db, workspaceId, {
    name: 'Sales',
    isDefault: true,
    position: 0,
    stages: DEFAULT_STAGES,
  });
}
