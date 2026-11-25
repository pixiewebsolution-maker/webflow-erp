import { assertTenantScoped, whereHasWorkspace } from './tenant-guard.js';

describe('tenant guard', () => {
  it('accepts scoped queries', () => {
    expect(() => assertTenantScoped('Lead', 'findMany', { where: { workspaceId: 'w1' } })).not.toThrow();
    expect(() =>
      assertTenantScoped('Lead', 'findFirst', { where: { AND: [{ workspaceId: 'w1' }, { email: 'a@b.c' }] } }),
    ).not.toThrow();
    expect(() => assertTenantScoped('Lead', 'create', { data: { workspaceId: 'w1' } })).not.toThrow();
    expect(() => assertTenantScoped('Tag', 'createMany', { data: [{ workspaceId: 'w1' }, { workspaceId: 'w1' }] })).not.toThrow();
  });

  it('rejects unscoped queries on tenant models', () => {
    expect(() => assertTenantScoped('Lead', 'findMany', { where: { email: 'a@b.c' } })).toThrow(/workspaceId/);
    expect(() => assertTenantScoped('Lead', 'findUnique', { where: { id: 'l1' } })).toThrow();
    expect(() => assertTenantScoped('Stage', 'updateMany', { data: {} })).toThrow();
    expect(() => assertTenantScoped('Tag', 'create', { data: { name: 'x' } })).toThrow();
    expect(() => assertTenantScoped('Tag', 'createMany', { data: [{ workspaceId: 'w1' }, { name: 'x' }] })).toThrow();
  });

  it('ignores non-tenant models', () => {
    expect(() => assertTenantScoped('User', 'findMany', {})).not.toThrow();
  });

  it('detects workspace filters', () => {
    expect(whereHasWorkspace({ workspaceId: { equals: 'w1' } })).toBe(true);
    expect(whereHasWorkspace({ OR: [{ workspaceId: 'w1' }] })).toBe(false);
  });
});
