// Phase 1 end-to-end test: pipelines, leads, board, scoring, import, export, visibility, isolation.
// Usage: node smoke-leads.mjs <baseUrl> <workerLogFile>
import { readFileSync } from 'node:fs';

const BASE = process.argv[2] ?? 'http://localhost:4000/v1';
const WORKER_LOG = process.argv[3];
const run = Date.now().toString(36);
let failures = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function client() {
  let cookie = '';
  let ws = null;
  const req = async (method, path, body, extraHeaders = {}) => {
    const res = await fetch(BASE + path, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(cookie ? { cookie } : {}),
        ...(ws ? { 'x-workspace-id': ws } : {}),
        ...extraHeaders,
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
    return { status: res.status, data, headers: res.headers };
  };
  return { req, setWs: (id) => (ws = id), get ws() { return ws; } };
}

function check(name, cond, extra) {
  if (cond) console.log(`  ok   ${name}`);
  else { failures++; console.log(`  FAIL ${name}`, extra !== undefined ? JSON.stringify(extra).slice(0, 500) : ''); }
}

async function inviteToken(email) {
  for (let i = 0; i < 40; i++) {
    const log = readFileSync(WORKER_LOG, 'utf8');
    const block = log.split('--- EMAIL to ').filter((b) => b.startsWith(email)).at(-1);
    const m = block?.match(/\/invite\/([A-Za-z0-9_-]{30,})/);
    if (m) return m[1];
    await sleep(250);
  }
  return null;
}

// ---------------------------------------------------------------- setup
const owner = client();
const s = await owner.req('POST', '/auth/signup', {
  name: 'Olivia Owner', email: `p1-owner-${run}@example.com`, password: 'correct-horse-1', workspaceName: 'Leads Co',
});
owner.setWs(s.data.workspaces[0].id);
await owner.req('PATCH', '/workspace', { country: 'IN' });

console.log('default pipeline');
const pl = await owner.req('GET', '/pipelines');
check('new workspace has default Sales pipeline', pl.status === 200 && pl.data.length === 1 && pl.data[0].isDefault && pl.data[0].stages.length === 7, pl.data);
const pipeline = pl.data[0];
const st = Object.fromEntries(pipeline.stages.map((x) => [x.name, x]));
check('Won stage is WON kind with CAPI event', st['Won'].kind === 'WON' && st['Won'].capiEventName === 'Purchase');

console.log('custom fields, tags, scoring');
const cf = await owner.req('POST', '/custom-fields', { label: 'Budget', type: 'NUMBER' });
check('create number field', cf.status === 201 && cf.data.key === 'budget', cf.data);
const cf2 = await owner.req('POST', '/custom-fields', { label: 'Plan', type: 'SELECT', options: ['Basic', 'Pro'] });
check('create dropdown field', cf2.status === 201 && cf2.data.options.length === 2);
const badCf = await owner.req('POST', '/custom-fields', { label: 'X', type: 'SELECT', options: [] });
check('dropdown needs options -> 400', badCf.status === 400);
const hot = (await owner.req('POST', '/tags', { name: 'Hot' })).data;
const dupTag = await owner.req('POST', '/tags', { name: 'Hot' });
check('duplicate tag -> 409', dupTag.status === 409);
await owner.req('POST', '/scoring-rules', { name: 'Has phone', field: 'phone', operator: 'IS_SET', points: 10 });
await owner.req('POST', '/scoring-rules', { name: 'Big budget', field: 'custom:budget', operator: 'GT', value: '50000', points: 25 });

console.log('create leads');
const l1 = await owner.req('POST', '/leads', {
  firstName: 'Priya', lastName: 'Sharma', email: 'Priya.S@Example.com', phone: '98123 45678', company: 'Acme',
  value: 120000, customFields: { budget: '75,000', plan: 'pro', unknown: 'x' }, tagIds: [hot.id],
});
check('create lead 201', l1.status === 201, l1.data);
check('phone normalized with workspace country', l1.data.phone === '+919812345678', l1.data.phone);
check('email lower-cased', l1.data.email === 'priya.s@example.com');
check('custom fields converted, unknown dropped', l1.data.customFields.budget === 75000 && l1.data.customFields.plan === 'Pro' && !('unknown' in l1.data.customFields), l1.data.customFields);
check('scored 35 (phone + big budget)', l1.data.score === 35, l1.data.score);
check('placed in first stage (New)', l1.data.stageId === st['New'].id);
check('tag attached', l1.data.tags[0]?.name === 'Hot');

const dup = await owner.req('POST', '/leads', { firstName: 'Someone', phone: '+91 98123-45678' });
check('duplicate phone -> 409 with duplicateOf', dup.status === 409 && dup.data.duplicateOf?.id === l1.data.id, dup.data);
const noName = await owner.req('POST', '/leads', { company: 'Only company' });
check('lead needs name/email/phone -> 400', noName.status === 400);
const badPhone = await owner.req('POST', '/leads', { firstName: 'X', phone: '12' });
check('bad phone -> 400', badPhone.status === 400, badPhone.data);
const badSelect = await owner.req('POST', '/leads', { firstName: 'X', customFields: { plan: 'Enterprise' } });
check('bad dropdown value -> 400', badSelect.status === 400, badSelect.data);

const l2 = (await owner.req('POST', '/leads', { firstName: 'Rahul', email: 'rahul@example.com' })).data;
const l3 = (await owner.req('POST', '/leads', { firstName: 'Meera', email: 'meera@example.com', stageId: st['Contacted'].id })).data;

console.log('board + move');
let board = (await owner.req('GET', `/pipelines/${pipeline.id}/board`)).data;
const newCol = board.columns.find((c) => c.stage.id === st['New'].id);
check('board New column: 2 leads, newest first', newCol.total === 2 && newCol.leads[0].id === l2.id && newCol.leads[1].id === l1.data.id, newCol.leads.map((l) => l.name));
check('column total value', newCol.totalValue === 120000, newCol.totalValue);

// Move Priya above Rahul (to top of New)
const mv1 = await owner.req('POST', `/leads/${l1.data.id}/move`, { stageId: st['New'].id, aboveLeadId: null, belowLeadId: l2.id });
check('reorder within column', mv1.status === 200);
board = (await owner.req('GET', `/pipelines/${pipeline.id}/board`)).data;
check('Priya now first in New', board.columns.find((c) => c.stage.id === st['New'].id).leads[0].id === l1.data.id);

// Move Rahul into Contacted below Meera
const mv2 = await owner.req('POST', `/leads/${l2.id}/move`, { stageId: st['Contacted'].id, aboveLeadId: l3.id, belowLeadId: null });
board = (await owner.req('GET', `/pipelines/${pipeline.id}/board`)).data;
const contacted = board.columns.find((c) => c.stage.id === st['Contacted'].id);
check('moved across columns, placed below Meera', mv2.status === 200 && contacted.leads.map((l) => l.id).join() === [l3.id, l2.id].join(), contacted.leads.map((l) => l.name));

// Move to Won
await owner.req('POST', `/leads/${l2.id}/move`, { stageId: st['Won'].id });
const won = (await owner.req('GET', `/leads/${l2.id}`)).data;
check('won lead has wonAt', !!won.wonAt && won.stageId === st['Won'].id);
// Added straight into Won / Lost (the + on that column) counts as won / lost from now.
const directWon = (await owner.req('POST', '/leads', { firstName: 'Direct', email: `direct-won-${run}@example.com`, stageId: st['Won'].id })).data;
check('lead created in Won has wonAt', !!directWon.wonAt && !directWon.lostAt, directWon);
const directLost = (await owner.req('POST', '/leads', { firstName: 'Direct', email: `direct-lost-${run}@example.com`, stageId: st['Lost'].id })).data;
check('lead created in Lost has lostAt', !!directLost.lostAt && !directLost.wonAt, directLost);
await owner.req('DELETE', `/leads/${directWon.id}`);
await owner.req('DELETE', `/leads/${directLost.id}`);
const acts = (await owner.req('GET', `/leads/${l2.id}/activities`)).data;
check('timeline has stage changes', acts.filter((a) => a.type === 'STAGE_CHANGED').length === 2 && acts.at(-1).type === 'LEAD_CREATED', acts.map((a) => a.type));

// Many drops between the same two cards -> renumber kicks in, order stays correct
for (let i = 0; i < 60; i++) {
  await owner.req('POST', `/leads/${l3.id}/move`, { stageId: st['New'].id, aboveLeadId: l1.data.id, belowLeadId: null });
  await owner.req('POST', `/leads/${l1.data.id}/move`, { stageId: st['New'].id, aboveLeadId: null, belowLeadId: l3.id });
}
board = (await owner.req('GET', `/pipelines/${pipeline.id}/board`)).data;
check('order survives 120 moves', board.columns.find((c) => c.stage.id === st['New'].id).leads.map((l) => l.id).join() === [l1.data.id, l3.id].join());

console.log('update, notes, tags, tasks');
const up = await owner.req('PATCH', `/leads/${l3.id}`, { phone: '+44 7911 123456', customFields: { budget: 90000 } });
check('update lead + rescore', up.status === 200 && up.data.phone === '+447911123456' && up.data.score === 35, up.data);
const note = await owner.req('POST', `/leads/${l3.id}/notes`, { body: 'Called, wants a proposal' });
check('add note', note.status === 201 && note.data.type === 'NOTE');
const tags = await owner.req('PUT', `/leads/${l3.id}/tags`, { tagIds: [hot.id] });
check('set tags', tags.status === 200 && tags.data.tags.length === 1);
const task = await owner.req('POST', '/tasks', { title: 'Send proposal', leadId: l3.id, dueAt: new Date(Date.now() + 86400000).toISOString() });
check('create task (assigned to me)', task.status === 201 && task.data.assignee?.name === 'Olivia Owner' && task.data.lead?.name === 'Meera', task.data);
const myTasks = await owner.req('GET', '/tasks?scope=mine&status=open');
check('my open tasks', myTasks.data.length === 1);
const done = await owner.req('PATCH', `/tasks/${task.data.id}`, { completed: true });
check('complete task', done.status === 200 && !!done.data.completedAt);
const tl = (await owner.req('GET', `/leads/${l3.id}/activities`)).data.map((a) => a.type);
check('timeline: note, tags, task created/completed, updated', ['NOTE', 'TAGS_CHANGED', 'TASK_CREATED', 'TASK_COMPLETED', 'UPDATED'].every((t) => tl.includes(t)), tl);

console.log('list, search, filters');
const search = await owner.req('GET', '/leads?q=priya sharma');
check('search by full name', search.data.total === 1 && search.data.items[0].id === l1.data.id, search.data.total);
const byPhone = await owner.req('GET', '/leads?q=98123');
check('search by phone digits', byPhone.data.total === 1);
const byTag = await owner.req('GET', `/leads?tagId=${hot.id}`);
check('filter by tag', byTag.data.total === 2);
const byScore = await owner.req('GET', '/leads?minScore=30&sort=score&order=desc');
check('filter by min score', byScore.data.total === 2);

console.log('scoring rule change -> background rescore');
await owner.req('POST', '/scoring-rules', { name: 'Tagged hot', field: 'tag', operator: 'EQUALS', value: 'hot', points: 5 });
let rescored = false;
for (let i = 0; i < 40 && !rescored; i++) {
  await sleep(250);
  rescored = (await owner.req('GET', `/leads/${l1.data.id}`)).data.score === 40;
}
check('worker rescored existing leads', rescored);

console.log('CSV import');
const imp = await owner.req('POST', '/leads/import', {
  fileName: 'leads.csv', pipelineId: pipeline.id, stageId: st['New'].id,
  rows: [
    { fullName: 'Arjun Mehta', email: 'arjun@example.com', phone: '9900011122', tags: 'Webinar, Hot', 'custom:budget': '60000' },
    { firstName: 'Priya', email: 'priya.s@example.com', company: 'Ignored (already set)' }, // duplicate -> merge
    { company: 'No contact info' }, // fails
    { fullName: 'Sana Khan', phone: '+971 50 123 4567', value: '$2,500' },
  ],
});
check('import accepted', imp.status === 201 && imp.data.total === 4, imp.data);
let status;
for (let i = 0; i < 40; i++) {
  await sleep(250);
  status = (await owner.req('GET', `/leads/imports/${imp.data.id}`)).data;
  if (status.status === 'DONE' || status.status === 'FAILED') break;
}
check('import done: 2 created, 1 merged, 1 failed', status.status === 'DONE' && status.created === 2 && status.merged === 1 && status.failed === 1, status);
check('failed row reported with row number', status.errors[0]?.row === 4, status.errors);
const arjun = (await owner.req('GET', '/leads?q=arjun')).data.items[0];
check('imported lead: phone, tags created, scored', arjun?.phone === '+919900011122' && arjun.tags.length === 2 && arjun.score === 40, arjun);
const priyaTl = (await owner.req('GET', `/leads/${l1.data.id}/activities`)).data;
check('duplicate row logged on existing lead', priyaTl.some((a) => a.type === 'DUPLICATE_SUBMISSION'));

console.log('CSV export');
const exp = await fetch(`${BASE}/leads/export`, { headers: { cookie: await (async () => { const r = await owner.req('GET', '/me'); return ''; })() } });
const expRes = await owner.req('GET', '/leads/export');
check('export returns CSV', expRes.status === 200 && expRes.headers.get('content-type').startsWith('text/csv') && String(expRes.data).includes('Budget') && String(expRes.data).includes('Arjun'), String(expRes.data).slice(0, 200));

console.log('team: agent visibility, round robin, member removal');
const agentEmail = `p1-agent-${run}@example.com`;
await owner.req('POST', '/invitations', { email: agentEmail, role: 'AGENT' });
const token = await inviteToken(agentEmail);
const agent = client();
const acc = await agent.req('POST', '/invitations/accept', { token, name: 'Alex Agent', password: 'agent-pass-123' });
agent.setWs(acc.data.workspaceId);
const meAgent = (await agent.req('GET', '/me')).data;

const rr = await owner.req('PATCH', `/pipelines/${pipeline.id}`, { assignmentMode: 'ROUND_ROBIN', assigneeIds: [s.data.id, meAgent.id] });
check('enable round robin', rr.status === 200 && rr.data.assignmentMode === 'ROUND_ROBIN');
const owners = [];
for (const n of ['RR1', 'RR2', 'RR3', 'RR4']) {
  owners.push((await owner.req('POST', '/leads', { firstName: n, email: `${n.toLowerCase()}-${run}@example.com` })).data.owner?.id);
}
check('round robin alternates owners', owners[0] !== owners[1] && owners[0] === owners[2] && owners[1] === owners[3], owners);

const allForAgent = (await agent.req('GET', '/leads?pageSize=200')).data.total;
await owner.req('PATCH', '/workspace', { agentsSeeOwnLeadsOnly: true });
const ownForAgent = (await agent.req('GET', '/leads?pageSize=200')).data;
check('agent sees only own leads when limited', ownForAgent.total === 2 && ownForAgent.items.every((l) => l.owner?.id === meAgent.id) && allForAgent > 2, { allForAgent, own: ownForAgent.total });
const hidden = await agent.req('GET', `/leads/${l1.data.id}`);
check("agent can't open someone else's lead -> 404", hidden.status === 404);
const agentCreate = await agent.req('POST', '/leads', { firstName: 'Agent Lead', email: `agentlead-${run}@example.com`, ownerId: s.data.id });
check('limited agent creating a lead owns it', agentCreate.data.owner?.id === meAgent.id, agentCreate.data.owner);
const agentDelete = await agent.req('DELETE', `/leads/${agentCreate.data.id}`);
check('agent cannot delete leads -> 403', agentDelete.status === 403);
const agentPipeline = await agent.req('POST', '/pipelines', { name: 'Nope' });
check('agent cannot create pipelines -> 403', agentPipeline.status === 403);
await owner.req('PATCH', '/workspace', { agentsSeeOwnLeadsOnly: false });

const members = (await owner.req('GET', '/members')).data;
const agentMember = members.find((x) => x.userId === meAgent.id);
await owner.req('DELETE', `/members/${agentMember.id}`);
const afterRemoval = (await owner.req('GET', `/leads?ownerId=${meAgent.id}`)).data.total;
const plAfter = (await owner.req('GET', '/pipelines')).data[0];
check('removed member: leads unassigned, out of rotation', afterRemoval === 0 && !plAfter.assigneeIds.includes(meAgent.id), { afterRemoval, rot: plAfter.assigneeIds });

console.log('pipelines and stages');
const p2 = await owner.req('POST', '/pipelines', { name: 'Hiring', stages: [{ name: 'Applied' }, { name: 'Interview' }, { name: 'Hired', kind: 'WON' }] });
check('create custom pipeline', p2.status === 201 && p2.data.stages.length === 3 && !p2.data.isDefault, p2.data);
const ns = await owner.req('POST', `/pipelines/${p2.data.id}/stages`, { name: 'Offer' });
check('add stage', ns.status === 201 && ns.data.position === 3);
const ids = [...p2.data.stages.map((x) => x.id), ns.data.id];
const reorder = await owner.req('PATCH', `/pipelines/${p2.data.id}/stages/order`, { stageIds: [ids[0], ids[1], ids[3], ids[2]] });
check('reorder stages', reorder.status === 200 && reorder.data.stages[2].name === 'Offer');
const leadP2 = (await owner.req('POST', '/leads', { firstName: 'Cand', email: `cand-${run}@example.com`, pipelineId: p2.data.id })).data;
check('lead created in other pipeline first stage', leadP2.pipelineId === p2.data.id && leadP2.stageId === ids[0]);
const delStage = await owner.req('DELETE', `/pipelines/${p2.data.id}/stages/${ids[0]}`);
check('delete stage with leads needs target -> 400', delStage.status === 400);
const delStage2 = await owner.req('DELETE', `/pipelines/${p2.data.id}/stages/${ids[0]}`, { moveToStageId: ids[1] });
check('delete stage moving leads', delStage2.status === 204 && (await owner.req('GET', `/leads/${leadP2.id}`)).data.stageId === ids[1]);
await owner.req('PATCH', `/pipelines/${p2.data.id}/stages/${ids[1]}`, { kind: 'WON' });
check('stage turned into Won marks its leads won', !!(await owner.req('GET', `/leads/${leadP2.id}`)).data.wonAt);
await owner.req('PATCH', `/pipelines/${p2.data.id}/stages/${ids[1]}`, { kind: 'OPEN' });
check('stage turned back to open clears won', (await owner.req('GET', `/leads/${leadP2.id}`)).data.wonAt === null);
const delPipe = await owner.req('DELETE', `/pipelines/${p2.data.id}`);
check('delete pipeline with leads -> 400', delPipe.status === 400);
await owner.req('DELETE', `/leads/${leadP2.id}`);
const delPipe2 = await owner.req('DELETE', `/pipelines/${p2.data.id}`);
check('delete empty pipeline', delPipe2.status === 204);
const delDefault = await owner.req('DELETE', `/pipelines/${pipeline.id}`);
check("can't delete default pipeline -> 400", delDefault.status === 400);

console.log('bulk actions');
const rrLeads = (await owner.req('GET', '/leads?q=RR&pageSize=10')).data.items.map((l) => l.id);
const bulkMove = await owner.req('POST', '/leads/bulk', { action: 'move', ids: rrLeads, stageId: st['Qualified'].id });
check('bulk move', bulkMove.status === 200 && bulkMove.data.updated === 4, bulkMove.data);
const bulkTag = await owner.req('POST', '/leads/bulk', { action: 'addTag', ids: rrLeads, tagId: hot.id });
check('bulk tag', bulkTag.data.updated === 4);
const bulkDel = await owner.req('POST', '/leads/bulk', { action: 'delete', ids: rrLeads });
check('bulk delete', bulkDel.data.updated === 4 && (await owner.req('GET', '/leads?q=RR')).data.total === 0);

console.log('tenant isolation');
const other = client();
const o = await other.req('POST', '/auth/signup', { name: 'Eve', email: `p1-eve-${run}@example.com`, password: 'correct-horse-1', workspaceName: 'Other Agency' });
other.setWs(o.data.workspaces[0].id);
const peek = await other.req('GET', `/leads/${l1.data.id}`);
check("other workspace can't read lead -> 404", peek.status === 404);
const peekMove = await other.req('POST', `/leads/${l1.data.id}/move`, { stageId: st['Won'].id });
check("other workspace can't move lead -> 404", peekMove.status === 404);
const otherList = (await other.req('GET', '/leads')).data.total;
check('other workspace sees zero leads', otherList === 0);
const crossStage = await other.req('POST', '/leads', { firstName: 'X', email: `x-${run}@example.com`, stageId: st['New'].id });
check("can't create lead in another workspace's stage -> 404", crossStage.status === 404);
const crossTag = await other.req('POST', '/leads', { firstName: 'Y', email: `y-${run}@example.com`, tagIds: [hot.id] });
check("can't use another workspace's tag -> 400", crossTag.status === 400);

console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
process.exit(failures ? 1 : 0);
