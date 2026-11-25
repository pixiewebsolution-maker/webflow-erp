// End-to-end smoke test against a running API + worker.
// Usage: node smoke.mjs <baseUrl> <workerLogFile>
import { readFileSync } from 'node:fs';

const BASE = process.argv[2] ?? 'http://localhost:4000/v1';
const WORKER_LOG = process.argv[3];
const run = Date.now().toString(36);
let failures = 0;

function jar() {
  let cookie = '';
  return {
    async req(method, path, body, headers = {}) {
      const res = await fetch(BASE + path, {
        method,
        headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers },
        body: body ? JSON.stringify(body) : undefined,
      });
      const set = res.headers.getSetCookie?.() ?? [];
      for (const c of set) {
        const [pair] = c.split(';');
        cookie = pair.endsWith('=') ? '' : pair;
      }
      const text = await res.text();
      let data;
      try { data = text ? JSON.parse(text) : null; } catch { data = text; }
      return { status: res.status, data, setCookie: set };
    },
  };
}

function check(name, cond, extra) {
  if (cond) console.log(`  ok   ${name}`);
  else { failures++; console.log(`  FAIL ${name}`, extra !== undefined ? JSON.stringify(extra) : ''); }
}

async function tokenFromEmail(to, pathPart) {
  for (let i = 0; i < 40; i++) {
    const log = readFileSync(WORKER_LOG, 'utf8');
    const blocks = log.split('--- EMAIL to ').filter((b) => b.startsWith(to));
    const last = blocks.at(-1);
    const m = last?.match(new RegExp(`${pathPart}[^\\s]*?([A-Za-z0-9_-]{30,})`));
    if (m) return m[1];
    await new Promise((r) => setTimeout(r, 250));
  }
  return null;
}

const owner = jar();
const agent = jar();
const ownerEmail = `owner-${run}@example.com`;
const agentEmail = `agent-${run}@example.com`;

console.log('health');
const h = await owner.req('GET', '/health');
check('health ok', h.status === 200 && h.data.db === 'ok' && h.data.redis === 'ok', h);

console.log('validation');
const bad = await owner.req('POST', '/auth/signup', { email: 'nope', password: '1' });
check('bad signup -> 400 with messages', bad.status === 400 && Array.isArray(bad.data.message), bad.data);

console.log('signup');
const s = await owner.req('POST', '/auth/signup', {
  name: 'Olivia Owner', email: ownerEmail, password: 'correct-horse-1', workspaceName: 'Acme Ads',
});
check('signup 201', s.status === 201, s.data);
check('session cookie httpOnly', s.setCookie.some((c) => c.startsWith('wtflo_session=') && /HttpOnly/i.test(c)), s.setCookie);
const wsId = s.data.workspaces?.[0]?.id;
check('owner of new workspace', s.data.workspaces?.[0]?.role === 'OWNER' && s.data.workspaces[0].slug.startsWith('acme-ads'), s.data);
check('email not yet verified', s.data.emailVerified === false);
const dup = await jar().req('POST', '/auth/signup', { name: 'X', email: ownerEmail, password: 'whatever-123', workspaceName: 'Dup' });
check('duplicate email -> 409', dup.status === 409, dup.data);

console.log('verify email');
const vtoken = await tokenFromEmail(ownerEmail, '/verify-email\\?token=');
check('verification email printed by worker', !!vtoken);
if (vtoken) {
  const v = await owner.req('POST', '/auth/verify-email', { token: vtoken });
  check('verify 204', v.status === 204, v.data);
  const again = await owner.req('POST', '/auth/verify-email', { token: vtoken });
  check('token single-use', again.status === 400, again.data);
  const me = await owner.req('GET', '/me');
  check('me shows verified', me.data.emailVerified === true, me.data);
}

console.log('workspace');
const W = { 'x-workspace-id': wsId };
const noHeader = await owner.req('GET', '/workspace');
check('missing header -> 400', noHeader.status === 400);
const w = await owner.req('GET', '/workspace', null, W);
check('get workspace', w.status === 200 && w.data.name === 'Acme Ads', w.data);
const wu = await owner.req('PATCH', '/workspace', { timezone: 'Asia/Kolkata', currency: 'inr' }, W);
check('update workspace', wu.status === 200 && wu.data.currency === 'INR' && wu.data.timezone === 'Asia/Kolkata', wu.data);

