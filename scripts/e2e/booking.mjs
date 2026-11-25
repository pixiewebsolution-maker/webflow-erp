// Phase 2 end-to-end test: availability, booking pages, public booking, reschedule, cancel, emails.
// Usage: node smoke-booking.mjs <baseUrl> <workerLogFile>
import { readFileSync } from 'node:fs';

const BASE = process.argv[2] ?? 'http://localhost:4000/v1';
const WORKER_LOG = process.argv[3];
const run = Date.now().toString(36);
let failures = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TZ = 'Asia/Kolkata';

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
const pub = client();

function check(name, cond, extra) {
  if (cond) console.log(`  ok   ${name}`);
  else { failures++; console.log(`  FAIL ${name}`, extra !== undefined ? JSON.stringify(extra).slice(0, 600) : ''); }
}
function emailsTo(addr) {
  return readFileSync(WORKER_LOG, 'utf8').split('--- EMAIL to ').filter((b) => b.startsWith(addr));
}
async function waitEmail(addr, pred, label) {
  for (let i = 0; i < 60; i++) {
    const hit = emailsTo(addr).find(pred);
    if (hit) return hit;
    await sleep(250);
  }
  return null;
}
const dateIn = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
const todayIst = dateIn(new Date().toISOString());
const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

// ---------------------------------------------------------------- setup
const owner = client();
const ownerEmail = `p2-owner-${run}@example.com`;
const s = await owner.req('POST', '/auth/signup', { name: 'Olivia Owner', email: ownerEmail, password: 'correct-horse-1', workspaceName: `Book Co ${run}` });
owner.setWs(s.data.workspaces[0].id);
const wsSlug = s.data.workspaces[0].slug;
await owner.req('PATCH', '/workspace', { country: 'IN', timezone: TZ });
const me = s.data;
const pipeline = (await owner.req('GET', '/pipelines')).data[0];
const meetingStage = pipeline.stages.find((x) => x.name === 'Meeting booked');

console.log('availability');
const av0 = await owner.req('GET', '/availability');
check('default availability Mon–Fri 9–5', av0.status === 200 && av0.data.weeklyHours.mon[0].start === '09:00' && av0.data.weeklyHours.sat.length === 0, av0.data);
// Day off on the first weekday at least 2 days from now
let dayOff = addDays(todayIst, 2);
while ([0, 6].includes(new Date(`${dayOff}T12:00:00Z`).getUTCDay())) dayOff = addDays(dayOff, 1);
const weekly = { mon: [{ start: '09:00', end: '17:00' }], tue: [{ start: '09:00', end: '17:00' }], wed: [{ start: '09:00', end: '17:00' }], thu: [{ start: '09:00', end: '17:00' }], fri: [{ start: '09:00', end: '17:00' }], sat: [], sun: [] };
const av = await owner.req('PUT', '/availability', { timezone: TZ, weeklyHours: weekly, overrides: [{ date: dayOff, intervals: [] }] });
check('save hours + day off', av.status === 200 && av.data.overrides[0]?.date === dayOff, av.data);
const badAv = await owner.req('PUT', '/availability', { timezone: TZ, weeklyHours: { ...weekly, mon: [{ start: '10:00', end: '09:00' }] } });
check('reject end before start -> 400', badAv.status === 400);
const badTz = await owner.req('PUT', '/availability', { timezone: 'Mars/Base', weeklyHours: weekly });
check('reject unknown timezone -> 400', badTz.status === 400);

console.log('booking page (event type)');
const et = await owner.req('POST', '/event-types', {
  title: 'Discovery Call', durationMin: 30, bufferAfterMin: 15, minNoticeMin: 60, maxDaysAhead: 21,
  locationType: 'GOOGLE_MEET', hostIds: [me.id], stageId: meetingStage.id,
  questions: [{ id: 'budget', label: 'Monthly ad budget', type: 'select', required: true, options: ['< 50k', '50k-2L', '2L+'] }],
});
check('create booking page', et.status === 201 && et.data.slug === 'discovery-call' && et.data.bookingPath === `/book/${wsSlug}/discovery-call`, et.data);
const et2 = await owner.req('POST', '/event-types', { title: 'Discovery Call', durationMin: 15, hostIds: [me.id] });
check('duplicate title gets unique slug', et2.data.slug === 'discovery-call-2', et2.data.slug);
const badEt = await owner.req('POST', '/event-types', { title: 'X', durationMin: 30, hostIds: ['nobody'] });
check('host must be member -> 400', badEt.status === 400);

