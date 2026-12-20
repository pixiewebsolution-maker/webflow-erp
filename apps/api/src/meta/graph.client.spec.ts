import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import { GraphClient, GraphError } from './graph.client.js';

const env = { META_GRAPH_URL: 'https://graph.test', META_GRAPH_VERSION: 'v24.0', META_APP_SECRET: 'secret' } as Env;
const lead = { id: 'L1', created_time: '2026-12-20T00:00:00+0000', field_data: [], form_id: 'F1' };

/** Answers each call in turn and returns the `fields` every call asked for. */
function mockGraph(...replies: { status: number; body: unknown }[]) {
  const asked: string[] = [];
  vi.stubGlobal('fetch', (url: URL) => {
    asked.push(url.searchParams.get('fields') ?? '');
    const r = replies[asked.length - 1];
    if (!r) throw new Error('Unexpected extra call');
    return Promise.resolve(new Response(JSON.stringify(r.body), { status: r.status }));
  });
  return asked;
}
const refuse = (code: number, status = 400) => ({ status, body: { error: { message: `error ${code}`, code } } });

describe('GraphClient.lead', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads the lead with its ad ids in one call when Meta allows it', async () => {
    const asked = mockGraph({ status: 200, body: { ...lead, ad_id: 'AD1' } });
    expect((await new GraphClient(env).lead('L1', 't')).ad_id).toBe('AD1');
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('ad_id');
  });

  it.each([10, 100, 200, 273])('still reads the lead without ad ids when Meta refuses them (code %i)', async (code) => {
    const asked = mockGraph(refuse(code), { status: 200, body: lead });
    expect(await new GraphClient(env).lead('L1', 't')).toEqual(lead);
    expect(asked[1]).toContain('field_data');
    expect(asked[1]).not.toMatch(/ad_id|adset_id|campaign_id/);
  });

  it('reports the error when the lead itself is refused', async () => {
    mockGraph(refuse(100), refuse(200, 403));
    await expect(new GraphClient(env).lead('L1', 't')).rejects.toMatchObject({ code: 200, isAuth: true });
  });

  it.each([190, 4])('does not ask twice for an expired token or a rate limit (code %i)', async (code) => {
    const asked = mockGraph(refuse(code));
    await expect(new GraphClient(env).lead('L1', 't')).rejects.toBeInstanceOf(GraphError);
    expect(asked).toHaveLength(1);
  });
});
