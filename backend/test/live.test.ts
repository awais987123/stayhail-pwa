/**
 * Live in-app notification delivery (Server-Sent Events + PostgreSQL LISTEN/NOTIFY, migration 0018),
 * tested over real HTTP connections against a running server and the local database:
 * delivery to the right user and to every device, nothing for anyone else, duplicates, rollback,
 * read-state sync across devices, reconnection and recovery of missed notifications, token expiry,
 * heartbeat, the per-account stream cap, the database listener dropping, and shutdown.
 *
 * Fresh *@test.stayhail.local accounts per run; nothing is deleted. Hosts and places are marked
 * verified directly as a fixture (the verification flow is covered by journeys.test.ts).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';

import { SignJWT } from 'jose';
import pg from 'pg';

const tag = randomUUID().slice(0, 8);
process.env.NODE_ENV = 'test';
process.env.DISABLE_RATE_LIMIT = 'true';
process.env.LOG_LEVEL = 'error';
process.env.MAIL_TRANSPORT = 'console';
process.env.REELS_WORKER_ENABLED = 'false';
process.env.LIVE_HEARTBEAT_SECONDS = '1';
process.env.LIVE_MAX_STREAMS_PER_USER = '3';
process.env.SHUTDOWN_GRACE_SECONDS = '3';

const { buildServer } = await import('../src/server.js');
const { pool, asAuthService } = await import('../src/db.js');
const { createSession, findUserById } = await import('../src/auth/service.js');
const { config } = await import('../src/config.js');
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
let base = '';
const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const CITY = `LiveCity-${tag}`;
const ADDRESS = `LIVE-SECRET-ADDRESS-${tag}`;
const HOST_PHONE = '+923007770001';
const PAY_REF = `LIVE-PAYREF-${tag}`;
const PRIVATE = `LIVE-PRIVATE-${tag}`;
const email = (who: string) => `qa-live-${who}-${tag}@test.stayhail.local`;
const day = (n: number) => new Date(Date.now() + n * 86400e3).toISOString().slice(0, 10);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Res = { status: number; body: any };
async function call(method: string, url: string, token?: string | null, body?: unknown): Promise<Res> {
  const res = await fetch(base + url, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed: any = text;
  try { parsed = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, body: parsed };
}

/* ---------- an SSE client, like the app's ---------- */

type Ev = { event: string; data: any; at: number };
type Stream = { status: number; events: Ev[]; raw: () => string; ended: Promise<void>; isEnded: () => boolean; close: () => void; waitFor: (pred: (e: Ev) => boolean, ms?: number) => Promise<Ev> };

async function openStream(token: string | null, extraHeaders: Record<string, string> = {}): Promise<Stream> {
  const ac = new AbortController();
  const res = await fetch(`${base}/v1/notifications/stream`, { headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...extraHeaders }, signal: ac.signal });
  const events: Ev[] = [];
  let raw = '';
  let ended = false;
  const waiters = new Set<() => void>();
  const ping = () => waiters.forEach((w) => w());
  const endedP = (async () => {
    if (!res.ok || !res.body) return;
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const chunk = dec.decode(value, { stream: true });
        raw += chunk;
        buf += chunk;
        let cut: number;
        while ((cut = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, cut);
          buf = buf.slice(cut + 2);
          const ev = block.match(/^event: (.*)$/m)?.[1];
          const data = block.match(/^data: (.*)$/m)?.[1];
          if (ev && data) events.push({ event: ev, data: JSON.parse(data), at: Date.now() });
          ping();
        }
      }
    } catch { /* aborted */ }
    ended = true;
    ping();
  })();
  const waitFor = (pred: (e: Ev) => boolean, ms = 4000) =>
    new Promise<Ev>((resolve, reject) => {
      const check = () => {
        const hit = events.find(pred);
        if (hit) return done(() => resolve(hit));
        if (ended) return done(() => reject(new Error(`stream ended; events: ${events.map((e) => e.event + ':' + (e.data?.type ?? '')).join(', ')}`)));
      };
      const t = setTimeout(() => done(() => reject(new Error(`timed out; events: ${events.map((e) => e.event + ':' + (e.data?.type ?? '')).join(', ')}`))), ms);
      function done(fn: () => void) { clearTimeout(t); waiters.delete(check); fn(); }
      waiters.add(check);
      check();
    });
  return { status: res.status, events, raw: () => raw, ended: endedP, isEnded: () => ended, close: () => ac.abort(), waitFor };
}
const isNote = (type: string, key?: string, id?: string) => (e: Ev) => e.event === 'notification' && e.data.type === type && (!key || e.data.data?.[key] === id);
const count = (s: Stream, type: string, key?: string, id?: string) => s.events.filter(isNote(type, key, id)).length;

