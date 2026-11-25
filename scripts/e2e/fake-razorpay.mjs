// A tiny stand-in for the parts of the Razorpay API Wtflo uses, for local tests.
//   node scripts/e2e/fake-razorpay.mjs <port> <key_id> <key_secret> <webhook_secret> <api_webhook_url>
// Checks Basic auth on every API call. /__admin/* endpoints let a test "pay" and send webhooks.
import { createHmac, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';

const [port = '4910', KEY = 'rzp_test_key', SECRET = 'rzp_test_secret', WH_SECRET = 'wh-secret', WEBHOOK_URL = 'http://localhost:4000/v1/webhooks/razorpay'] =
  process.argv.slice(2);

const plans = new Map();
const subs = new Map();
const payments = new Map();
let authFailures = 0;
const id = (prefix) => `${prefix}_${randomBytes(7).toString('hex')}`;
const nowS = () => Math.floor(Date.now() / 1000);
const PERIOD_S = { monthly: 30 * 86400, yearly: 365 * 86400 };

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}
const error = (res, status, description) => send(res, status, { error: { code: 'BAD_REQUEST_ERROR', description } });

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

function charge(sub) {
  const plan = plans.get(sub.plan_id);
  const pay = { id: id('pay'), entity: 'payment', amount: plan.item.amount, currency: 'INR', status: 'captured', method: 'upi', created_at: nowS() };
  payments.set(pay.id, pay);
  const start = sub.current_end ?? nowS();
  sub.status = 'active';
  sub.current_start = start;
  sub.current_end = start + PERIOD_S[plan.period];
  sub.paid_count = (sub.paid_count ?? 0) + 1;
  return pay;
}

async function webhook(event, sub, payment) {
  const body = JSON.stringify({
    entity: 'event',
    event,
    payload: { subscription: { entity: sub }, ...(payment ? { payment: { entity: payment } } : {}) },
    created_at: nowS(),
  });
  const eventId = id('evt');
  const res = await fetch(WEBHOOK_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-razorpay-signature': createHmac('sha256', WH_SECRET).update(body).digest('hex'),
      'x-razorpay-event-id': eventId,
    },
    body,
  });
  return { status: res.status, eventId, body };
}

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const path = url.pathname;
  try {
    // ---- Test controls
    if (path === '/__admin/state') return send(res, 200, { plans: [...plans.values()], subs: [...subs.values()], payments: [...payments.values()], authFailures });
    if (path === '/__admin/pay' && req.method === 'POST') {
      const { subscriptionId } = await readJson(req);
      const sub = subs.get(subscriptionId);
      if (!sub) return error(res, 404, 'no such subscription');
      sub.status = 'authenticated';
      const pay = charge(sub);
      // What Checkout hands the browser on success.
      const signature = createHmac('sha256', SECRET).update(`${pay.id}|${sub.id}`).digest('hex');
      return send(res, 200, { razorpay_payment_id: pay.id, razorpay_subscription_id: sub.id, razorpay_signature: signature });
    }
    if (path === '/__admin/webhook' && req.method === 'POST') {
      const { event, subscriptionId, status, renew, replay } = await readJson(req);
      const sub = subs.get(subscriptionId);
      if (!sub) return error(res, 404, 'no such subscription');
      if (replay) {
        const r = await fetch(WEBHOOK_URL, { method: 'POST', headers: replay.headers, body: replay.body });
        return send(res, 200, { status: r.status });
      }
      const payment = renew ? charge(sub) : undefined;
      if (status) sub.status = status;
      const out = await webhook(event, sub, payment);
      return send(res, 200, {
        ...out,
        // So a test can resend the exact same delivery.
        headers: {
          'content-type': 'application/json',
          'x-razorpay-signature': createHmac('sha256', WH_SECRET).update(out.body).digest('hex'),
          'x-razorpay-event-id': out.eventId,
        },
      });
    }

    // ---- Razorpay API
    const auth = Buffer.from((req.headers.authorization ?? '').replace(/^Basic /, ''), 'base64').toString();
    if (auth !== `${KEY}:${SECRET}`) {
      authFailures++;
      return error(res, 401, 'The api key provided is invalid');
    }
    if (path === '/v1/plans' && req.method === 'POST') {
      const body = await readJson(req);
      if (!['monthly', 'yearly'].includes(body.period) || body.interval !== 1 || !(body.item?.amount > 0)) return error(res, 400, 'bad plan');
      const plan = { id: id('plan'), entity: 'plan', ...body };
      plans.set(plan.id, plan);
      return send(res, 200, plan);
    }
    if (path === '/v1/subscriptions' && req.method === 'POST') {
      const body = await readJson(req);
      if (!plans.has(body.plan_id)) return error(res, 400, 'The plan id provided does not exist');
      const sub = { id: id('sub'), entity: 'subscription', plan_id: body.plan_id, status: 'created', current_start: null, current_end: null, total_count: body.total_count, notes: body.notes ?? {} };
      subs.set(sub.id, sub);
      return send(res, 200, sub);
    }
    let m = path.match(/^\/v1\/subscriptions\/([^/]+)$/);
    if (m) {
      const sub = subs.get(m[1]);
      if (!sub) return error(res, 400, 'The id provided does not exist');
      if (req.method === 'GET') return send(res, 200, sub);
      if (req.method === 'PATCH') {
        const body = await readJson(req);
        if (!plans.has(body.plan_id)) return error(res, 400, 'The plan id provided does not exist');
        sub.scheduled_plan_id = body.plan_id;
        sub.schedule_change_at = body.schedule_change_at;
        return send(res, 200, sub);
      }
    }
    m = path.match(/^\/v1\/subscriptions\/([^/]+)\/cancel$/);
    if (m && req.method === 'POST') {
      const sub = subs.get(m[1]);
      if (!sub) return error(res, 400, 'The id provided does not exist');
      const body = await readJson(req);
      if (body.cancel_at_cycle_end) sub.cancel_at_cycle_end = true;
      else sub.status = 'cancelled';
      return send(res, 200, sub);
    }
    m = path.match(/^\/v1\/payments\/([^/]+)$/);
    if (m && req.method === 'GET') {
      const pay = payments.get(m[1]);
      return pay ? send(res, 200, pay) : error(res, 400, 'The id provided does not exist');
    }
    error(res, 404, `No fake for ${req.method} ${path}`);
  } catch (err) {
    error(res, 500, err.message);
  }
}).listen(Number(port), () => console.log(`fake Razorpay on :${port}`));
