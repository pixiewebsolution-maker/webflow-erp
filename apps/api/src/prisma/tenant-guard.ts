import type { PrismaClient } from '@wtflo/db';

/** Models that hold one workspace's data. Queries on them must be scoped to a workspace. */
export const TENANT_MODELS = new Set([
  'Pipeline',
  'Stage',
  'Lead',
  'CustomField',
  'Tag',
  'Activity',
  'Task',
  'ScoringRule',
  'LeadImport',
  'AvailabilitySchedule',
  'DateOverride',
  'EventType',
  'Booking',
  'MetaConnection',
  'MetaPage',
  'MetaLeadForm',
  'Subscription',
  'Payment',
]);

const WHERE_OPERATIONS = new Set([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'delete',
  'deleteMany',
  'upsert',
]);

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null;
}

/** True when a `where` clause pins workspaceId (directly, via equals/in, or inside AND). */
export function whereHasWorkspace(where: unknown): boolean {
  if (!isObj(where)) return false;
  const ws = where.workspaceId;
  if (typeof ws === 'string') return true;
  if (isObj(ws) && (typeof ws.equals === 'string' || Array.isArray(ws.in))) return true;
  const and = where.AND;
  if (Array.isArray(and)) return and.some(whereHasWorkspace);
  if (isObj(and)) return whereHasWorkspace(and);
  return false;
}

function dataHasWorkspace(data: unknown): boolean {
  return isObj(data) && (typeof data.workspaceId === 'string' || isObj(data.workspace));
}

/** Throws if a query on a tenant model isn't scoped to a workspace. Exported for tests. */
export function assertTenantScoped(model: string | undefined, operation: string, args: unknown): void {
  if (!model || !TENANT_MODELS.has(model)) return;
  const a = isObj(args) ? args : {};
  const fail = (what: string) => {
    throw new Error(`Tenant guard: ${model}.${operation} must ${what}`);
  };

  if (WHERE_OPERATIONS.has(operation) && !whereHasWorkspace(a.where)) fail('filter by workspaceId');
  if (operation === 'create' && !dataHasWorkspace(a.data)) fail('set workspaceId');
  if (operation === 'upsert' && !dataHasWorkspace(a.create)) fail('set workspaceId in create');
  if (operation === 'createMany' || operation === 'createManyAndReturn') {
    const rows = Array.isArray(a.data) ? a.data : [a.data];
    if (!rows.every(dataHasWorkspace)) fail('set workspaceId on every row');
  }
}

/**
 * Wraps a Prisma client so every top-level query on a tenant model must name its workspace.
 * This is a safety net against a forgotten filter leaking one agency's data to another.
 * (Nested writes and raw SQL are not checked: keep those scoped by hand.)
 */
export function withTenantGuard(client: PrismaClient) {
  return client.$extends({
    name: 'tenant-guard',
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          assertTenantScoped(model, operation, args);
          return query(args);
        },
      },
    },
  });
}

export type TenantClient = ReturnType<typeof withTenantGuard>;
/** The client inside `tenant.$transaction(async (tx) => ...)`. */
export type TenantTx = Omit<TenantClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'>;