console.log('public page + slots');
const pe = await pub.req('GET', `/public/book/${wsSlug}/discovery-call`);
check('public event info', pe.status === 200 && pe.data.title === 'Discovery Call' && pe.data.hostNames[0] === 'Olivia Owner' && pe.data.questions.length === 1 && pe.data.turnstileSiteKey === null, pe.data);
const missing = await pub.req('GET', `/public/book/${wsSlug}/nope`);
check('unknown page -> 404', missing.status === 404);
const from = todayIst, to = addDays(todayIst, 13);
let slots = (await pub.req('GET', `/public/book/${wsSlug}/discovery-call/slots?from=${from}&to=${to}&timezone=${TZ}`)).data;
check('slots returned', slots.days.length >= 5, slots);
check('day off has no slots', !slots.days.some((d) => d.date === dayOff));
check('no weekend slots', slots.days.every((d) => ![0, 6].includes(new Date(`${d.date}T12:00:00Z`).getUTCDay())));
check('min notice respected', slots.days.flatMap((d) => d.slots).every((x) => Date.parse(x) >= Date.now() + 59 * 60000));
const farDay = slots.days.find((d) => d.date > addDays(todayIst, 2) && d.date !== dayOff);
const target = farDay.slots[0]; // e.g. 09:00 IST
const nextHalf = new Date(Date.parse(target) + 30 * 60000).toISOString();
const nextHour = new Date(Date.parse(target) + 60 * 60000).toISOString();
const tooBig = await pub.req('GET', `/public/book/${wsSlug}/discovery-call/slots?from=${from}&to=${addDays(from, 90)}&timezone=${TZ}`);
check('range > 62 days -> 400', tooBig.status === 400);

console.log('public booking');
const inviteeEmail = `invitee-${run}@example.com`;
const noAnswer = await pub.req('POST', `/public/book/${wsSlug}/discovery-call`, { startAt: target, timezone: 'Asia/Dubai', name: 'Zara Ali', email: inviteeEmail });
check('required question enforced -> 400', noAnswer.status === 400, noAnswer.data);
const book = await pub.req('POST', `/public/book/${wsSlug}/discovery-call`, {
  startAt: target, timezone: 'Asia/Dubai', name: 'Zara Ali', email: inviteeEmail, phone: '+971 50 123 4567',
  answers: { budget: '50k-2L' }, notes: 'Looking to scale Meta ads',
});
check('booking created', book.status === 201 && book.data.manageToken && book.data.status === 'CONFIRMED' && book.data.canChange, book.data);
const token = book.data.manageToken;
const again = await pub.req('POST', `/public/book/${wsSlug}/discovery-call`, { startAt: target, timezone: TZ, name: 'Late', email: `late-${run}@example.com`, answers: { budget: '< 50k' } });
check('same slot again -> 409', again.status === 409, again.data);

slots = (await pub.req('GET', `/public/book/${wsSlug}/discovery-call/slots?from=${farDay.date}&to=${farDay.date}&timezone=${TZ}`)).data;
const daySlots = slots.days[0]?.slots ?? [];
check('booked slot gone', !daySlots.includes(target));
check('buffer blocks the next slot', !daySlots.includes(nextHalf), daySlots.slice(0, 4));
check('slot after buffer still open', daySlots.includes(nextHour), daySlots.slice(0, 4));

// Race: 5 people grab the same slot at once -> exactly one wins
const raceSlot = daySlots[3];
const race = await Promise.all([0, 1, 2, 3, 4].map((i) =>
  pub.req('POST', `/public/book/${wsSlug}/discovery-call`, { startAt: raceSlot, timezone: TZ, name: `Racer ${i}`, email: `racer${i}-${run}@example.com`, answers: { budget: '2L+' } }),
));
check('race: exactly one booking succeeds', race.filter((r) => r.status === 201).length === 1 && race.filter((r) => r.status === 409).length === 4, race.map((r) => r.status));

