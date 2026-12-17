/**
 * Notifications for offer and booking events (migration 0015), through the real API against
 * the local database: every event for both roles, deep-link ids, privacy, duplicate
 * prevention under retries and concurrency, and authorization of the notification endpoints.
 *
 * Fresh *@test.stayhail.local accounts per run; nothing is deleted. Host and place are marked
 * verified directly as a fixture (the real verification flow is covered by journeys.test.ts).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';

import pg from 'pg';

const tag = randomUUID().slice(0, 8);
process.env.NODE_ENV = 'test';
process.env.DISABLE_RATE_LIMIT = 'true';
process.env.LOG_LEVEL = 'error';
process.env.MAIL_TRANSPORT = 'console';
process.env.REELS_WORKER_ENABLED = 'false';

const { buildServer } = await import('../src/server.js');
const { pool, asUser } = await import('../src/db.js');
type App = Awaited<ReturnType<typeof buildServer>>;

const mailbox: { to: string; text: string }[] = [];
const realLog = console.log;
console.log = (...args: unknown[]) => {
  const line = args.map(String).join(' ');
  const m = line.match(/\[mail:console\] to=(\S+)/);
  if (m) mailbox.push({ to: m[1], text: line });
  else realLog(...args);
};

let app: App;
const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
type Res = { status: number; body: any; raw: string };
async function call(method: string, url: string, token?: string | null, body?: unknown): Promise<Res> {
  const res = await app.inject({
    method: method as any,
    url,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    payload: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let parsed: any = null;
  try { parsed = res.json(); } catch { parsed = res.body; }
  return { status: res.statusCode, body: parsed, raw: res.body.slice(0, 300) };
}

const CITY = `NotifCity-${tag}`;
const ADDRESS = `NOTIF-SECRET-ADDRESS-${tag}`;
const HOST_PHONE = '+923006660001';
const TRAVELLER_PHONE = '+923006660002';
const PRIVATE_MESSAGE = `PRIVATE-MESSAGE-${tag}`;
const PRIVATE_REASON = `PRIVATE-REASON-${tag}`;
const PAY_REF = `PAYREF-${tag}`;
const email = (who: string) => `qa-notif-${who}-${tag}@test.stayhail.local`;
const day = (n: number) => new Date(Date.now() + n * 86400e3).toISOString().slice(0, 10);

type Session = { access_token: string; user: { id: string; email: string } };
const u: Record<string, Session> = {};
const tok = (who: string) => u[who].access_token;

async function signIn(who: string): Promise<Session> {
  const addr = email(who);
  assert.equal((await call('POST', '/auth/otp', null, { email: addr })).status, 202);
  const code = mailbox.filter((m) => m.to === addr).at(-1)!.text.match(/\b(\d{6})\b/)![1];
  const v = await call('POST', '/auth/otp/verify', null, { email: addr, code });
  assert.equal(v.status, 200, v.raw);
  return v.body.session;
}
const notes = async (who: string) => {
  const r = await call('GET', '/v1/notifications', tok(who));
  assert.equal(r.status, 200, r.raw);
  return r.body as { id: string; type: string; title: string; body: string; data: any; read_at: string | null }[];
};
const ofType = async (who: string, type: string, key: string, id: string) => (await notes(who)).filter((n) => n.type === type && n.data?.[key] === id);

let prop = '';
/** A traveller request in CITY that matches the host's place; returns the request id. */
async function request(who: string, offset: number) {
  const r = await call('POST', '/v1/requests', tok(who), {
    destination_city: CITY, destination_country_code: 'PK', neighbourhood: null,
    check_in: day(offset), check_out: day(offset + 3), guests: 2, property_type: 'guest_house', amenities: [],
    budget_amount: 9000, budget_currency: 'PKR',
  });
  assert.equal(r.status, 201, r.raw);
  return r.body.id as string;
}
async function offer(req: string) {
  const o = await call('POST', '/v1/offers', tok('h'), { request_id: req, property_id: prop, nightly_price: 8000, availability_confirmed: true, cancellation_policy: 'Free until 3 days before', message: PRIVATE_MESSAGE });
  assert.equal(o.status, 201, o.raw);
  return o.body.id as string;
}
async function booking(who: string, offset: number) {
  const req = await request(who, offset);
  const off = await offer(req);
  const a = await call('POST', `/v1/offers/${off}/accept`, tok(who));
  assert.ok([200, 201].includes(a.status), a.raw);
  return { req, off, booking: (a.body.id ?? a.body.booking_id ?? a.body.booking?.id) as string };
}

