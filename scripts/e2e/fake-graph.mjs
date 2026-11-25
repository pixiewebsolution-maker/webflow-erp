// A tiny fake of the Facebook Graph API, for end-to-end tests without a real Meta app.
// Usage: node fake-graph.mjs <port> <appSecret>
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';

const PORT = Number(process.argv[2] ?? 4900);
const SECRET = process.argv[3] ?? 'test-secret';
const V = '/v24.0';
const BASE = `http://localhost:${PORT}${V}`;

const state = {
  failTokens: false,
  users: { 'long-user-token': { id: 'fbuser1', name: 'Test Admin' }, 'long-user-token-2': { id: 'fbuser2', name: 'Second Admin' } },
  pages: [
    { id: 'P1', name: 'Brightside Ads', access_token: 'page-token-1', tasks: ['ADVERTISE', 'MANAGE'] },
    { id: 'P2', name: 'Second Page', access_token: 'page-token-2', tasks: ['ADVERTISE'] },
  ],
  forms: {
    P1: [
      {
        id: 'F1',
        name: 'Free Consultation',
        status: 'ACTIVE',
        questions: [
          { key: 'full_name', label: 'Full name', type: 'FULL_NAME' },
          { key: 'email', label: 'Email', type: 'EMAIL' },
          { key: 'phone_number', label: 'Phone number', type: 'PHONE' },
          { key: 'monthly_budget', label: 'Monthly budget?', type: 'CUSTOM' },
        ],
      },
    ],
    P2: [],
  },
  leads: {}, // id -> lead (with pageId)
  subscribed: {}, // pageId -> true
  calls: 0,
  proofFailures: 0,
};

const proof = (token) => createHmac('sha256', SECRET).update(token).digest('hex');

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}
const graphError = (res, message, code = 100, status = 400) => send(res, status, { error: { message, type: 'OAuthException', code } });

async function readBody(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  return raw;
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const raw = await readBody(req);
  const params = new URLSearchParams(url.search);
  if (req.headers['content-type']?.includes('application/x-www-form-urlencoded')) {
    for (const [k, v] of new URLSearchParams(raw)) params.set(k, v);
  }
  const path = url.pathname;

  // ---- test controls
  if (path === '/__admin/lead' && req.method === 'POST') {
    const lead = JSON.parse(raw);
    state.leads[lead.id] = { created_time: new Date().toISOString().replace('Z', '+0000'), ...lead };
    return send(res, 200, { ok: true });
  }
  if (path === '/__admin/state') return send(res, 200, { subscribed: state.subscribed, calls: state.calls, proofFailures: state.proofFailures });
  if (path === '/__admin/fail-tokens' && req.method === 'POST') {
    state.failTokens = JSON.parse(raw).fail;
    return send(res, 200, { ok: true });
  }

  if (!path.startsWith(V)) return graphError(res, 'Unknown version', 2500, 404);
  const rest = path.slice(V.length);
  state.calls++;

  // ---- OAuth (no user token)
  if (rest === '/oauth/access_token') {
    if (params.get('client_secret') !== SECRET) return graphError(res, 'Error validating client secret.', 1);
    if (params.get('code')) {
      if (params.get('code') === 'bad-code') return graphError(res, 'This authorization code has expired.', 100);
      return send(res, 200, { access_token: params.get('code') === 'good-code-2' ? 'short-token-2' : 'short-token', token_type: 'bearer', expires_in: 3600 });
    }
    if (params.get('grant_type') === 'fb_exchange_token') {
      const long = params.get('fb_exchange_token') === 'short-token-2' ? 'long-user-token-2' : 'long-user-token';
      return send(res, 200, { access_token: long, token_type: 'bearer', expires_in: 60 * 24 * 3600 });
    }
    return graphError(res, 'Missing parameters');
  }

  // ---- everything else needs a token + valid appsecret_proof
  const token = params.get('access_token');
  if (!token) return graphError(res, 'An access token is required.', 104);
  if (params.get('appsecret_proof') !== proof(token)) {
    state.proofFailures++;
    return graphError(res, 'Invalid appsecret_proof provided in the API argument', 100);
  }
  if (state.failTokens) return graphError(res, 'Error validating access token: Session has expired.', 190, 400);

  if (rest === '/me') {
    const u = state.users[token];
    return u ? send(res, 200, u) : graphError(res, 'Invalid OAuth access token.', 190);
  }
  if (rest === '/me/accounts') {
    if (!state.users[token]) return graphError(res, 'Invalid OAuth access token.', 190);
    // Two pages of results to exercise paging.
    if (params.get('after') === 'cursor2') return send(res, 200, { data: [state.pages[1]], paging: {} });
    const next = `${BASE}/me/accounts?access_token=${token}&appsecret_proof=${proof(token)}&limit=1&after=cursor2&fields=id,name,access_token,tasks`;
    return send(res, 200, { data: [state.pages[0]], paging: { cursors: { after: 'cursor2' }, next } });
  }

  const pageForToken = (t) => state.pages.find((p) => p.access_token === t);
  let m;
  if ((m = rest.match(/^\/([^/]+)\/subscribed_apps$/))) {
    const page = pageForToken(token);
    if (!page || page.id !== m[1]) return graphError(res, 'Page token mismatch', 190);
    if (req.method === 'POST') {
      if (params.get('subscribed_fields') !== 'leadgen') return graphError(res, 'subscribed_fields must include leadgen');
      state.subscribed[page.id] = true;
    } else if (req.method === 'DELETE') delete state.subscribed[page.id];
    return send(res, 200, { success: true });
  }
  if ((m = rest.match(/^\/([^/]+)\/leadgen_forms$/))) {
    const page = pageForToken(token);
    if (!page || page.id !== m[1]) return graphError(res, 'Page token mismatch', 190);
    return send(res, 200, { data: state.forms[page.id] ?? [], paging: {} });
  }
  if ((m = rest.match(/^\/([^/]+)\/leads$/))) {
    const page = pageForToken(token);
    const formId = m[1];
    const filter = JSON.parse(params.get('filtering') ?? '[]')[0];
    const since = filter?.value ?? 0;
    const data = Object.values(state.leads)
      .filter((l) => l.form_id === formId && l.pageId === page?.id && Date.parse(l.created_time.replace('+0000', 'Z')) / 1000 > since)
      .map((l) => ({ id: l.id, created_time: l.created_time }));
    return send(res, 200, { data, paging: {} });
  }
  if ((m = rest.match(/^\/([^/]+)$/))) {
    const lead = state.leads[m[1]];
    if (!lead) return graphError(res, `Unsupported get request. Object with ID '${m[1]}' does not exist`, 100);
    const page = pageForToken(token);
    if (!page || page.id !== lead.pageId) return graphError(res, 'Permissions error', 200, 403);
    const { pageId, ...rest2 } = lead;
    void pageId;
    return send(res, 200, rest2);
  }
  return graphError(res, `Unknown path ${rest}`, 100, 404);
}).listen(PORT, () => console.log(`fake graph listening on ${PORT}`));