console.log('lead created from booking');
const leads = (await owner.req('GET', `/leads?q=${encodeURIComponent('Zara Ali')}`)).data;
const lead = leads.items[0];
check('lead: source BOOKING, stage Meeting booked, owner host', lead?.source === 'BOOKING' && lead.stageId === meetingStage.id && lead.owner?.id === me.id && lead.phone === '+971501234567', lead);
const acts = (await owner.req('GET', `/leads/${lead.id}/activities`)).data.map((a) => a.type);
check('timeline has BOOKING_CREATED', acts.includes('BOOKING_CREATED'), acts);

console.log('emails');
const conf = await waitEmail(inviteeEmail, (b) => b.includes('Confirmed: Discovery Call'));
check('invitee confirmation with calendar invite', !!conf && conf.includes('[Calendar invite attached: REQUEST]') && conf.includes('/booking/'), conf?.slice(0, 400));
check('confirmation shows invitee timezone', !!conf && conf.includes('(Asia/Dubai)'));
const hostMail = await waitEmail(ownerEmail, (b) => b.includes('New booking: Zara Ali'));
check('host notified with answers', !!hostMail && hostMail.includes('Monthly ad budget: 50k-2L') && hostMail.includes('(Asia/Kolkata)'), hostMail?.slice(0, 500));

console.log('manage link: view, reschedule, cancel');
const view = await pub.req('GET', `/public/bookings/${token}`);
check('view booking by link', view.status === 200 && view.data.hostName === 'Olivia Owner' && view.data.bookingPath === `/book/${wsSlug}/discovery-call`, view.data);
const rs = (await pub.req('GET', `/public/book/${wsSlug}/discovery-call/slots?from=${farDay.date}&to=${addDays(farDay.date, 3)}&timezone=${TZ}&reschedule=${token}`)).data;
const allRs = rs.days.flatMap((d) => d.slots);
check('reschedule slots include own current time', allRs.includes(target));
const newTime = allRs.find((x) => Date.parse(x) > Date.parse(target) + 3 * 3600000);
const moved = await pub.req('POST', `/public/bookings/${token}/reschedule`, { startAt: newTime });
check('reschedule', moved.status === 200 && moved.data.startAt === newTime, moved.data);
const upd = await waitEmail(inviteeEmail, (b) => b.includes('Updated: Discovery Call'));
check('reschedule email with updated invite', !!upd && upd.includes('[Calendar invite attached: REQUEST]'));
const freed = (await pub.req('GET', `/public/book/${wsSlug}/discovery-call/slots?from=${farDay.date}&to=${farDay.date}&timezone=${TZ}`)).data.days[0].slots;
check('old time freed after reschedule', freed.includes(target));

console.log('team-created meeting');
const leadB = (await owner.req('POST', '/leads', { firstName: 'Kiran', email: `kiran-${run}@example.com` })).data;
const meetAt = new Date(Date.parse(newTime) + 24 * 3600000).toISOString();
const tb = await owner.req('POST', '/bookings', { leadId: leadB.id, startAt: meetAt, durationMin: 45, locationType: 'PHONE', location: '+91 98100 00000' });
check('create meeting for a lead', tb.status === 201 && tb.data.title === 'Meeting with Kiran' && tb.data.lead.id === leadB.id && tb.data.location === '+91 98100 00000', tb.data);
const overlap = await owner.req('POST', '/bookings', { leadId: leadB.id, startAt: new Date(Date.parse(meetAt) + 15 * 60000).toISOString(), durationMin: 30 });
check('overlapping meeting for same host -> 409 (database rule)', overlap.status === 409, overlap.data);
const kiranMail = await waitEmail(`kiran-${run}@example.com`, (b) => b.includes('Confirmed: Meeting with Kiran'));
check('lead gets invite for team-created meeting', !!kiranMail);
const silent = await owner.req('POST', '/bookings', { leadId: leadB.id, startAt: new Date(Date.parse(meetAt) + 3 * 3600000).toISOString(), durationMin: 30, sendInvite: false, title: 'Internal prep' });
check('meeting without invite', silent.status === 201);
const leadBookings = (await owner.req('GET', `/bookings?leadId=${leadB.id}`)).data;
check('list bookings for a lead', leadBookings.length === 2);
const noShow = await owner.req('PATCH', `/bookings/${silent.data.id}`, { status: 'NO_SHOW' });
check('mark no-show', noShow.status === 200 && noShow.data.status === 'NO_SHOW');
const moveTeam = await owner.req('PATCH', `/bookings/${tb.data.id}`, { startAt: new Date(Date.parse(meetAt) + 60 * 60000).toISOString() });
check('move team meeting', moveTeam.status === 200 && moveTeam.data.startAt === new Date(Date.parse(meetAt) + 60 * 60000).toISOString(), moveTeam.data);