const s: Record<string, string> = {};

before(async () => {
  app = await buildServer();
  await app.ready();
  await owner.connect();
  for (const who of ['t', 't2', 't3', 't4', 'h', 'x', 'a']) u[who] = await signIn(who);
  for (const who of ['t', 't2', 't3', 't4', 'x']) assert.equal((await call('POST', '/me/roles', tok(who), { role: 'traveller' })).status, 204);
  assert.equal((await call('PATCH', '/me/profile', tok('t'), { name: 'Notif Traveller', phone: TRAVELLER_PHONE })).status, 200);
  assert.equal((await call('POST', '/me/roles', tok('h'), { role: 'host' })).status, 204);
  assert.equal((await call('PATCH', '/me/profile', tok('h'), { name: 'Notif Host', phone: HOST_PHONE })).status, 200);
  const hp = await call('PUT', '/v1/host/profile', tok('h'), { host_type: 'individual', business_name: null, operating_cities: [CITY] });
  assert.ok([200, 201].includes(hp.status), hp.raw);
  const p = await call('POST', '/v1/properties', tok('h'), { type: 'guest_house', title: `Notif House ${tag}`, address: ADDRESS, city: CITY, country_code: 'PK', capacity: 4, amenities: [] });
  assert.equal(p.status, 201, p.raw);
  prop = p.body.id;
  // Fixture: verified host and place (the verification flow itself is covered by journeys.test.ts).
  await owner.query(`update public.host_profiles set verification_status = 'verified' where user_id = $1`, [u.h.user.id]);
  await owner.query(`update public.properties set verification_status = 'verified' where id = $1`, [prop]);
  await owner.query(`insert into public.user_roles (user_id, role, status) values ($1, 'admin', 'active')`, [u.a.user.id]);
});
after(async () => {
  await app.close();
  await pool.end();
  await owner.end();
  console.log = realLog;
});

// ------------------------------------------------------------ lifecycle

test('N01 traveller sends a request → the matching host is notified (deep link to the request)', async () => {
  s.req = await request('t', 40);
  const n = await ofType('h', 'request_matched', 'request_id', s.req);
  assert.equal(n.length, 1);
  assert.equal(n[0].read_at, null);
});

test('N02 host sends an offer → traveller notified once, with the offer and request ids', async () => {
  s.offer = await offer(s.req);
  const n = await ofType('t', 'offer_received', 'offer_id', s.offer);
  assert.equal(n.length, 1);
  assert.equal(n[0].data.request_id, s.req);
  assert.equal(n[0].data.audience, 'traveller');
  assert.match(n[0].body, /Rs 8,000 a night/);
});

test('N03 traveller counters → host notified; host counters back → traveller notified (one per version)', async () => {
  assert.equal((await call('POST', `/v1/offers/${s.offer}/counter`, tok('t'), { nightly_price: 7000, message: PRIVATE_MESSAGE })).status, 200);
  const h = await ofType('h', 'offer_countered_by_traveller', 'offer_id', s.offer);
  assert.equal(h.length, 1);
  assert.equal(h[0].data.audience, 'host');
  assert.equal(h[0].data.request_id, s.req, 'host deep link goes to the request');
  assert.equal((await call('POST', `/v1/offers/${s.offer}/counter`, tok('h'), { nightly_price: 7500, message: PRIVATE_MESSAGE })).status, 200);
  assert.equal((await ofType('t', 'offer_countered', 'offer_id', s.offer)).length, 1);
  assert.equal((await call('POST', `/v1/offers/${s.offer}/counter`, tok('h'), { nightly_price: 7400, message: null })).status, 200);
  assert.equal((await ofType('t', 'offer_countered', 'offer_id', s.offer)).length, 2, 'a second counter is a new event');
});

