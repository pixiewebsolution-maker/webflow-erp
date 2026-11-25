// Books a meeting ~61 minutes ahead and waits for the "in 1 hour" reminder email.
import { readFileSync } from 'node:fs';
const BASE = 'http://localhost:4000/v1';
const LOG = process.argv[2];
const run = Date.now().toString(36);
let cookie = '';
let ws = '';
async function req(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json', cookie, ...(ws ? { 'x-workspace-id': ws } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  for (const c of res.headers.getSetCookie?.() ?? []) cookie = c.split(';')[0];
  const t = await res.text();
  return { status: res.status, data: t ? JSON.parse(t) : null };
}
const s = await req('POST', '/auth/signup', { name: 'Remi Owner', email: `rem-${run}@example.com`, password: 'correct-horse-1', workspaceName: 'Reminder Co' });
ws = s.data.workspaces[0].id;
const leadEmail = `remlead-${run}@example.com`;
const lead = (await req('POST', '/leads', { firstName: 'Rhea', email: leadEmail })).data;
const startAt = new Date(Date.now() + 61 * 60_000 + 20_000).toISOString();
const b = await req('POST', '/bookings', { leadId: lead.id, startAt, durationMin: 30, locationType: 'CUSTOM_LINK', location: 'https://zoom.us/j/123' });
console.log('booking', b.status, b.data.startAt);
const t0 = Date.now();
for (;;) {
  const hit = readFileSync(LOG, 'utf8').split('--- EMAIL to ').find((x) => x.startsWith(leadEmail) && x.includes('Reminder:'));
  if (hit) {
    console.log(`reminder arrived after ${Math.round((Date.now() - t0) / 1000)}s`);
    console.log(hit.split('\n').slice(0, 4).join('\n'));
    console.log(hit.includes('in 1 hour') && hit.includes('https://zoom.us/j/123') ? 'ALL PASSED' : 'FAIL: content');
    break;
  }
  if (Date.now() - t0 > 150_000) { console.log('FAIL: no reminder within 150s'); break; }
  await new Promise((r) => setTimeout(r, 2000));
}