console.log('invite + accept');
const inv = await owner.req('POST', '/invitations', { email: agentEmail }, W);
check('invite 201 as AGENT', inv.status === 201 && inv.data.role === 'AGENT', inv.data);
const pend = await owner.req('GET', '/invitations', null, W);
check('pending list has it', pend.data.length === 1);
const itoken = await tokenFromEmail(agentEmail, '/invite/');
check('invite email printed by worker', !!itoken);
const look = await agent.req('GET', `/invitations/lookup/${itoken}`);
check('lookup', look.status === 200 && look.data.workspaceName === 'Acme Ads' && look.data.hasAccount === false, look.data);
const acc0 = await agent.req('POST', '/invitations/accept', { token: itoken });
check('accept without name/password -> 400', acc0.status === 400, acc0.data);
const acc = await agent.req('POST', '/invitations/accept', { token: itoken, name: 'Alex Agent', password: 'agent-pass-123' });
check('accept creates account + signs in', acc.status === 200 && acc.data.workspaceId === wsId, acc.data);
const ame = await agent.req('GET', '/me');
check('agent is AGENT and verified', ame.data.workspaces?.[0]?.role === 'AGENT' && ame.data.emailVerified === true, ame.data);
const reuse = await jar().req('POST', '/invitations/accept', { token: itoken, name: 'X', password: 'xxxxxxxxx' });
check('invite single-use', reuse.status === 404, reuse.data);

console.log('roles');
const agentPatch = await agent.req('PATCH', '/workspace', { name: 'Hacked' }, W);
check('agent cannot edit workspace -> 403', agentPatch.status === 403);
const agentInvite = await agent.req('POST', '/invitations', { email: 'x@example.com' }, W);
check('agent cannot invite -> 403', agentInvite.status === 403);
const members = await owner.req('GET', '/members', null, W);
check('2 members', members.data.length === 2, members.data);
const agentMember = members.data.find((m) => m.email === agentEmail);
const ownerMember = members.data.find((m) => m.email === ownerEmail);
const promote = await owner.req('PATCH', `/members/${agentMember.id}`, { role: 'ADMIN' }, W);
check('promote to ADMIN', promote.status === 204, promote.data);
const demoteOwner = await agent.req('PATCH', `/members/${ownerMember.id}`, { role: 'AGENT' }, W);
check("admin can't change owner -> 403", demoteOwner.status === 403);
const agentPatch2 = await agent.req('PATCH', '/workspace', { name: 'Acme Ads Co' }, W);
check('admin can edit workspace', agentPatch2.status === 200);
const otherWs = await jar().req('GET', '/workspace', null, W);
check('signed-out -> 401', otherWs.status === 401);

console.log('second workspace isolation');
const ws2 = await agent.req('POST', '/workspaces', { name: 'Agent Side Biz' });
check('create 2nd workspace', ws2.status === 201, ws2.data);
const peek = await owner.req('GET', '/workspace', null, { 'x-workspace-id': ws2.data.id });
check("owner can't read someone else's workspace -> 403", peek.status === 403);

console.log('logout / login');
const lo = await owner.req('POST', '/auth/logout');
check('logout 204', lo.status === 204);
const after = await owner.req('GET', '/me');
check('after logout -> 401', after.status === 401);
const wrong = await owner.req('POST', '/auth/login', { email: ownerEmail, password: 'wrong-password' });
check('wrong password -> 401', wrong.status === 401 && wrong.data.message === 'Wrong email or password', wrong.data);
const unknown = await owner.req('POST', '/auth/login', { email: `nobody-${run}@example.com`, password: 'whatever' });
check('unknown email same message', unknown.status === 401 && unknown.data.message === 'Wrong email or password');
const li = await owner.req('POST', '/auth/login', { email: ownerEmail.toUpperCase(), password: 'correct-horse-1' });
check('login (case-insensitive email)', li.status === 200 && li.data.email === ownerEmail, li.data);

console.log('password reset');
const fp = await jar().req('POST', '/auth/forgot-password', { email: ownerEmail });
check('forgot 204', fp.status === 204);
const fpUnknown = await jar().req('POST', '/auth/forgot-password', { email: `nobody-${run}@example.com` });
check('forgot unknown also 204', fpUnknown.status === 204);
const rtoken = await tokenFromEmail(ownerEmail, '/reset-password\\?token=');
check('reset email printed by worker', !!rtoken);
const rp = await jar().req('POST', '/auth/reset-password', { token: rtoken, password: 'brand-new-pass-9' });
check('reset 204', rp.status === 204, rp.data);
const stale = await owner.req('GET', '/me');
check('old sessions signed out after reset', stale.status === 401);
const li2 = await owner.req('POST', '/auth/login', { email: ownerEmail, password: 'brand-new-pass-9' });
check('login with new password', li2.status === 200);

console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
process.exit(failures ? 1 : 0);