test('N04 traveller accepts → host notified; accepting again (409) adds nothing', async () => {
  const a = await call('POST', `/v1/offers/${s.offer}/accept`, tok('t'));
  assert.ok([200, 201].includes(a.status), a.raw);
  s.booking = a.body.id ?? a.body.booking_id ?? a.body.booking?.id;
  assert.ok(s.booking, a.raw);
  assert.equal((await call('POST', `/v1/offers/${s.offer}/accept`, tok('t'))).status, 409);
  const n = await ofType('h', 'offer_accepted', 'booking_id', s.booking);
  assert.equal(n.length, 1);
  assert.equal(n[0].data.audience, 'host');
});

test('N05 host confirms → traveller told to pay; confirming again adds nothing', async () => {
  assert.equal((await call('POST', `/v1/bookings/${s.booking}/host-confirm`, tok('h'))).status, 200);
  assert.equal((await call('POST', `/v1/bookings/${s.booking}/host-confirm`, tok('h'))).status, 409);
  const n = await ofType('t', 'booking_host_confirmed', 'booking_id', s.booking);
  assert.equal(n.length, 1);
  assert.match(n[0].body, /Pay Rs/);
});

test('N06 traveller reports payment (5 times at once, then again) → one notification each for traveller and host', async () => {
  const rs = await Promise.all(Array.from({ length: 5 }, () => call('POST', `/v1/bookings/${s.booking}/report-payment`, tok('t'), { reference: PAY_REF })));
  assert.ok(rs.every((r) => r.status === 200), rs.map((r) => r.status).join(','));
  assert.equal((await call('POST', `/v1/bookings/${s.booking}/report-payment`, tok('t'), { reference: PAY_REF + '-corrected' })).status, 200);
  assert.equal((await ofType('h', 'payment_reported', 'booking_id', s.booking)).length, 1);
  assert.equal((await ofType('t', 'payment_reported', 'booking_id', s.booking)).length, 1);
});

test('N07 admin confirms payment (5 at once) → traveller "confirmed", host "payment confirmed", once each', async () => {
  const rs = await Promise.all(Array.from({ length: 5 }, () => call('POST', `/admin/bookings/${s.booking}/confirm-payment`, tok('a'))));
  assert.equal(rs.filter((r) => r.status === 200).length, 1, rs.map((r) => r.status).join(','));
  const t = await ofType('t', 'booking_confirmed', 'booking_id', s.booking);
  const h = await ofType('h', 'payment_confirmed', 'booking_id', s.booking);
  assert.equal(t.length, 1);
  assert.equal(h.length, 1);
  assert.match(h[0].body, /payout: Rs/);
  // The confirmed booking really unlocked contact (the notification only points there).
  assert.equal((await call('GET', `/v1/bookings/${s.booking}/contact`, tok('t'))).status, 200);
});

