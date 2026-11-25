// Free trial, limited mode, Razorpay subscriptions (via fake-razorpay.mjs) and the admin dashboard API.
//   node scripts/e2e/billing.mjs <api base> <worker log> <fake razorpay url>
// The API must run with RAZORPAY_* pointing at the fake and PLATFORM_ADMIN_EMAILS=platform-admin@example.com.
import { readFileSync } from 'node:fs';

const BASE = process.argv[2] ?? 'http://localhost:4000/v1';
const WORKER_LOG = process.argv[3] ?? 'apps/api/worker.log';
const FAKE = process.argv[4] ?? 'http://localhost:4910';
const run = Date.now().toString(36);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;

function client() {
  let cookie = '';
  let ws = null;
  const req = async (method, path, body) => {
    const res = await fetch(BASE + path, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(cookie ? { cookie } : {}),
        ...(ws ? { 'x-workspace-id': ws } : {}),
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
    return { status: res.status, data };
  };
  return { req, setWs: (id) => (ws = id) };
}
function check(name, cond, extra) {
  if (cond) console.log(`  ok   ${name}`);
  else { failures++; console.log(`  FAIL ${name}`, extra !== undefined ? JSON.stringify(extra).slice(0, 600) : ''); }
}
async function fake(path, body) {
  const res = await fetch(FAKE + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  return res.json();
}
async function tokenFromEmail(to, pathPart) {
  for (let i = 0; i < 40; i++) {
    const blocks = readFileSync(WORKER_LOG, 'utf8').split('--- EMAIL to ').filter((b) => b.startsWith(to));
    const m = blocks.at(-1)?.match(new RegExp(`${pathPart}[^\\s]*?([A-Za-z0-9_-]{30,})`));
    if (m) return m[1];
    await sleep(250);
  }
  return null;
}
async function signup(name, email, workspaceName) {
  const c = client();
  const s = await c.req('POST', '/auth/signup', { name, email, password: 'correct-horse-1', workspaceName });
  c.setWs(s.data.workspaces[0].id);
  return { c, me: s.data, ws: s.data.workspaces[0] };
}

// ------------------------------------------------------------------
console.log('signup starts a 7-day free trial');
const { c: owner, ws } = await signup('Olive Owner', `p6-owner-${run}@example.com`, `Trial Agency ${run}`);
const b0 = await owner.req('GET', '/billing');
check('trial access, 6 whole days left, no plan, payments available', b0.data.access === 'trial' && b0.data.trialDaysLeft === 6 && b0.data.subscription === null && b0.data.available === true, b0.data);
const names = ['Ann', 'Ben', 'Cal', 'Dee', 'Eve'];
for (const [i, n] of names.entries()) {
  await owner.req('POST', '/leads', { firstName: n, lastName: 'Lead', email: `${n.toLowerCase()}-${run}@example.com`, phone: `+9198765400${i}`, company: 'Acme', value: 1000 * (i + 1) });
  await sleep(15); // distinct createdAt, so "first 3" is well defined
}
const all = await owner.req('GET', '/leads?pageSize=50');
check('5 leads with full details during trial', all.data.total === 5 && all.data.items.some((l) => l.company === 'Acme'), all.data.total);

console.log('team: an extra user during the trial');
const agentEmail = `p6-agent-${run}@example.com`;
await owner.req('POST', '/invitations', { email: agentEmail, role: 'AGENT' });
const itoken = await tokenFromEmail(agentEmail, '/invite/');
const agent = client();
const acc = await agent.req('POST', '/invitations/accept', { token: itoken, name: 'Andy Agent', password: 'agent-pass-123' });
check('agent joined', acc.status === 200, acc.data);
agent.setWs(acc.data.workspaceId);
const b1 = await owner.req('GET', '/billing');
check('2 users, 1 billed as extra', b1.data.users === 2 && b1.data.extraUsers === 1, b1.data);

console.log('admin dashboard is private');
const outsider = await owner.req('GET', '/admin/overview');
check('non-admin gets 404 for admin API', outsider.status === 404);
const adminC = client();
let adminLogin = await adminC.req('POST', '/auth/login', { email: 'platform-admin@example.com', password: 'correct-horse-1' });
if (adminLogin.status !== 200) {
  adminLogin = await adminC.req('POST', '/auth/signup', { name: 'Platform Admin', email: 'platform-admin@example.com', password: 'correct-horse-1', workspaceName: 'Wtflo HQ' });
}
check('platform admin flagged on /me', adminLogin.data?.isPlatformAdmin === true, adminLogin.data);
const clients0 = await adminC.req('GET', '/admin/clients');
const row0 = clients0.data.find((c) => c.workspaceId === ws.id);
check('admin sees the new client on trial with owner + 2 users + 5 leads', row0?.status === 'trial' && row0.owner?.email.startsWith('p6-owner-') && row0.users === 2 && row0.leads === 5 && row0.trialDaysLeft === 6, row0);

console.log('trial ends -> limited mode');
const end = await adminC.req('POST', `/admin/clients/${ws.id}/trial`, { days: 0 });
check('admin ends the trial', end.status === 200 && end.data.status === 'trial_ended', end.data);
const b2 = await owner.req('GET', '/billing');
check('limited: 2 leads hidden', b2.data.access === 'limited' && b2.data.hiddenLeadCount === 2, b2.data);
const lim = await owner.req('GET', '/leads?pageSize=50&sort=createdAt&order=asc');
check('only the first 3 leads, oldest first', lim.data.total === 3 && lim.data.items.map((l) => l.firstName).join() === 'Ann,Ben,Cal', lim.data.items?.map((l) => l.firstName));
check('only name, phone, email (company/value/tags hidden)', lim.data.items.every((l) => l.email && l.phone && l.company === null && l.value === null && l.tags.length === 0), lim.data.items[0]);
const hiddenId = all.data.items.find((l) => l.firstName === 'Eve').id;
const hidden = await owner.req('GET', `/leads/${hiddenId}`);
check('a hidden lead cannot be opened (404)', hidden.status === 404);
const pipelineId = (await owner.req('GET', '/pipelines')).data[0].id;
const board = await owner.req('GET', `/pipelines/${pipelineId}/board`);
const onBoard = board.data.columns.reduce((n, c) => n + c.leads.length, 0);
const boardValue = board.data.columns.reduce((n, c) => n + c.totalValue, 0);
check('board shows the same 3 leads, no values', onBoard === 3 && boardValue === 0, { onBoard, boardValue });
const add = await owner.req('POST', '/leads', { firstName: 'Nope' });
check('adding a lead -> 402 TRIAL_ENDED', add.status === 402 && add.data.code === 'TRIAL_ENDED', add.data);
const tasks = await owner.req('GET', '/tasks?status=open');
check('tasks closed (402)', tasks.status === 402);
const cal = await owner.req('GET', '/event-types');
check('calendar / booking pages closed (402)', cal.status === 402);
const activities = await owner.req('GET', `/leads/${lim.data.items[0].id}/activities`);
check('lead timeline closed (402)', activities.status === 402);
const agentList = await agent.req('GET', '/leads?pageSize=50');
check('agent is limited too', agentList.data.total === 3, agentList.data.total);
const agentPay = await agent.req('POST', '/billing/checkout', { period: 'MONTHLY' });
check('an agent cannot start checkout (403)', agentPay.status === 403);

console.log('subscribe monthly through Razorpay');
const co = await owner.req('POST', '/billing/checkout', { period: 'MONTHLY' });
check('checkout: ₹1,999 + 1 extra user × ₹199 = ₹2,198', co.status === 201 && co.data.amount === 219_800 && co.data.extraUsers === 1 && co.data.keyId === 'rzp_test_key' && co.data.subscriptionId?.startsWith('sub_'), co.data);
const st1 = await fake('/__admin/state');
const plan = st1.plans.find((p) => p.item.amount === 219_800);
check('Razorpay plan created: monthly, INR, ₹2,198', plan?.period === 'monthly' && plan.item.currency === 'INR', st1.plans);
const paid = await fake('/__admin/pay', { subscriptionId: co.data.subscriptionId });
const forged = await owner.req('POST', '/billing/verify', { ...paid, razorpay_signature: 'f'.repeat(64) });
check('forged payment signature rejected (400)', forged.status === 400, forged.data);
const ver = await owner.req('POST', '/billing/verify', paid);
check('verified: active monthly plan, 1 payment of ₹2,198', ver.status === 200 && ver.data.access === 'active' && ver.data.subscription?.period === 'MONTHLY' && ver.data.payments.length === 1 && ver.data.payments[0].amount === 219_800, ver.data);
const unlocked = await owner.req('GET', '/leads?pageSize=50');
check('all 5 leads back with full details', unlocked.data.total === 5 && unlocked.data.items.every((l) => l.company === 'Acme'), unlocked.data.total);
const add2 = await owner.req('POST', '/leads', { firstName: 'Fay', email: `fay-${run}@example.com` });
check('adding leads works again', add2.status === 201);
const again = await owner.req('POST', '/billing/checkout', { period: 'YEARLY' });
check('checkout while subscribed -> 409', again.status === 409);
const row1 = (await adminC.req('GET', `/admin/clients/${ws.id}`)).data;
check('admin: paying, monthly, subscribed 0 days, total paid ₹2,198', row1.status === 'paying' && row1.period === 'MONTHLY' && row1.subscribedDays === 0 && row1.totalPaid === 219_800 && row1.payments.length === 1, row1);

console.log('webhooks: renewals, failures, replays');
const renew = await fake('/__admin/webhook', { event: 'subscription.charged', subscriptionId: co.data.subscriptionId, renew: true });
check('signed renewal webhook accepted', renew.status === 200, renew);
const b3 = await owner.req('GET', '/billing');
check('renewal recorded: 2 payments, period moved forward', b3.data.payments.length === 2 && Date.parse(b3.data.subscription.currentPeriodEnd) > Date.now() + 50 * 86400_000, b3.data);
const replay = await fake('/__admin/webhook', { subscriptionId: co.data.subscriptionId, replay: { headers: renew.headers, body: renew.body } });
const b4 = await owner.req('GET', '/billing');
check('replayed webhook ignored (still 2 payments)', replay.status === 200 && b4.data.payments.length === 2, b4.data.payments.length);
const forgedHook = await fetch(`${BASE}/webhooks/razorpay`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-razorpay-signature': 'bad' }, body: renew.body });
check('webhook with a bad signature rejected (401)', forgedHook.status === 401);
await fake('/__admin/webhook', { event: 'subscription.pending', subscriptionId: co.data.subscriptionId, status: 'pending' });
const b5 = await owner.req('GET', '/billing');
check('failed renewal: payment failed, access kept while Razorpay retries', b5.data.subscription.status === 'PAST_DUE' && b5.data.access === 'active', b5.data);
await fake('/__admin/webhook', { event: 'subscription.charged', subscriptionId: co.data.subscriptionId, renew: true });
check('retry succeeded: active again', (await owner.req('GET', '/billing')).data.subscription.status === 'ACTIVE');

console.log('team changes update the plan from the next cycle');
const members = (await owner.req('GET', '/members')).data;
const agentMember = members.find((m) => m.email === agentEmail);
await owner.req('DELETE', `/members/${agentMember.id}`);
const b6 = await owner.req('GET', '/billing');
const st2 = await fake('/__admin/state');
const rzSub = st2.subs.find((s) => s.id === co.data.subscriptionId);
const nextPlan = st2.plans.find((p) => p.id === rzSub.scheduled_plan_id);
check('agent removed: 0 extra users, ₹1,999 plan scheduled at cycle end', b6.data.subscription.extraUsers === 0 && b6.data.subscription.amount === 199_900 && nextPlan?.item.amount === 199_900 && rzSub.schedule_change_at === 'cycle_end', { sub: b6.data.subscription, rzSub });

console.log('cancel');
const agentCancel = await agent.req('POST', '/billing/cancel');
check('non-member/agent cannot cancel', agentCancel.status === 403 || agentCancel.status === 400 || agentCancel.status === 404, agentCancel.status);
const cancel = await owner.req('POST', '/billing/cancel');
check('owner cancels: still active until the period ends', cancel.status === 200 && cancel.data.access === 'active' && cancel.data.subscription.cancelledAt, cancel.data);
check('Razorpay told to stop at cycle end', (await fake('/__admin/state')).subs.find((s) => s.id === co.data.subscriptionId).cancel_at_cycle_end === true);
const row2 = (await adminC.req('GET', `/admin/clients/${ws.id}`)).data;
check('admin shows the client as cancelled', row2.status === 'cancelled', row2.status);

console.log('yearly plan for a second agency');
const { c: owner2, ws: ws2 } = await signup('Yara Yearly', `p6-yearly-${run}@example.com`, `Yearly Agency ${run}`);
const co2 = await owner2.req('POST', '/billing/checkout', { period: 'YEARLY' });
check('yearly checkout: ₹19,999 during the trial', co2.status === 201 && co2.data.amount === 1_999_900 && co2.data.extraUsers === 0, co2.data);
const paid2 = await fake('/__admin/pay', { subscriptionId: co2.data.subscriptionId });
const ver2 = await owner2.req('POST', '/billing/verify', paid2);
check('yearly plan active, renews in ~1 year', ver2.data.access === 'active' && Date.parse(ver2.data.subscription.currentPeriodEnd) > Date.now() + 300 * 86400_000, ver2.data.subscription);

console.log('admin overview numbers');
const ov = (await adminC.req('GET', '/admin/overview')).data;
check('revenue includes these payments', ov.totalRevenue >= 219_800 * 3 + 1_999_900 && ov.revenueThisMonth >= 219_800 * 3 + 1_999_900, ov);
check('yearly client counted, MRR includes ₹19,999 / 12', ov.payingYearly >= 1 && ov.mrr >= Math.round(1_999_900 / 12), ov);
check('12 months of revenue, this month last', ov.revenueByMonth.length === 12 && ov.revenueByMonth[11].amount >= 219_800 * 3 + 1_999_900, ov.revenueByMonth.at(-1));
check('trial and conversion numbers present', typeof ov.onTrial === 'number' && ov.conversionRate > 0 && ov.conversionRate <= 1, ov);
const clients = (await adminC.req('GET', '/admin/clients')).data;
check('second agency listed as paying yearly', clients.find((c) => c.workspaceId === ws2.id)?.period === 'YEARLY' && clients.find((c) => c.workspaceId === ws2.id)?.status === 'paying');

console.log('Razorpay gives up -> back to trial days left, then locked');
await fake('/__admin/webhook', { event: 'subscription.halted', subscriptionId: co2.data.subscriptionId, status: 'halted' });
const b7 = await owner2.req('GET', '/billing');
check('halted while trial days remain: back on the trial', b7.data.access === 'trial' && b7.data.subscription.status === 'HALTED', b7.data);
await adminC.req('POST', `/admin/clients/${ws2.id}/trial`, { days: 0 });
const b8 = await owner2.req('GET', '/billing');
check('halted and trial over: limited', b8.data.access === 'limited', b8.data.access);
check('admin shows payment stopped', (await adminC.req('GET', `/admin/clients/${ws2.id}`)).data.status === 'halted');
const st3 = await fake('/__admin/state');
check('every Razorpay call used valid keys', st3.authFailures === 0, st3.authFailures);

console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
process.exit(failures ? 1 : 0);