/* ---------- accounts and fixtures ---------- */

type Session = { access_token: string; user: { id: string } };
const u: Record<string, Session> = {};
const tok = (who: string) => u[who].access_token;
const props: Record<string, string> = {};

async function signIn(who: string): Promise<Session> {
  const addr = email(who);
  assert.equal((await call('POST', '/auth/otp', null, { email: addr })).status, 202);
  const code = mailbox.filter((m) => m.to === addr).at(-1)!.text.match(/\b(\d{6})\b/)![1];
  const v = await call('POST', '/auth/otp/verify', null, { email: addr, code });
  assert.equal(v.status, 200, JSON.stringify(v.body));
  return v.body.session;
}
async function makeHost(who: string, title: string) {
  assert.equal((await call('POST', '/me/roles', tok(who), { role: 'host' })).status, 204);
  assert.equal((await call('PATCH', '/me/profile', tok(who), { name: `Live ${who}`, phone: HOST_PHONE })).status, 200);
  assert.ok([200, 201].includes((await call('PUT', '/v1/host/profile', tok(who), { host_type: 'individual', business_name: null, operating_cities: [CITY] })).status));
  const p = await call('POST', '/v1/properties', tok(who), { type: 'guest_house', title, address: ADDRESS, city: CITY, country_code: 'PK', capacity: 4, amenities: [] });
  assert.equal(p.status, 201, JSON.stringify(p.body));
  props[who] = p.body.id;
  await owner.query(`update public.host_profiles set verification_status = 'verified' where user_id = $1`, [u[who].user.id]);
  await owner.query(`update public.properties set verification_status = 'verified' where id = $1`, [p.body.id]);
}
async function request(who: string, offset: number) {
  const r = await call('POST', '/v1/requests', tok(who), {
    destination_city: CITY, destination_country_code: 'PK', neighbourhood: null, check_in: day(offset), check_out: day(offset + 2),
    guests: 2, property_type: 'guest_house', amenities: [], budget_amount: 9000, budget_currency: 'PKR',
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id as string;
}
async function offer(host: string, req: string, price = 8000) {
  const o = await call('POST', '/v1/offers', tok(host), { request_id: req, property_id: props[host], nightly_price: price, availability_confirmed: true, cancellation_policy: 'Free until 3 days before', message: PRIVATE });
  assert.equal(o.status, 201, JSON.stringify(o.body));
  return o.body.id as string;
}

before(async () => {
  app = await buildServer();
  await app.listen({ host: '127.0.0.1', port: 0 });
  const addr = app.server.address();
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
  await owner.connect();
  for (const who of ['t', 'h', 'h2', 'x', 'a']) u[who] = await signIn(who);
  // The traveller's second device: a separate session (refresh-token family), issued by the same
  // service as sign-in (a second code within the resend cooldown is not sent again).
  u['t#2'] = await asAuthService(async (db) => createSession(db, (await findUserById(db, u.t.user.id))!, { ip: '127.0.0.2', userAgent: 'second-device' } as any));
  assert.equal((await call('POST', '/me/roles', tok('t'), { role: 'traveller' })).status, 204);
  assert.equal((await call('POST', '/me/roles', tok('x'), { role: 'traveller' })).status, 204);
  await makeHost('h', `Live House ${tag}`);
  await makeHost('h2', `Live Lodge ${tag}`);
  await owner.query(`insert into public.user_roles (user_id, role, status) values ($1, 'admin', 'active')`, [u.a.user.id]);
});
after(async () => {
  if (app.server.listening) await app.close();
  await pool.end();
  await owner.end();
  console.log = realLog;
});

/* ---------- tests ---------- */

test('L01 the stream needs a valid session: no token / forged / tampered → 401; valid → event stream starting with the unread count', async () => {
  assert.equal((await openStream(null)).status, 401);
  assert.equal((await openStream('eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4Iiwicm9sZSI6ImF1dGhlbnRpY2F0ZWQifQ.')).status, 401);
  assert.equal((await openStream(tok('t').slice(0, -4) + 'AAAA')).status, 401);
  const forged = await new SignJWT({ role: 'authenticated' }).setProtectedHeader({ alg: 'HS256' }).setSubject(u.t.user.id)
    .setIssuer('stayhail-api').setAudience('stayhail').setExpirationTime('5m').sign(new TextEncoder().encode('not-the-server-secret-' + tag));
  assert.equal((await openStream(forged)).status, 401, 'token signed with another key');

  const s = await openStream(tok('t'), { origin: 'http://localhost:8081' });
  assert.equal(s.status, 200);
  const ready = await s.waitFor((e) => e.event === 'ready');
  const dbUnread = Number((await owner.query('select count(*) from public.notifications where user_id = $1 and read_at is null', [u.t.user.id])).rows[0].count);
  assert.equal(ready.data.unread, dbUnread);
  assert.match(s.raw(), /^retry: 5000\n\n/);
  s.close();
});

test('L02 full booking lifecycle: each event reaches the right user on every open device at once, and nobody else', async () => {
  const t1 = await openStream(tok('t'));
  const t2 = await openStream(tok('t#2'));
  const h = await openStream(tok('h'));
  const x = await openStream(tok('x'));
  for (const s of [t1, t2, h, x]) await s.waitFor((e) => e.event === 'ready');
  const lat: Record<string, number> = {};
  const timed = async (label: string, action: () => Promise<unknown>, checks: [Stream, (e: Ev) => boolean][]) => {
    const t0 = Date.now();
    await action();
    for (const [s, pred] of checks) lat[label] = Math.max(lat[label] ?? 0, (await s.waitFor(pred)).at - t0);
  };

  let req = '';
  await timed('request → host', async () => (req = await request('t', 30)), [[h, (e) => e.event === 'notification' && e.data.type === 'request_matched']]);
  assert.equal(h.events.find(isNote('request_matched'))!.data.data.request_id, req);
  let off = '';
  await timed('offer → traveller', async () => (off = await offer('h', req)), [[t1, isNote('offer_received')], [t2, isNote('offer_received')]]);
  await timed('traveller counter → host', () => call('POST', `/v1/offers/${off}/counter`, tok('t'), { nightly_price: 7000, message: PRIVATE }), [[h, isNote('offer_countered_by_traveller', 'offer_id', off)]]);
  await timed('host counter → traveller', () => call('POST', `/v1/offers/${off}/counter`, tok('h'), { nightly_price: 7500, message: PRIVATE }), [[t1, isNote('offer_countered', 'offer_id', off)], [t2, isNote('offer_countered', 'offer_id', off)]]);
  let booking = '';
  await timed('accept → host', async () => {
    const a = await call('POST', `/v1/offers/${off}/accept`, tok('t'));
    assert.equal(a.status, 200, JSON.stringify(a.body));
    booking = a.body.id;
  }, [[h, isNote('offer_accepted')]]);
  await timed('host confirms → traveller', () => call('POST', `/v1/bookings/${booking}/host-confirm`, tok('h')), [[t1, isNote('booking_host_confirmed', 'booking_id', booking)], [t2, isNote('booking_host_confirmed', 'booking_id', booking)]]);
  // Reported 5 times at once, then corrected: exactly one event per device.
  await timed('payment reported → both', () => Promise.all(Array.from({ length: 5 }, () => call('POST', `/v1/bookings/${booking}/report-payment`, tok('t'), { reference: PAY_REF }))),
    [[h, isNote('payment_reported', 'booking_id', booking)], [t1, isNote('payment_reported', 'booking_id', booking)], [t2, isNote('payment_reported', 'booking_id', booking)]]);
  await call('POST', `/v1/bookings/${booking}/report-payment`, tok('t'), { reference: PAY_REF + '-2' });
  // Admin confirms 5 times at once: one 200, one event each.
  await timed('payment confirmed → both', async () => {
    const rs = await Promise.all(Array.from({ length: 5 }, () => call('POST', `/admin/bookings/${booking}/confirm-payment`, tok('a'))));
    assert.equal(rs.filter((r) => r.status === 200).length, 1);
  }, [[t1, isNote('booking_confirmed', 'booking_id', booking)], [t2, isNote('booking_confirmed', 'booking_id', booking)], [h, isNote('payment_confirmed', 'booking_id', booking)]]);
  await timed('host cancels → traveller', () => call('POST', `/v1/bookings/${booking}/cancel`, tok('h'), { reason: PRIVATE }), [[t1, isNote('booking_cancelled', 'booking_id', booking)], [t2, isNote('booking_cancelled', 'booking_id', booking)]]);

  await sleep(1000); // let any stray duplicate arrive
  for (const s of [t1, t2]) {
    assert.equal(count(s, 'payment_reported', 'booking_id', booking), 1, 'one payment_reported per device');
    assert.equal(count(s, 'booking_confirmed', 'booking_id', booking), 1, 'one booking_confirmed per device');
  }
  assert.equal(count(h, 'payment_reported', 'booking_id', booking), 1);
  assert.equal(count(h, 'payment_confirmed', 'booking_id', booking), 1);
  assert.equal(count(h, 'booking_cancelled'), 0, 'the canceller is not notified of their own action');
  assert.equal(x.events.filter((e) => e.event === 'notification').length, 0, 'another user receives nothing');

  // Every live event matches a stored row of that user, and carries no private data.
  const forbidden = [HOST_PHONE, ADDRESS, PAY_REF, PRIVATE, email('t'), email('h'), 'dedupe_key', 'user_id'];
  for (const [who, s] of [['t', t1], ['h', h]] as const) {
    for (const e of s.events.filter((ev) => ev.event === 'notification')) {
      const row = (await owner.query('select user_id from public.notifications where id = $1', [e.data.id])).rows[0];
      assert.equal(row?.user_id, u[who].user.id);
      const text = JSON.stringify(e.data);
      for (const f of forbidden) assert.ok(!text.includes(f), `${e.data.type} must not contain ${f}`);
    }
  }
  for (const s of [t1, t2, h, x]) s.close();
  const worst = Math.max(...Object.values(lat));
  console.error(`    live latency (action response → event), ms: ${JSON.stringify(lat)}`);
  assert.ok(worst < 3000, `worst latency ${worst} ms`);
});

test('L03 offer outcomes: withdrawn, declined by host, declined by traveller, and "booked another stay" are delivered', async () => {
  const t = await openStream(tok('t'));
  const h = await openStream(tok('h'));
  const h2 = await openStream(tok('h2'));
  for (const s of [t, h, h2]) await s.waitFor((e) => e.event === 'ready');

  const r1 = await request('t', 40);
  const o1 = await offer('h', r1);
  assert.equal((await call('POST', `/v1/offers/${o1}/status`, tok('h'), { status: 'withdrawn' })).status, 200);
  await t.waitFor(isNote('offer_withdrawn', 'offer_id', o1));

  const r2 = await request('t', 45);
  const o2 = await offer('h', r2);
  assert.equal((await call('POST', `/v1/offers/${o2}/counter`, tok('t'), { nightly_price: 6000, message: null })).status, 200);
  assert.equal((await call('POST', `/v1/offers/${o2}/status`, tok('h'), { status: 'declined' })).status, 200);
  await t.waitFor(isNote('offer_declined_by_host', 'offer_id', o2));

  const r3 = await request('t', 50);
  const o3 = await offer('h', r3);
  assert.equal((await call('POST', `/v1/offers/${o3}/status`, tok('t'), { status: 'declined' })).status, 200);
  await h.waitFor(isNote('offer_declined', 'offer_id', o3));

  const r4 = await request('t', 55);
  const o4 = await offer('h', r4);
  const o5 = await offer('h2', r4);
  assert.equal((await call('POST', `/v1/offers/${o4}/accept`, tok('t'))).status, 200);
  const closed = await h2.waitFor(isNote('offer_not_chosen', 'offer_id', o5));
  assert.equal(closed.data.data.audience, 'host');
  await h.waitFor(isNote('offer_accepted', 'offer_id', o4));
  await sleep(500);
  assert.equal(count(h, 'offer_not_chosen'), 0, 'the chosen host is not told "not chosen"');
  for (const s of [t, h, h2]) s.close();
});

test('L04 reading on one device updates the others (single and "mark all")', async () => {
  const d1 = await openStream(tok('t'));
  const d2 = await openStream(tok('t#2'));
  await d1.waitFor((e) => e.event === 'ready');
  await d2.waitFor((e) => e.event === 'ready');
  const unread = (await call('GET', '/v1/notifications', tok('t'))).body.filter((n: any) => !n.read_at);
  assert.ok(unread.length >= 2);
  assert.equal((await call('POST', `/v1/notifications/${unread[0].id}/read`, tok('t'))).status, 204);
  await d2.waitFor((e) => e.event === 'read');
  const before = d2.events.filter((e) => e.event === 'read').length;
  assert.equal((await call('POST', `/v1/notifications/${unread[0].id}/read`, tok('t'))).status, 204); // already read: no change
  assert.equal((await call('POST', '/v1/notifications/read-all', tok('t'))).status, 204);
  await sleep(800);
  assert.equal(d2.events.filter((e) => e.event === 'read').length, before + 1, 'one signal for mark-all, none for a no-op');
  d1.close();
  d2.close();
});

test('L05 offline then reconnect: nothing is lost (unread count and list include what arrived while disconnected)', async () => {
  const s = await openStream(tok('t'));
  await s.waitFor((e) => e.event === 'ready');
  s.close();
  await s.ended;
  const req = await request('t', 60);
  const off = await offer('h', req); // arrives while the traveller is offline
  const back = await openStream(tok('t'));
  const ready = await back.waitFor((e) => e.event === 'ready');
  assert.ok(ready.data.unread >= 1);
  const list = (await call('GET', '/v1/notifications', tok('t'))).body;
  assert.ok(list.some((n: any) => n.type === 'offer_received' && n.data.offer_id === off && !n.read_at));
  assert.equal(count(back, 'offer_received', 'offer_id', off), 0, 'missed items come from the list, not replayed as live events');
  back.close();
});

test('L06 a rolled-back action sends nothing (stale-price accept)', async () => {
  const h = await openStream(tok('h'));
  await h.waitFor((e) => e.event === 'ready');
  const req = await request('t', 65);
  const off = await offer('h', req);
  const r = await call('POST', `/v1/offers/${off}/accept`, tok('t'), { expected_total: 1 });
  assert.equal(r.status, 409);
  await sleep(1200);
  assert.equal(count(h, 'offer_accepted', 'offer_id', off), 0);
  h.close();
});

test('L07 heartbeat keeps the connection alive; the stream closes when its access token expires', async () => {
  const s = await openStream(tok('x'));
  await s.waitFor((e) => e.event === 'ready');
  await sleep(2300);
  assert.ok((s.raw().match(/: ping\n\n/g) ?? []).length >= 2, 'heartbeat every second in this test');
  s.close();

  const shortLived = await new SignJWT({ role: 'authenticated' }).setProtectedHeader({ alg: 'HS256', typ: 'JWT' }).setSubject(u.x.user.id)
    .setIssuer('stayhail-api').setAudience('stayhail').setIssuedAt().setExpirationTime(Math.floor(Date.now() / 1000) + 2)
    .sign(new TextEncoder().encode(config.JWT_SECRET));
  const e = await openStream(shortLived);
  assert.equal(e.status, 200);
  const bye = await e.waitFor((ev) => ev.event === 'bye', 6000);
  assert.equal(bye.data.reason, 'token_expired');
  await e.ended;
});

test('L08 per-account cap: a 4th stream closes the oldest (cap 3 in this test)', async () => {
  const s = [await openStream(tok('x')), await openStream(tok('x')), await openStream(tok('x'))];
  for (const x of s) await x.waitFor((e) => e.event === 'ready');
  const fourth = await openStream(tok('x'));
  await fourth.waitFor((e) => e.event === 'ready');
  assert.equal((await s[0].waitFor((e) => e.event === 'bye')).data.reason, 'replaced');
  await s[0].ended;
  assert.ok(!s[1].isEnded() && !s[2].isEnded());
  for (const x of [...s, fourth]) x.close();
});

test('L09 if the database listener connection drops, it reconnects, open streams are told to reload, and delivery continues', async () => {
  const t = await openStream(tok('t'));
  await t.waitFor((e) => e.event === 'ready');
  // As the API's own database role (which owns the listener connection; the migration owner may not signal it).
  const killed = await pool.query(`select pg_terminate_backend(pid) from pg_stat_activity where application_name = $1`, [`stayhail-live-${process.pid}`]);
  assert.equal(killed.rowCount, 1, 'this process has exactly one listener connection');
  await t.waitFor((e) => e.event === 'resync', 8000);
  const req = await request('t', 70);
  const off = await offer('h', req);
  await t.waitFor(isNote('offer_received', 'offer_id', off));
  t.close();
});

test('L10 server shutdown ends open streams cleanly (clients reconnect to the restarted server)', async () => {
  const s = await openStream(tok('h'));
  await s.waitFor((e) => e.event === 'ready');
  const t0 = Date.now();
  await app.close();
  // Idle and never-used client sockets (this test's own HTTP pool) are closed after the grace period at most.
  assert.ok(Date.now() - t0 < (config.SHUTDOWN_GRACE_SECONDS + 2) * 1000, `shutdown took ${Date.now() - t0} ms`);
  assert.equal((await s.waitFor((e) => e.event === 'bye')).data.reason, 'shutdown');
  await s.ended;
});