test('N08 cancellations: the other party is told; an admin cancellation tells both; reason never copied', async () => {
  const b2 = await booking('t2', 50); // traveller cancels
  assert.equal((await call('POST', `/v1/bookings/${b2.booking}/cancel`, tok('t2'), { reason: PRIVATE_REASON })).status, 200);
  assert.equal((await ofType('h', 'booking_cancelled', 'booking_id', b2.booking)).length, 1);
  assert.equal((await ofType('t2', 'booking_cancelled', 'booking_id', b2.booking)).length, 0, 'not told about their own action');
  assert.equal((await call('POST', `/v1/bookings/${b2.booking}/cancel`, tok('t2'), { reason: PRIVATE_REASON })).status, 409);
  assert.equal((await ofType('h', 'booking_cancelled', 'booking_id', b2.booking)).length, 1, 'no duplicate on retry');

  const b3 = await booking('t3', 60); // host cancels
  assert.equal((await call('POST', `/v1/bookings/${b3.booking}/cancel`, tok('h'), { reason: PRIVATE_REASON })).status, 200);
  const t3 = await ofType('t3', 'booking_cancelled', 'booking_id', b3.booking);
  assert.equal(t3.length, 1);
  assert.match(t3[0].body, /cancelled by the host/);
  assert.equal((await ofType('h', 'booking_cancelled', 'booking_id', b3.booking)).length, 0);

  const b4 = await booking('t4', 70); // StayHail (admin) cancels: no admin route, so through the same SQL function the API uses
  await asUser({ userId: u.a.user.id, email: email('a') }, (db) => db.query('select public.cancel_booking($1, $2)', [b4.booking, PRIVATE_REASON]));
  assert.equal((await ofType('t4', 'booking_cancelled', 'booking_id', b4.booking)).length, 1);
  assert.equal((await ofType('h', 'booking_cancelled', 'booking_id', b4.booking)).length, 1);
  assert.match((await ofType('h', 'booking_cancelled', 'booking_id', b4.booking))[0].body, /cancelled by StayHail/);
});

// ------------------------------------------------------------ privacy and integrity

test('N09 no notification contains contact details, the address, the payment reference or free text', async () => {
  const forbidden = [HOST_PHONE, TRAVELLER_PHONE, ADDRESS, PAY_REF, PRIVATE_MESSAGE, PRIVATE_REASON, email('t'), email('h'), email('t2'), email('t3'), email('t4')];
  for (const who of ['t', 't2', 't3', 't4', 'h']) {
    const all = await notes(who);
    assert.ok(all.length >= 1, `${who} has notifications`);
    const text = JSON.stringify(all);
    for (const f of forbidden) assert.ok(!text.includes(f), `${who}'s notifications must not contain ${f}`);
    for (const n of all) assert.ok(!('dedupe_key' in n), 'internal dedupe key is not exposed');
  }
});

test('N10 every booking-event notification row is unique per recipient (DB check)', async () => {
  const dup = await owner.query(
    `select user_id, dedupe_key, count(*) from public.notifications
      where dedupe_key is not null and user_id = any($1) group by 1, 2 having count(*) > 1`,
    [[u.t.user.id, u.t2.user.id, u.t3.user.id, u.t4.user.id, u.h.user.id]]
  );
  assert.deepEqual(dup.rows, []);
  // The unique index refuses a second copy even if a trigger fired twice.
  const k = `test-dedupe-${tag}`;
  await owner.query(`select public.notify_user($1, 'test', 't', 'b', '{}'::jsonb, $2)`, [u.x.user.id, k]);
  await owner.query(`select public.notify_user($1, 'test', 't', 'b', '{}'::jsonb, $2)`, [u.x.user.id, k]);
  assert.equal((await owner.query(`select count(*)::int n from public.notifications where user_id = $1 and dedupe_key = $2`, [u.x.user.id, k])).rows[0].n, 1);
});

// ------------------------------------------------------------ authorization and read state

test('N11 users only see, count and mark their own notifications', async () => {
  const hostNote = (await notes('h'))[0];
  assert.ok(!(await notes('x')).some((n) => n.id === hostNote.id), 'another user never lists it');
  assert.equal((await call('POST', `/v1/notifications/${hostNote.id}/read`, tok('x'))).status, 404, "cannot mark someone else's");
  assert.equal((await notes('h')).find((n) => n.id === hostNote.id)!.read_at, null, 'still unread');
  assert.equal((await call('GET', '/v1/notifications')).status, 401);
  assert.equal((await call('GET', '/v1/notifications/unread-count')).status, 401);
  assert.equal((await call('POST', '/v1/notifications/read-all')).status, 401);
});

