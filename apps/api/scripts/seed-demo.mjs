// Creates (or tops up) the demo account used by the prefilled sign-in form.
// Needs the API running. Safe to run again: it signs in if the account exists and only adds
// sample data to an empty workspace.
//
//   pnpm seed:demo                       # uses DEMO_EMAIL / DEMO_PASSWORD or the defaults below
//   pnpm seed:demo http://localhost:4000/v1
import { fileURLToPath } from 'node:url';
import { createPrismaClient } from '@wtflo/db';

const envFile = fileURLToPath(new URL('../.env', import.meta.url));
try {
  process.loadEnvFile(envFile);
} catch {
  // No .env: rely on the environment.
}

const BASE = process.argv[2] ?? process.env.DEMO_API_URL ?? 'http://localhost:4000/v1';
const EMAIL = process.env.DEMO_EMAIL ?? 'demo@example.com';
const PASSWORD = process.env.DEMO_PASSWORD ?? 'Wtflo-demo-2026';

let cookie = '';
let workspaceId = null;
async function req(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
      ...(workspaceId ? { 'x-workspace-id': workspaceId } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  for (const c of res.headers.getSetCookie?.() ?? []) {
    const [pair] = c.split(';');
    cookie = pair.endsWith('=') ? '' : pair;
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${data?.message ?? text}`);
  return data;
}

// 1. Sign in, or create the account.
let me;
try {
  me = await req('POST', '/auth/login', { email: EMAIL, password: PASSWORD });
  console.log(`Signed in as ${EMAIL}`);
} catch {
  me = await req('POST', '/auth/signup', {
    name: 'Demo User',
    email: EMAIL,
    password: PASSWORD,
    workspaceName: 'Demo Agency',
  });
  console.log(`Created ${EMAIL} with workspace "Demo Agency"`);
}
workspaceId = me.workspaces[0].id;

// 2. Mark the email as confirmed, so the demo doesn't show the "confirm your email" banner.
const prisma = createPrismaClient(process.env.DATABASE_URL);
await prisma.user.update({ where: { email: EMAIL }, data: { emailVerifiedAt: new Date() } });
await prisma.$disconnect();

// 3. Sample leads and tasks, only if the workspace has no leads yet.
const pipelines = await req('GET', '/pipelines');
if (pipelines.some((p) => p.leadCount > 0)) {
  console.log('Workspace already has leads; no sample data added.');
} else {
  const stages = pipelines[0].stages;
  const stage = (i) => stages[Math.min(i, stages.length - 1)].id;
  const people = [
    ['Aarav', 'Mehta', 'Mehta Interiors', 45000, 0],
    ['Sara', 'Khan', 'Bloom Florists', 18000, 0],
    ['Rohan', 'Iyer', 'Iyer Dental Care', 60000, 0],
    ['Emily', 'Carter', 'Carter & Co', 32000, 1],
    ['Vikram', 'Rao', 'Rao Motors', 120000, 1],
    ['Nisha', 'Kapoor', 'Kapoor Realty', 85000, 2],
    ['Daniel', 'Lee', 'Lee Fitness', 24000, 2],
    ['Fatima', 'Sheikh', 'Sheikh Boutique', 15000, 3],
    ['Arjun', 'Das', 'Das Logistics', 95000, 3],
    ['Meera', 'Pillai', 'Pillai Organics', 180000, 4],
    ['Kabir', 'Singh', 'Singh Bakery', 12000, 5],
    ['Priya', 'Nair', 'Nair Travels', 40000, 0],
  ];
  const created = [];
  for (const [firstName, lastName, company, value, s] of people) {
    const domain = company.toLowerCase().replace(/[^a-z]+/g, '');
    const lead = await req('POST', '/leads', {
      firstName,
      lastName,
      company,
      value,
      email: `${firstName.toLowerCase()}@${domain}.example.com`,
      phone: `+9198${String(10000000 + created.length * 7654321).slice(0, 8)}`,
      stageId: stage(s),
    });
    created.push(lead);
  }
  const day = 86_400_000;
  const tasks = [
    ['Call back about pricing', created[0], 1],
    ['Send proposal', created[4], 2],
    ['Follow up after meeting', created[5], -1],
  ];
  for (const [title, lead, inDays] of tasks) {
    await req('POST', '/tasks', { title, leadId: lead.id, dueAt: new Date(Date.now() + inDays * day).toISOString() });
  }
  console.log(`Added ${created.length} sample leads and ${tasks.length} tasks.`);
}
console.log('Demo account ready.');
