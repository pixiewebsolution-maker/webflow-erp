// Phase 3 end-to-end test against the fake Graph API.
// Usage: node smoke-meta.mjs <apiBase> <workerLog> <fakeGraphBase> <appSecret> <verifyToken>
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';

const BASE = process.argv[2] ?? 'http://localhost:4000/v1';
const WORKER_LOG = process.argv[3];
const FAKE = process.argv[4] ?? 'http://localhost:4900';
const SECRET = process.argv[5] ?? 'test-secret';
const VERIFY = process.argv[6] ?? 'verify-me';
const run = Date.now().toString(36);
let failures = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function client() {
  let cookie = '';
  let ws = null;
  const req = async (method, path, body, opts = {}) => {
    const res = await fetch(BASE + path, {
      method,
      redirect: 'manual',
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(cookie ? { cookie } : {}),
        ...(ws && !opts.noWs ? { 'x-workspace-id': ws } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [pair] = c.split(';');
      cookie = pair.endsWith('=') ? '' : pair;
    }
    const text = await res.text();
    let data;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { status: res.status, data, location: res.headers.get('location') };
  };
  return { req, setWs: (id) => (ws = id) };
}
function check(name, cond, extra) {
  if (cond) console.log(`  ok   ${name}`);
  else { failures++; console.log(`  FAIL ${name}`, extra !== undefined ? JSON.stringify(extra).slice(0, 600) : ''); }
}
async function until(fn, ms = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const v = await fn(); if (v) return v; await sleep(300); }
  return null;
}
const fake = async (path, body) => (await fetch(FAKE + path, body ? { method: 'POST', body: JSON.stringify(body) } : {})).json();
const addLead = (id, formId, pageId, field_data) => fake('/__admin/lead', { id, form_id: formId, pageId, field_data, ad_id: 'AD9', adset_id: 'AS9', campaign_id: 'C9', platform: 'ig', is_organic: false });
async function webhook(leadId, pageId = 'P1', formId = 'F1', secret = SECRET) {
  const body = JSON.stringify({ object: 'page', entry: [{ id: pageId, time: Math.floor(Date.now() / 1000), changes: [{ field: 'leadgen', value: { leadgen_id: leadId, page_id: pageId, form_id: formId, created_time: Math.floor(Date.now() / 1000) } }] }] });
  const sig = 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
  const res = await fetch(`${BASE}/webhooks/meta`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': sig }, body });
  return res.status;
}
async function connect(c, code) {
  const r = await c.req('GET', '/integrations/meta/connect');
  const state = new URL(r.data.url).searchParams.get('state');
  return { url: r.data.url, cb: await c.req('GET', `/integrations/meta/callback?code=${code}&state=${encodeURIComponent(state)}`, undefined, { noWs: true }) };
}
const leadsByEmail = async (c, email) => (await c.req('GET', `/leads?q=${encodeURIComponent(email)}`)).data;

// ---------------------------------------------------------------- setup
const owner = client();
const ownerEmail = `p3-owner-${run}@example.com`;
const s = await owner.req('POST', '/auth/signup', { name: 'Olivia Owner', email: ownerEmail, password: 'correct-horse-1', workspaceName: `Meta Co ${run}` });
owner.setWs(s.data.workspaces[0].id);
await owner.req('PATCH', '/workspace', { country: 'IN' });

console.log('connect Facebook');
const st0 = await owner.req('GET', '/integrations/meta');
check('status: available, not connected', st0.data.available === true && st0.data.connected === false, st0.data);
const { url, cb } = await connect(owner, 'good-code');
const u = new URL(url);
check('login URL: Facebook dialog with app id + lead permissions', u.hostname === 'www.facebook.com' && u.searchParams.get('client_id') === 'test-app' && u.searchParams.get('scope').includes('leads_retrieval') && u.searchParams.get('redirect_uri').endsWith('/api/v1/integrations/meta/callback'), url);
check('callback redirects back connected', cb.status === 302 && cb.location.includes('meta=connected'), cb);
const st1 = (await owner.req('GET', '/integrations/meta')).data;
check('connected as Test Admin with both Pages (paging followed)', st1.connected && st1.fbUserName === 'Test Admin' && st1.pages.length === 2 && st1.status === 'OK', st1);
check('token expiry ~60 days stored', Date.parse(st1.tokenExpiresAt) > Date.now() + 50 * 86400000);
const autoState = await fake('/__admin/state');
check(
  'one click: every Page switched on and subscribed on Meta, forms loaded',
  st1.pages.every((p) => p.subscribed) && autoState.subscribed.P1 === true && autoState.subscribed.P2 === true && st1.pages.find((p) => p.pageId === 'P1').forms.length > 0,
  { pages: st1.pages.map((p) => [p.pageId, p.subscribed, p.forms.length]), subscribed: autoState.subscribed },
);
const badState = await owner.req('GET', '/integrations/meta/callback?code=good-code&state=forged.sig', undefined, { noWs: true });
check('forged state rejected', badState.status === 302 && badState.location.includes('meta=error'), badState.location);
const denied = await owner.req('GET', '/integrations/meta/callback?error_reason=user_denied&error_description=Permissions+error', undefined, { noWs: true });
check('user cancelling login handled', denied.location?.includes('cancelled'), denied.location);
const fakeState = await fake('/__admin/state');
check('every Graph call carried a valid appsecret_proof', fakeState.proofFailures === 0, fakeState);

console.log('pages, forms, mapping');
const p1 = st1.pages.find((p) => p.pageId === 'P1');
const sub = await owner.req('PATCH', `/integrations/meta/pages/${p1.id}`, { subscribed: true });
check('subscribe page', sub.status === 200 && sub.data.pages.find((p) => p.pageId === 'P1').subscribed, sub.data);
check('Meta side subscribed to leadgen', (await fake('/__admin/state')).subscribed.P1 === true);
const form = sub.data.pages.find((p) => p.pageId === 'P1').forms[0];
check('form synced, active, standard fields auto-mapped', form?.name === 'Free Consultation' && form.active && form.fieldMapping.full_name === 'fullName' && form.fieldMapping.email === 'email' && form.fieldMapping.phone_number === 'phone' && form.fieldMapping.monthly_budget === 'ignore', form);
await owner.req('POST', '/custom-fields', { label: 'Budget', type: 'TEXT' });
const pipeline = (await owner.req('GET', '/pipelines')).data[0];
const qualified = pipeline.stages.find((x) => x.name === 'Qualified');
const upd = await owner.req('PATCH', `/integrations/meta/forms/${form.id}`, { fieldMapping: { monthly_budget: 'custom:budget' }, stageId: qualified.id });
check('map custom question + choose stage', upd.status === 200 && upd.data.fieldMapping.monthly_budget === 'custom:budget' && upd.data.stageId === qualified.id && upd.data.pipelineId === pipeline.id, upd.data);
const badMap = await owner.req('PATCH', `/integrations/meta/forms/${form.id}`, { fieldMapping: { monthly_budget: 'custom:nope' } });
check('mapping to a missing custom field -> 400', badMap.status === 400);

console.log('webhook verification');
const v1 = await fetch(`${BASE}/webhooks/meta?hub.mode=subscribe&hub.verify_token=${VERIFY}&hub.challenge=12345`);
check('verify handshake echoes challenge', v1.status === 200 && (await v1.text()) === '12345');
const v2 = await fetch(`${BASE}/webhooks/meta?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=1`);
check('wrong verify token -> 403', v2.status === 403);

console.log('lead via webhook');
const email1 = `meta-lead-${run}@example.com`;
await addLead(`L1-${run}`, 'F1', 'P1', [
  { name: 'full_name', values: ['Ishaan Verma'] },
  { name: 'email', values: [email1] },
  { name: 'phone_number', values: ['9811122233'] },
  { name: 'monthly_budget', values: ['₹1–2 lakh'] },
]);
check('signed webhook accepted (200)', (await webhook(`L1-${run}`)) === 200);
check('bad signature rejected (401)', (await webhook(`L1-${run}`, 'P1', 'F1', 'wrong-secret')) === 401);
const lead1 = await until(async () => (await leadsByEmail(owner, email1)).items?.[0]);
check('lead created from Meta', !!lead1 && lead1.source === 'META' && lead1.name === 'Ishaan Verma' && lead1.phone === '+919811122233' && lead1.stageId === qualified.id, lead1);
const d1 = lead1 && (await owner.req('GET', `/leads/${lead1.id}`)).data;
check('custom field + Meta attribution saved', d1?.customFields?.budget === '₹1–2 lakh' && d1.metaLeadId === `L1-${run}` && d1.metaCampaignId === 'C9' && d1.metaAdId === 'AD9', d1);
const tl1 = lead1 && (await owner.req('GET', `/leads/${lead1.id}/activities`)).data;
const created = tl1?.find((a) => a.type === 'LEAD_CREATED');
check('timeline has form name and every answer', created?.payload?.formName === 'Free Consultation' && created.payload.answers?.length === 4 && created.payload.answers.some((a) => a.label === 'Monthly budget?'), created?.payload);
const mail = await until(() => readFileSync(WORKER_LOG, 'utf8').split('--- EMAIL to ').find((b) => b.startsWith(ownerEmail) && b.includes('New lead: Ishaan Verma')));
check('admin emailed about the new lead with answers', !!mail && mail.includes('Monthly budget?: ₹1–2 lakh') && mail.includes('/app/leads/'), mail?.slice(0, 300));

console.log('no duplicates');
await webhook(`L1-${run}`);
await webhook(`L1-${run}`);
await sleep(2500);
check('repeated webhooks do not duplicate', (await leadsByEmail(owner, email1)).total === 1);

console.log('missed webhook -> backfill catches it');
const email2 = `meta-missed-${run}@example.com`;
await addLead(`L2-${run}`, 'F1', 'P1', [{ name: 'full_name', values: ['Missed Person'] }, { name: 'email', values: [email2] }]);
const bf = await owner.req('POST', `/integrations/meta/forms/${form.id}/backfill`, { days: 7 });
check('backfill queued', bf.status === 202);
const lead2 = await until(async () => (await leadsByEmail(owner, email2)).items?.[0]);
check('missed lead imported by backfill', !!lead2 && lead2.source === 'META');
check('backfill did not re-import the first lead', (await leadsByEmail(owner, email1)).total === 1);

console.log('merge into existing lead');
const email3 = `existing-${run}@example.com`;
const manual = (await owner.req('POST', '/leads', { firstName: 'Kavya', email: email3 })).data;
await addLead(`L3-${run}`, 'F1', 'P1', [{ name: 'full_name', values: ['Kavya Nair'] }, { name: 'email', values: [email3] }, { name: 'phone_number', values: ['9822233344'] }]);
await webhook(`L3-${run}`);
const merged = await until(async () => {
  const d = (await owner.req('GET', `/leads/${manual.id}`)).data;
  return d.metaLeadId ? d : null;
});
check('existing lead got Meta id + missing phone, no duplicate', merged?.phone === '+919822233344' && (await leadsByEmail(owner, email3)).total === 1, merged);
const tl3 = (await owner.req('GET', `/leads/${manual.id}/activities`)).data;
check('timeline: submitted again via Meta, with answers', tl3.some((a) => a.type === 'DUPLICATE_SUBMISSION' && a.payload.source === 'META' && a.payload.answers?.length === 3));

console.log('inactive form and bad data');
await owner.req('PATCH', `/integrations/meta/forms/${form.id}`, { active: false });
const email4 = `inactive-${run}@example.com`;
await addLead(`L4-${run}`, 'F1', 'P1', [{ name: 'email', values: [email4] }]);
await webhook(`L4-${run}`);
await sleep(2500);
check('form turned off: lead not imported', (await leadsByEmail(owner, email4)).total === 0);
await owner.req('PATCH', `/integrations/meta/forms/${form.id}`, { active: true });
await addLead(`L5-${run}`, 'F1', 'P1', [{ name: 'monthly_budget', values: ['small'] }]);
await webhook(`L5-${run}`);
await sleep(2500);
const st2 = (await owner.req('GET', '/integrations/meta')).data;
check('lead without contact details skipped safely, connection still OK', st2.status === 'OK');

console.log('same Page in two workspaces');
const owner2 = client();
const s2 = await owner2.req('POST', '/auth/signup', { name: 'Second Agency', email: `p3-owner2-${run}@example.com`, password: 'correct-horse-1', workspaceName: `Meta Two ${run}` });
owner2.setWs(s2.data.workspaces[0].id);
await connect(owner2, 'good-code-2');
const w2p1 = (await owner2.req('GET', '/integrations/meta')).data.pages.find((p) => p.pageId === 'P1');
await owner2.req('PATCH', `/integrations/meta/pages/${w2p1.id}`, { subscribed: true });
const email6 = `shared-${run}@example.com`;
await addLead(`L6-${run}`, 'F1', 'P1', [{ name: 'full_name', values: ['Shared Lead'] }, { name: 'email', values: [email6] }]);
await webhook(`L6-${run}`);
const inBoth = await until(async () => (await leadsByEmail(owner, email6)).total === 1 && (await leadsByEmail(owner2, email6)).total === 1);
check('one webhook -> lead in both workspaces using the Page', !!inBoth);
await owner2.req('DELETE', '/integrations/meta');
check('disconnecting one workspace keeps the Page subscribed for the other', (await fake('/__admin/state')).subscribed.P1 === true);
const isolated = await owner2.req('GET', `/integrations/meta`);
check('second workspace now disconnected', isolated.data.connected === false);

console.log('expired token');
await fake('/__admin/fail-tokens', { fail: true });
const sync = await owner.req('POST', '/integrations/meta/sync');
const st3 = (await owner.req('GET', '/integrations/meta')).data;
check('expired Facebook token -> 400 + status ERROR with reconnect message', sync.status === 400 && st3.status === 'ERROR' && /Reconnect/i.test(st3.lastError ?? ''), st3);
await fake('/__admin/fail-tokens', { fail: false });

console.log('Meta data deletion callback');
const payload = Buffer.from(JSON.stringify({ algorithm: 'HMAC-SHA256', user_id: 'fbuser1', issued_at: Math.floor(Date.now() / 1000) })).toString('base64url');
const sig = createHmac('sha256', SECRET).update(payload).digest('base64url');
const del = await fetch(`${BASE}/webhooks/meta/data-deletion`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `signed_request=${sig}.${payload}` });
const delBody = await del.json();
check('data deletion returns status URL + confirmation code', del.status === 200 && delBody.confirmation_code && delBody.url.includes('/data-deletion?code='), delBody);
check('Facebook data removed for that user', (await owner.req('GET', '/integrations/meta')).data.connected === false);
const badDel = await fetch(`${BASE}/webhooks/meta/data-deletion`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `signed_request=bad.${payload}` });
check('forged deletion request rejected', badDel.status === 401);
check('leads stay after disconnect', (await leadsByEmail(owner, email1)).total === 1);

console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
process.exit(failures ? 1 : 0);