test('N12 the database refuses forged or rewritten notifications from a signed-in user', async () => {
  const id = { userId: u.x.user.id, email: email('x') };
  await assert.rejects(
    asUser(id, (db) => db.query(`select public.notify_user($1, 'x', 'x', 'x', '{}'::jsonb, 'x')`, [u.h.user.id])),
    (e: any) => e.code === '42501', 'notify_user is not callable by users'
  );
  await assert.rejects(
    asUser(id, (db) => db.query(`insert into public.notifications (user_id, type, title, body) values ($1, 'x', 'x', 'x')`, [u.h.user.id])),
    (e: any) => e.code === '42501', 'no direct inserts'
  );
  const mine = (await notes('t'))[0];
  await assert.rejects(
    asUser({ userId: u.t.user.id, email: email('t') }, (db) => db.query(`update public.notifications set title = 'changed' where id = $1`, [mine.id])),
    (e: any) => e.code === '42501', 'owners may only set read_at'
  );
});

test('N13 unread count, mark one read (idempotent), mark all read', async () => {
  const before = Number((await call('GET', '/v1/notifications/unread-count', tok('t'))).body.count);
  const list = await notes('t');
  assert.equal(before, list.filter((n) => !n.read_at).length);
  assert.ok(before >= 2);
  const first = list.find((n) => !n.read_at)!;
  assert.equal((await call('POST', `/v1/notifications/${first.id}/read`, tok('t'))).status, 204);
  const readAt = (await notes('t')).find((n) => n.id === first.id)!.read_at;
  assert.ok(readAt);
  assert.equal((await call('POST', `/v1/notifications/${first.id}/read`, tok('t'))).status, 204);
  assert.equal((await notes('t')).find((n) => n.id === first.id)!.read_at, readAt, 'marking again keeps the first read time');
  assert.equal(Number((await call('GET', '/v1/notifications/unread-count', tok('t'))).body.count), before - 1);
  assert.equal((await call('POST', '/v1/notifications/read-all', tok('t'))).status, 204);
  assert.equal(Number((await call('GET', '/v1/notifications/unread-count', tok('t'))).body.count), 0);
  assert.ok((await notes('h')).some((n) => !n.read_at), "another user's unread state is untouched");
});

test('N14 accepting with a stale price is refused and rolls back: no booking, no host notification; the current price is accepted', async () => {
  const req = await request('t4', 100);
  const off = await offer(req); // Rs 8,000 a night
  const seen = (await call('GET', `/v1/offers/${off}`, tok('t4'))).body;
  const staleTotal = Number(seen.total_price);
  const accepted = async () => (await notes('h')).filter((n) => n.type === 'offer_accepted').length;
  const before = await accepted();
  assert.ok(staleTotal > 0, JSON.stringify(seen));
  assert.equal((await call('POST', `/v1/offers/${off}/counter`, tok('h'), { nightly_price: 8500, message: null })).status, 200);
  const stale = await call('POST', `/v1/offers/${off}/accept`, tok('t4'), { expected_total: staleTotal });
  assert.equal(stale.status, 409, stale.raw);
  assert.equal(stale.body.error.code, 'offer_changed');
  assert.equal(Number((await owner.query('select count(*) from public.bookings where offer_id = $1', [off])).rows[0].count), 0, 'nothing was booked');
  assert.equal(await accepted(), before, 'the host was not told about an acceptance that did not happen');
  const fresh = (await call('GET', `/v1/offers/${off}`, tok('t4'))).body;
  const ok = await call('POST', `/v1/offers/${off}/accept`, tok('t4'), { expected_total: Number(fresh.total_price) });
  assert.equal(ok.status, 200, ok.raw);
  assert.equal((await ofType('h', 'offer_accepted', 'booking_id', ok.body.id)).length, 1);
});