console.log('calendar feed');
const cal = await owner.req('GET', `/calendar?from=${encodeURIComponent(new Date().toISOString())}&to=${encodeURIComponent(new Date(Date.now() + 30 * 86400000).toISOString())}`);
check('calendar lists bookings', cal.status === 200 && cal.data.bookings.length >= 3 && Array.isArray(cal.data.busy), cal.data.bookings?.length);

console.log('cancel by invitee');
const cancel = await pub.req('POST', `/public/bookings/${token}/cancel`, { reason: 'Found another agency' });
check('cancel', cancel.status === 200 && cancel.data.status === 'CANCELLED' && cancel.data.canChange === false);
const cancelMail = await waitEmail(inviteeEmail, (b) => b.includes('Cancelled: Discovery Call'));
check('cancellation email with CANCEL invite + rebook link', !!cancelMail && cancelMail.includes('[Calendar invite attached: CANCEL]') && cancelMail.includes(`/book/${wsSlug}/discovery-call`));
const hostCancel = await waitEmail(ownerEmail, (b) => b.includes('Booking cancelled: Zara Ali'));
check('host told about cancellation with reason', !!hostCancel && hostCancel.includes('Found another agency'));
const again2 = await pub.req('POST', `/public/bookings/${token}/reschedule`, { startAt: newTime });
check("can't reschedule a cancelled booking -> 400", again2.status === 400);

console.log('repeat booker merges into existing lead');
const rb = await pub.req('POST', `/public/book/${wsSlug}/discovery-call`, { startAt: freed[1], timezone: TZ, name: 'Zara Ali', email: inviteeEmail, answers: { budget: '2L+' } });
check('second booking by same person', rb.status === 201, rb.data);
const zaras = (await owner.req('GET', `/leads?q=${encodeURIComponent(inviteeEmail)}`)).data;
check('still one lead for that email', zaras.total === 1);

console.log('google + isolation');
const g = await owner.req('GET', '/integrations/google');
check('google status: not configured on this server', g.status === 200 && g.data.available === false && g.data.connected === false, g.data);
const gc = await owner.req('GET', '/integrations/google/connect');
check('connect without credentials -> 503', gc.status === 503);
const other = client();
const o = await other.req('POST', '/auth/signup', { name: 'Eve', email: `p2-eve-${run}@example.com`, password: 'correct-horse-1', workspaceName: 'Other' });
other.setWs(o.data.workspaces[0].id);
const peek = await other.req('PATCH', `/bookings/${tb.data.id}`, { title: 'hacked' });
check("other workspace can't edit meeting -> 404", peek.status === 404);
const peekCal = await other.req('GET', `/calendar?from=${encodeURIComponent(new Date().toISOString())}&to=${encodeURIComponent(new Date(Date.now() + 30 * 86400000).toISOString())}`);
check('other workspace calendar is empty', peekCal.data.bookings.length === 0);
const peekEt = await other.req('PATCH', `/event-types/${et.data.id}`, { title: 'x' });
check("other workspace can't edit booking page -> 404", peekEt.status === 404);

console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
process.exit(failures ? 1 : 0);
