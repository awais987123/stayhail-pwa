/**
 * QA / bug-hunting suite: route sweep, negative input, authorization, contact
 * privacy in every booking state, financial concurrency, suspension, OTP abuse
 * and Reels engagement/upload edge cases.
 *
 * Runs the real API in-process against the local PostgreSQL database in .env
 * (same as e2e.test.ts). Every run creates fresh *@test.stayhail.local accounts
 * and never deletes data. Run:  npm test
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import { type AddressInfo } from 'node:net';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';

import { SignJWT } from 'jose';
import pg from 'pg';

process.env.NODE_ENV = 'test';
process.env.DISABLE_RATE_LIMIT = 'true';
process.env.LOG_LEVEL = 'error';
process.env.MAIL_TRANSPORT = 'console';

const { buildServer } = await import('../src/server.js');
const { pool } = await import('../src/db.js');
const { config } = await import('../src/config.js');
const { reelDirs } = await import('../src/reels/media.js');
type App = Awaited<ReturnType<typeof buildServer>>;

// ---------------------------------------------------------------- helpers
const mailbox: { to: string; text: string }[] = [];
const realLog = console.log;
console.log = (...args: unknown[]) => {
  const line = args.map(String).join(' ');
  const m = line.match(/\[mail:console\] to=(\S+)/);
  if (m) mailbox.push({ to: m[1], text: line });
  else realLog(...args);
};
const lastCode = (email: string) => {
  const mail = [...mailbox].reverse().find((m) => m.to === email);
  assert.ok(mail, `no email sent to ${email}`);
  return mail.text.match(/\b(\d{6})\b/)![1];
};

let app: App;
const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
type Res = { status: number; body: any; raw: string };

async function call(method: string, url: string, token?: string | null, body?: unknown, rawBody?: string): Promise<Res> {
  const hasBody = body !== undefined || rawBody !== undefined;
  const res = await app.inject({
    method: method as any,
    url,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(hasBody ? { 'content-type': 'application/json' } : {}) },
    payload: rawBody ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
  let parsed: any = null;
  try {
    parsed = res.json();
  } catch {
    parsed = res.body;
  }
  return { status: res.statusCode, body: parsed, raw: res.body };
}

async function upload(bucket: string, token: string, bytes: Buffer, filename: string): Promise<Res> {
  const boundary = '----qa' + randomUUID();
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: image/png\r\n\r\n`),
    bytes,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const res = await app.inject({ method: 'POST', url: `/files/${bucket}`, headers: { authorization: `Bearer ${token}`, 'content-type': `multipart/form-data; boundary=${boundary}` }, payload });
  return { status: res.statusCode, body: res.json(), raw: res.body };
}

function reelForm(fields: Record<string, string>, bytes: Buffer, filename = 'tour.mp4') {
  const boundary = '----qareel' + randomUUID();
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: video/mp4\r\n\r\n`), bytes, Buffer.from(`\r\n--${boundary}--\r\n`));
  return { boundary, payload: Buffer.concat(parts) };
}
async function uploadReel(token: string, fields: Record<string, string>, bytes: Buffer): Promise<Res> {
  const { boundary, payload } = reelForm(fields, bytes);
  const res = await app.inject({ method: 'POST', url: '/v1/host/reels', headers: { authorization: `Bearer ${token}`, 'content-type': `multipart/form-data; boundary=${boundary}` }, payload });
  let body: any = null;
  try {
    body = res.json();
  } catch {
    body = res.body;
  }
  return { status: res.statusCode, body, raw: res.body };
}

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const tag = randomUUID().slice(0, 8);
const PASSWORD = 'qa correct horse battery';
const CITY = `QACity-${tag}`;
const ADDRESS = `QA-SECRET-ADDRESS-${tag}`;
const HOST_PHONE = '+923001110000';
const TRAVELLER_PHONE = '+923002220000';
const em = (who: string) => `qa-${who}-${tag}@test.stayhail.local`;

type Session = { access_token: string; refresh_token: string; user: { id: string } };
async function signUp(email: string): Promise<Session> {
  assert.equal((await call('POST', '/auth/register', null, { email, password: PASSWORD })).status, 202);
  const v = await call('POST', '/auth/verify-email', null, { email, code: lastCode(email) });
  assert.equal(v.status, 200, v.raw);
  return v.body.session;
}
const login = async (email: string): Promise<Session> => (await call('POST', '/auth/login', null, { email, password: PASSWORD })).body.session;

/** Anything that looks like an internal leak in an error response. */
const LEAK = /(\bat [\w.<>]+ \(|\.ts:\d+|\.js:\d+|node_modules|postgres:\/\/|\bselect\b .* \bfrom\b|relation "|syntax error at|password_hash|token_hash|JWT_SECRET|OTP_SECRET|DB_APP_PASSWORD|SMTP_PASS|C:\\\\|\/home\/)/i;

const s: Record<string, any> = {};
const nights = 3;
const checkIn = (offsetDays: number) => new Date(Date.now() + offsetDays * 86400e3).toISOString().slice(0, 10);

async function newRequest(t: Session, startOffset = 20) {
  const r = await call('POST', '/v1/requests', t.access_token, {
    destination_city: CITY,
    destination_country_code: 'PK',
    neighbourhood: null,
    check_in: checkIn(startOffset),
    check_out: checkIn(startOffset + nights),
    guests: 2,
    property_type: 'guest_house',
    amenities: [],
    budget_amount: 9000,
    budget_currency: 'PKR',
  });
  assert.equal(r.status, 201, r.raw);
  return r.body.id as string;
}
async function newOffer(h: Session, requestId: string, propertyId: string, price = 8000) {
  const o = await call('POST', '/v1/offers', h.access_token, {
    request_id: requestId,
    property_id: propertyId,
    nightly_price: price,
    availability_confirmed: true,
    cancellation_policy: 'flexible',
    message: null,
  });
  assert.equal(o.status, 201, o.raw);
  return o.body.id as string;
}

before(async () => {
  app = await buildServer();
  await app.ready();
  await owner.connect();

  for (const who of ['t', 't2', 't3', 'h', 'h2', 'a']) s[who] = await signUp(em(who));
  for (const who of ['t', 't2', 't3']) assert.equal((await call('POST', '/me/roles', s[who].access_token, { role: 'traveller' })).status, 204);
  for (const who of ['h', 'h2']) assert.equal((await call('POST', '/me/roles', s[who].access_token, { role: 'host' })).status, 204);
  await owner.query(`insert into public.user_roles (user_id, role, status) values ($1, 'admin', 'active')`, [s.a.user.id]);
  assert.equal((await call('PATCH', '/me/profile', s.h.access_token, { name: 'QA Host', phone: HOST_PHONE })).status, 200);
  assert.equal((await call('PATCH', '/me/profile', s.t.access_token, { name: 'QA Traveller', phone: TRAVELLER_PHONE })).status, 200);

  // Verified host + property (through the real verification flow).
  for (const who of ['h', 'h2']) {
    await call('PUT', '/v1/host/profile', s[who].access_token, { host_type: 'individual', business_name: null, operating_cities: [CITY] });
    const prop = await call('POST', '/v1/properties', s[who].access_token, { type: 'guest_house', title: `QA House ${who}`, address: `${ADDRESS}-${who}`, city: CITY, country_code: 'PK', capacity: 4, amenities: [] });
    assert.equal(prop.status, 201, prop.raw);
    s[`${who}Prop`] = prop.body.id;
    const doc = (await upload('verification-docs', s[who].access_token, PNG, 'cnic.png')).body.path;
    s[`${who}Doc`] = doc;
    for (const subject of [{ subject_type: 'host', property_id: null }, { subject_type: 'property', property_id: prop.body.id }])
      assert.equal((await call('POST', '/v1/verification-requests', s[who].access_token, { ...subject, document_type: 'cnic', document_path: doc })).status, 201);
  }
  const pending = (await call('GET', '/admin/verification?status=pending', s.a.access_token)).body.filter((c: any) => [s.h.user.id, s.h2.user.id].includes(c.user_id) || [s.hProp, s.h2Prop].includes(c.property_id));
  assert.equal(pending.length, 4);
  for (const c of pending) assert.equal((await call('POST', `/admin/verification/${c.id}/decide`, s.a.access_token, { approve: true, reason: 'QA ok' })).status, 200);

  s.req = await newRequest(s.t);
  s.offer = await newOffer(s.h, s.req, s.hProp);
});

after(async () => {
  await app.close();
  await pool.end();
  await owner.end();
  console.log = realLog;
});

// ======================================================= 1. route inventory
const SRC = path.resolve(import.meta.dirname, '../src');
function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? sourceFiles(p) : p.endsWith('.ts') ? [p] : [];
  });
}
const ROUTES = [
  ...new Set(
    sourceFiles(SRC).flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/app\.(get|post|put|patch|delete)\(\s*['`]([^'`]+)['`]/g)].map((m) => `${m[1].toUpperCase()} ${m[2]}`)
    )
  ),
].sort();

/** Routes that are deliberately reachable without a session. */
const PUBLIC = new Set([
  'GET /health',
  'POST /auth/register', 'POST /auth/verify-email', 'POST /auth/resend-verification', 'POST /auth/login', 'POST /auth/otp', 'POST /auth/otp/verify',
  'POST /auth/password/forgot', 'POST /auth/password/reset', 'POST /auth/refresh', 'POST /auth/logout', 'POST /auth/phone/otp', 'POST /auth/phone/otp/verify',
  'GET /files/property-media/:owner/:file', 'GET /files/signed',
  'GET /v1/reels', 'GET /v1/reels/:id', 'GET /v1/reels/:id/video', 'GET /v1/reels/:id/thumbnail', 'GET /v1/reels/:id/original',
  'POST /v1/reels/:id/view', 'POST /v1/reels/:id/share',
]);

/** Idempotent removals: succeeding on a record that does not exist changes nothing. */
const IDEMPOTENT_DELETES = new Set(['DELETE /v1/reels/:id/like', 'DELETE /v1/reels/:id/save']);
// Long-lived responses: with a valid session they stay open by design, so an in-process request never
// completes. Signed out they are swept like every other route (401); signed in they are tested over
// real connections in live.test.ts (L01–L10).
const STREAMING = new Set(['GET /v1/notifications/stream']);

const fill = (route: string, id: string) =>
  route.replace(':key', 'platform_fee').replace(':bucket', 'property-media').replace(':owner', randomUUID()).replace(':file', 'x.png').replaceAll(':id', id);
const methodOf = (r: string) => r.split(' ')[0];
const urlOf = (r: string) => r.split(' ')[1];
const hasBody = (m: string) => ['POST', 'PUT', 'PATCH'].includes(m);

describe('1. route inventory and sweep', () => {
  test('every route found in the source is registered (109 expected)', () => {
    assert.ok(ROUTES.length >= 109, `found ${ROUTES.length} routes`);
    for (const r of ROUTES) assert.ok(app.hasRoute({ method: methodOf(r) as any, url: urlOf(r) }), `not registered: ${r}`);
  });

  test('without a session: protected routes 401, public routes never 5xx', async () => {
    const bad: string[] = [];
    for (const r of ROUTES) {
      const m = methodOf(r);
      const res = await call(m, fill(urlOf(r), randomUUID()), null, hasBody(m) ? {} : undefined);
      if (res.status >= 500 && !(res.status === 501 && res.body?.error?.code === 'sms_not_configured')) bad.push(`${r} → ${res.status}`);
      else if (!PUBLIC.has(r) && res.status !== 401) bad.push(`${r} → ${res.status} (expected 401)`);
    }
    assert.deepEqual(bad, []);
  });

  test('expired, unsigned (alg=none) and wrong-audience tokens are rejected everywhere', async () => {
    const key = new TextEncoder().encode(config.JWT_SECRET);
    const base = () => new SignJWT({ role: 'authenticated' }).setProtectedHeader({ alg: 'HS256' }).setSubject(s.t.user.id).setIssuer('stayhail-api');
    const expired = await base().setAudience('stayhail').setIssuedAt(Math.floor(Date.now() / 1000) - 7200).setExpirationTime(Math.floor(Date.now() / 1000) - 3600).sign(key);
    const wrongAud = await base().setAudience('stayhail-file').setExpirationTime('5m').sign(key);
    const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: s.t.user.id, role: 'authenticated', iss: 'stayhail-api', aud: 'stayhail', exp: 9999999999 })).toString('base64url')}.`;
    for (const tok of [expired, wrongAud, none]) {
      for (const url of ['/v1/requests', '/me/profile', '/admin/overview', '/v1/host/reels', '/auth/user']) assert.equal((await call('GET', url, tok)).status, 401, url);
    }
  });

  test('signed-in sweep: nonexistent ids, bad ids, empty/garbage/malformed bodies never cause 5xx or leaks', async () => {
    const bad: string[] = [];
    const tokens = [s.t.access_token, s.h.access_token, s.a.access_token];
    const garbage = { id: [1, { x: null }], nightly_price: 'abc', status: 42, email: { $ne: 1 }, reference: 'x'.repeat(5000), check_in: 'yesterday' };
    for (const r of ROUTES.filter((x) => !STREAMING.has(x))) {
      const m = methodOf(r);
      for (const token of tokens) {
        const variants: [string, unknown, string?][] = [
          [fill(urlOf(r), randomUUID()), hasBody(m) ? {} : undefined],
          [fill(urlOf(r), 'not-a-uuid'), hasBody(m) ? {} : undefined],
          [fill(urlOf(r), "1' or '1'='1"), undefined],
        ];
        if (hasBody(m)) variants.push([fill(urlOf(r), randomUUID()), garbage], [fill(urlOf(r), randomUUID()), undefined, '{"broken": '], [fill(urlOf(r), randomUUID()), undefined, '[]']);
        for (const [url, body, raw] of variants) {
          const res = await call(m, url, token, body, raw);
          if (res.status === 501 && res.body?.error?.code === 'sms_not_configured') continue; // phone sign-in deliberately unavailable
          if (res.status >= 500) bad.push(`${r} ${url.slice(0, 60)} → ${res.status} ${res.raw.slice(0, 120)}`);
          else if (res.status >= 400 && LEAK.test(res.raw)) bad.push(`${r} leaks: ${res.raw.slice(0, 160)}`);
          // A mutation on a record that does not exist must never report success.
          else if (m !== 'GET' && res.status < 300 && /:id/.test(urlOf(r)) && !PUBLIC.has(r) && !IDEMPOTENT_DELETES.has(r)) bad.push(`${r} ${url.slice(0, 60)} → ${res.status} on a nonexistent record`);
        }
      }
    }
    assert.deepEqual(bad, []);
  });

  test('every /admin route refuses travellers and hosts (403)', async () => {
    const bad: string[] = [];
    for (const r of ROUTES.filter((x) => urlOf(x).startsWith('/admin') && x !== 'GET /admin/me')) {
      for (const tok of [s.t.access_token, s.h.access_token]) {
        const res = await call(methodOf(r), fill(urlOf(r), randomUUID()), tok, hasBody(methodOf(r)) ? { approve: true, status: 'suspended', value: { percent: 0 }, reference: 'x', reason: 'x' } : undefined);
        if (res.status !== 403) bad.push(`${r} → ${res.status}`);
      }
    }
    assert.deepEqual(bad, []);
  });

  test('pagination/limit parameters are validated', async () => {
    for (const q of ['limit=0', 'limit=21', 'limit=-1', 'limit=abc', 'cursor=not-a-cursor']) assert.equal((await call('GET', `/v1/reels?${q}`)).status, 400, q);
    assert.equal((await call('GET', '/v1/reels?limit=20')).status, 200);
    assert.equal((await call('GET', '/v1/me/saved-reels?limit=21', s.t.access_token)).status, 400);
  });
});

// ============================================================ 2. auth abuse
describe('2. authentication abuse', () => {
  test('email OTP: wrong codes are capped, then even the right code fails; codes are single-use; expired codes fail', async () => {
    const e = em('otp');
    assert.equal((await call('POST', '/auth/otp', null, { email: e })).status, 202);
    const good = lastCode(e);
    const wrong = good === '000000' ? '111111' : '000000';
    let lastWrong = 0;
    for (let i = 0; i < 6; i++) lastWrong = (await call('POST', '/auth/otp/verify', null, { email: e, code: wrong })).status;
    assert.equal(lastWrong, 400);
    assert.equal((await call('POST', '/auth/otp/verify', null, { email: e, code: good })).status, 400, 'brute force cap must also lock out the real code');

    // single use
    await owner.query(`update auth.one_time_codes set created_at = now() - interval '1 hour' where user_id = (select id from auth.users where email = $1)`, [e]);
    assert.equal((await call('POST', '/auth/otp', null, { email: e })).status, 202);
    const code2 = lastCode(e);
    assert.equal((await call('POST', '/auth/otp/verify', null, { email: e, code: code2 })).status, 200);
    assert.equal((await call('POST', '/auth/otp/verify', null, { email: e, code: code2 })).status, 400, 'a used code cannot be replayed');

    // expiry
    await owner.query(`update auth.one_time_codes set created_at = now() - interval '1 hour' where user_id = (select id from auth.users where email = $1)`, [e]);
    assert.equal((await call('POST', '/auth/otp', null, { email: e })).status, 202);
    const code3 = lastCode(e);
    await owner.query(`update auth.one_time_codes set expires_at = now() - interval '1 second' where user_id = (select id from auth.users where email = $1) and consumed_at is null`, [e]);
    assert.equal((await call('POST', '/auth/otp/verify', null, { email: e, code: code3 })).status, 400, 'an expired code fails');
  });

  test('OTP request for a new email is silently rate limited (no flood of codes)', async () => {
    const e = em('flood');
    for (let i = 0; i < 4; i++) assert.equal((await call('POST', '/auth/otp', null, { email: e })).status, 202);
    const sent = mailbox.filter((m) => m.to === e).length;
    assert.equal(sent, 1, 'only one code inside the resend window');
  });

  test('refresh after logout and concurrent refresh with one token', async () => {
    const sess = await login(em('t2'));
    const results = await Promise.all(Array.from({ length: 5 }, () => call('POST', '/auth/refresh', null, { refresh_token: sess.refresh_token })));
    assert.equal(results.filter((r) => r.status === 200).length, 1, 'a refresh token rotates exactly once');
    assert.ok(results.every((r) => r.status === 200 || r.status === 401), results.map((r) => `${r.status}:${r.body?.error?.code ?? ''}`).join(' '));
  });

  test('a token for a user that no longer has a profile cannot read anything', async () => {
    const key = new TextEncoder().encode(config.JWT_SECRET);
    const ghost = await new SignJWT({ role: 'authenticated' }).setProtectedHeader({ alg: 'HS256' }).setSubject(randomUUID()).setIssuer('stayhail-api').setAudience('stayhail').setExpirationTime('5m').sign(key);
    const prof = await call('GET', '/me/profile', ghost);
    assert.ok(prof.status === 404 || (prof.status === 200 && prof.body === null), `${prof.status} ${prof.raw}`);
    assert.deepEqual((await call('GET', '/v1/requests', ghost)).body, []);
    assert.equal((await call('GET', '/admin/overview', ghost)).status, 403);
  });
});

// ================================================= 3. cross-user isolation
describe('3. cross-user authorization', () => {
  test('another traveller and another host cannot read or act on this request/offer', async () => {
    const { t2, h2 } = s;
    assert.equal((await call('GET', `/v1/requests/${s.req}`, t2.access_token)).status, 404);
    assert.deepEqual((await call('GET', `/v1/requests/${s.req}/offers`, t2.access_token)).body, []);
    assert.equal((await call('GET', `/v1/offers/${s.offer}`, t2.access_token)).status, 404);
    assert.equal((await call('GET', `/v1/offers/${s.offer}`, h2.access_token)).status, 404);
    assert.ok([403, 404].includes((await call('POST', `/v1/offers/${s.offer}/accept`, t2.access_token)).status));
    assert.ok([403, 404].includes((await call('POST', `/v1/offers/${s.offer}/counter`, t2.access_token, { nightly_price: 1, message: null })).status));
    assert.ok([403, 404].includes((await call('POST', `/v1/offers/${s.offer}/counter`, h2.access_token, { nightly_price: 1, message: null })).status));
    assert.ok([403, 404].includes((await call('POST', `/v1/offers/${s.offer}/status`, h2.access_token, { status: 'withdrawn' })).status));
    assert.equal((await call('POST', '/v1/offers', h2.access_token, { request_id: s.req, property_id: s.hProp, nightly_price: 1, availability_confirmed: true, cancellation_policy: 'x', message: null })).status, 403);
    assert.equal((await call('POST', '/v1/offers', s.t.access_token, { request_id: s.req, property_id: s.hProp, nightly_price: 1, availability_confirmed: true, cancellation_policy: 'x', message: null })).status, 403);
    assert.equal((await call('GET', `/v1/properties/${s.hProp}`, h2.access_token)).status, 404);
    assert.notEqual((await call('POST', `/v1/properties/${s.hProp}/media`, h2.access_token, { media_path: `${s.h2.user.id}/x.png`, sort_order: 0 })).status, 201);
    assert.equal((await call('POST', '/files/sign', h2.access_token, { bucket: 'verification-docs', path: s.hDoc })).status, 404, 'other host cannot open private documents');
    assert.equal((await call('POST', '/files/sign', s.t.access_token, { bucket: 'verification-docs', path: s.hDoc })).status, 404);
  });

  test('offer prices are validated (no zero, negative, absurd or non-numeric prices)', async () => {
    for (const price of [0, -1, 'abc', 1e13, null]) {
      const r = await call('POST', `/v1/offers/${s.offer}/counter`, s.t.access_token, { nightly_price: price, message: null });
      assert.equal(r.status, 400, `counter ${price} → ${r.status}`);
    }
    const reqId = await newRequest(s.t3, 60);
    for (const price of [0, -500, 1e13]) {
      const r = await call('POST', '/v1/offers', s.h2.access_token, { request_id: reqId, property_id: s.h2Prop, nightly_price: price, availability_confirmed: true, cancellation_policy: 'flexible', message: null });
      assert.equal(r.status, 400, `offer ${price} → ${r.status}`);
    }
    s.t3Req = reqId;
  });
});

// ================================== 4. booking, money and contact privacy
const contact = async (who: Session, bookingId = s.booking) => (await call('GET', `/v1/bookings/${bookingId}/contact`, who.access_token)).status;
async function assertNoContactLeak(stage: string, bookingId = s.booking) {
  const needles = [HOST_PHONE, TRAVELLER_PHONE, em('h'), em('t'), `${ADDRESS}-h`];
  const reads: [Session, string][] = [
    [s.t, `/v1/bookings/${bookingId}`], [s.t, '/v1/bookings'], [s.t, `/v1/offers/${s.offer}`], [s.t, `/v1/requests/${s.req}/offers`], [s.t, `/v1/properties/${s.hProp}`],
    [s.t, `/v1/properties/${s.hProp}/card`], [s.t, `/v1/bookings/${bookingId}/payment`], [s.t, '/v1/notifications'], [s.t, `/v1/requests/${s.req}/messages`],
    [s.h, `/v1/bookings/${bookingId}`], [s.h, '/v1/bookings'], [s.h, '/v1/host/matches'], [s.h, '/v1/host/offers'], [s.h, `/v1/requests/${s.req}`],
    [s.h, `/v1/bookings/${bookingId}/payout`], [s.h, '/v1/notifications'], [s.h, `/v1/requests/${s.req}/messages`],
  ];
  for (const [who, url] of reads) {
    const r = await call('GET', url, who.access_token);
    const own = who === s.t ? [TRAVELLER_PHONE, em('t')] : [HOST_PHONE, em('h'), `${ADDRESS}-h`];
    const leaked = needles.filter((n) => !own.includes(n) && r.raw.includes(n));
    assert.deepEqual(leaked, [], `${stage}: ${url} leaked ${leaked.join(',')}`);
  }
}

describe('4. booking lifecycle: concurrency, money and contact privacy', () => {
  test('concurrent accepts create exactly one booking', async () => {
    assert.equal(await contact(s.t, randomUUID()), 404);
    const results = await Promise.all(Array.from({ length: 6 }, () => call('POST', `/v1/offers/${s.offer}/accept`, s.t.access_token)));
    const ok = results.filter((r) => r.status === 200);
    assert.equal(ok.length, 1, results.map((r) => `${r.status}:${r.body?.error?.code ?? ''}`).join(' '));
    assert.ok(results.every((r) => r.status === 200 || r.status === 409), 'losers get a clean 409');
    s.booking = ok[0].body.id;
    assert.equal((await owner.query('select count(*)::int n from public.bookings where offer_id = $1', [s.offer])).rows[0].n, 1);
  });

  test('stored amounts are consistent and computed by the server', async () => {
    const b = (await owner.query('select * from public.bookings where id = $1', [s.booking])).rows[0];
    const pct = Number((await owner.query(`select value->>'percent' p from public.platform_config where key = 'platform_fee'`)).rows[0].p);
    const sub = 8000 * nights;
    assert.equal(Number(b.nights), nights);
    assert.equal(Number(b.subtotal_amount), sub);
    assert.equal(Number(b.fees_amount), Math.round(sub * 0.05 * 100) / 100, 'traveller fee is 5%');
    assert.equal(Number(b.total_price), sub + Number(b.fees_amount));
    assert.equal(Number(b.platform_fee_amount), Math.round(sub * (pct / 100) * 100) / 100, `host commission is ${pct}%`);
    assert.equal(Number(b.host_payable_amount), sub - Number(b.platform_fee_amount));
    s.payable = Number(b.host_payable_amount);
    s.total = Number(b.total_price);
  });

  test('pending_host_confirmation: locked for both, nothing leaks, payment cannot be reported yet', async () => {
    assert.equal(await contact(s.t), 403);
    assert.equal(await contact(s.h), 403);
    assert.equal(await contact(s.t2), 404);
    assert.equal(await contact(s.h2), 404);
    assert.equal(await contact(s.a), 404);
    await assertNoContactLeak('pending_host_confirmation');
    assert.equal((await call('POST', `/v1/bookings/${s.booking}/report-payment`, s.t.access_token, { reference: 'EARLY' })).status, 409);
    assert.ok([403, 404].includes((await call('POST', `/v1/bookings/${s.booking}/host-confirm`, s.h2.access_token)).status));
    assert.ok([403, 404].includes((await call('GET', `/v1/bookings/${s.booking}`, s.t2.access_token)).status));
  });

  test('concurrent host confirmations succeed once', async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => call('POST', `/v1/bookings/${s.booking}/host-confirm`, s.h.access_token)));
    assert.equal(results.filter((r) => r.status === 200).length, 1, results.map((r) => r.status).join(','));
    assert.ok(results.every((r) => r.status < 500));
    assert.equal((await owner.query('select status from public.bookings where id = $1', [s.booking])).rows[0].status, 'pending_payment');
    assert.equal(await contact(s.t), 403);
    assert.equal(await contact(s.h), 403);
    await assertNoContactLeak('pending_payment');
  });

  test('payment reporting: only the traveller, one payment row, still locked', async () => {
    assert.ok([403, 404].includes((await call('POST', `/v1/bookings/${s.booking}/report-payment`, s.h.access_token, { reference: 'HOST' })).status));
    assert.ok([403, 404].includes((await call('POST', `/v1/bookings/${s.booking}/report-payment`, s.t2.access_token, { reference: 'T2' })).status));
    assert.equal((await call('POST', `/v1/bookings/${s.booking}/report-payment`, s.t.access_token, { reference: '' })).status, 400);
    const results = await Promise.all(['R1', 'R2', 'R3', 'R4'].map((ref) => call('POST', `/v1/bookings/${s.booking}/report-payment`, s.t.access_token, { reference: `QA-${ref}` })));
    assert.ok(results.every((r) => r.status < 500), results.map((r) => r.status).join(','));
    const pay = (await owner.query('select * from public.payments where booking_id = $1', [s.booking])).rows;
    assert.equal(pay.length, 1);
    assert.equal(pay[0].status, 'reported');
    assert.equal(Number(pay[0].amount), s.total, 'payment amount is the server-computed total');
    assert.equal(await contact(s.t), 403);
    assert.equal(await contact(s.h), 403);
    await assertNoContactLeak('payment reported');
  });

  test('concurrent admin payment confirmations: one confirmation, one payout', async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => call('POST', `/admin/bookings/${s.booking}/confirm-payment`, s.a.access_token)));
    assert.equal(results.filter((r) => r.status === 200).length, 1, results.map((r) => `${r.status}:${r.body?.error?.code ?? ''}`).join(' '));
    assert.ok(results.every((r) => r.status < 500));
    const pay = (await owner.query('select * from public.payments where booking_id = $1', [s.booking])).rows;
    const payouts = (await owner.query('select * from public.payouts where booking_id = $1', [s.booking])).rows;
    assert.equal(pay.length, 1);
    assert.equal(pay[0].status, 'confirmed');
    assert.equal(payouts.length, 1, 'exactly one payout');
    assert.equal(Number(payouts[0].amount), s.payable, 'payout = host payable amount');
    assert.equal((await owner.query('select status from public.bookings where id = $1', [s.booking])).rows[0].status, 'confirmed');
    assert.equal((await call('POST', `/v1/bookings/${s.booking}/report-payment`, s.t.access_token, { reference: 'AFTER' })).status, 409, 'cannot re-report after confirmation');
  });

  test('confirmed: contact visible to both parties only', async () => {
    const forT = await call('GET', `/v1/bookings/${s.booking}/contact`, s.t.access_token);
    const forH = await call('GET', `/v1/bookings/${s.booking}/contact`, s.h.access_token);
    assert.equal(forT.status, 200);
    assert.equal(forT.body.phone, HOST_PHONE);
    assert.equal(forT.body.property_address, `${ADDRESS}-h`);
    assert.equal(forH.status, 200);
    assert.equal(forH.body.phone, TRAVELLER_PHONE);
    assert.equal(await contact(s.t2), 404);
    assert.equal(await contact(s.h2), 404);
    assert.equal(await contact(s.a), 404);
    assert.equal((await call('GET', `/v1/properties/${s.hProp}`, s.t.access_token)).body.address, null, 'property route still never shows the address');
  });

  test('concurrent payout marking pays once; nothing can be confirmed twice', async () => {
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => call('POST', `/admin/bookings/${s.booking}/payout-paid`, s.a.access_token, { reference: `QA-PAYOUT-${i}` })));
    assert.equal(results.filter((r) => r.status === 200 || r.status === 204).length, 1, results.map((r) => r.status).join(','));
    assert.ok(results.every((r) => r.status < 500));
    const payouts = (await owner.query('select * from public.payouts where booking_id = $1', [s.booking])).rows;
    assert.equal(payouts.length, 1);
    assert.equal(payouts[0].status, 'paid');
    assert.equal((await call('POST', `/admin/bookings/${s.booking}/confirm-payment`, s.a.access_token)).status, 409);
    assert.ok([409].includes((await call('POST', `/admin/bookings/${s.booking}/payout-paid`, s.a.access_token, { reference: 'AGAIN' })).status));
  });

  test('completed and cancelled bookings lock contact again', async () => {
    await owner.query(`update public.bookings set status = 'completed' where id = $1`, [s.booking]);
    assert.equal(await contact(s.t), 403);
    assert.equal(await contact(s.h), 403);
    await owner.query(`update public.bookings set status = 'cancelled' where id = $1`, [s.booking]);
    assert.equal(await contact(s.t), 403);
    assert.equal(await contact(s.h), 403);
    await owner.query(`update public.bookings set status = 'confirmed' where id = $1`, [s.booking]);
  });
});

// ============================================================ 5. suspension
describe('5. suspended accounts', () => {
  test('suspended traveller: sessions end and no write action works; restore brings access back', async () => {
    const offer = await newOffer(s.h2, s.t3Req, s.h2Prop, 7000);
    const t3 = await login(em('t3'));
    assert.equal((await call('POST', `/admin/users/${t3.user.id}/status`, s.a.access_token, { status: 'suspended' })).status, 204);

    assert.equal((await call('POST', '/auth/refresh', null, { refresh_token: t3.refresh_token })).status, 401, 'refresh tokens are revoked');
    const blocked: [string, string, unknown?][] = [
      ['POST', `/v1/offers/${offer}/accept`],
      ['POST', `/v1/offers/${offer}/counter`, { nightly_price: 6000, message: null }],
      ['POST', '/v1/requests', { destination_city: CITY, destination_country_code: 'PK', neighbourhood: null, check_in: checkIn(90), check_out: checkIn(92), guests: 1, property_type: null, amenities: [], budget_amount: 5000, budget_currency: 'PKR' }],
      ['POST', `/v1/requests/${s.t3Req}/messages`, { body: 'hi' }],
      ['PATCH', '/me/profile', { name: 'Changed' }],
      ['POST', '/me/roles', { role: 'host' }],
    ];
    const notBlocked: string[] = [];
    for (const [m, url, body] of blocked) {
      const r = await call(m, url, t3.access_token, body);
      if (r.status !== 403 || r.body?.error?.code !== 'account_suspended') notBlocked.push(`${m} ${url} → ${r.status} ${r.body?.error?.code ?? ''}`);
    }
    assert.deepEqual(notBlocked, []);
    assert.equal((await call('GET', '/v1/requests', t3.access_token)).status, 200, 'reading own data still works');
    assert.equal((await call('POST', '/v1/support-cases', t3.access_token, { type: 'other', description: 'Please review my suspension', booking_id: null })).status, 201, 'a suspended user can still contact support');
    assert.equal((await owner.query(`select status from public.offers where id = $1`, [offer])).rows[0].status, 'sent', 'the offer was not accepted');
    assert.equal((await owner.query('select count(*)::int n from public.bookings where offer_id = $1', [offer])).rows[0].n, 0, 'no booking was created');

    assert.equal((await call('POST', `/admin/users/${t3.user.id}/status`, s.a.access_token, { status: 'active' })).status, 204);
    const back = await login(em('t3'));
    assert.equal((await call('POST', `/v1/offers/${offer}/counter`, back.access_token, { nightly_price: 6500, message: null })).status, 200);
  });

  test('suspended host cannot offer, confirm or upload', async () => {
    const h2 = await login(em('h2'));
    const reqId = await newRequest(s.t2, 120);
    assert.equal((await call('POST', `/admin/users/${h2.user.id}/status`, s.a.access_token, { status: 'suspended' })).status, 204);
    const offer = await call('POST', '/v1/offers', h2.access_token, { request_id: reqId, property_id: s.h2Prop, nightly_price: 5000, availability_confirmed: true, cancellation_policy: 'flexible', message: null });
    assert.equal(offer.status, 403);
    const up = await upload('property-media', h2.access_token, PNG, 'p.png');
    assert.equal(up.status, 403);
    assert.equal((await call('POST', `/admin/users/${h2.user.id}/status`, s.a.access_token, { status: 'active' })).status, 204);
  });

  test('suspending an admin account also removes admin access', async () => {
    // Documented behaviour: suspension applies to every role of the account, including admin.
    const a2 = await signUp(em('a2'));
    await owner.query(`insert into public.user_roles (user_id, role, status) values ($1, 'admin', 'active')`, [a2.user.id]);
    assert.equal((await call('POST', `/admin/users/${a2.user.id}/status`, s.a.access_token, { status: 'suspended' })).status, 204);
    assert.equal((await call('GET', '/admin/overview', a2.access_token)).status, 403);
  });
});

// ======================================================= 6. reels edge cases
describe('6. reels edge cases', () => {
  test('corrupted MP4 (valid header, truncated body) is rejected and leaves no record', async () => {
    const before = (await owner.query('select count(*)::int n from public.property_reels where property_id = $1', [s.hProp])).rows[0].n;
    const corrupt = Buffer.concat([Buffer.from('000000206674797069736f6d0000020069736f6d69736f32617663316d703431', 'hex'), Buffer.alloc(4096, 7)]);
    const r = await uploadReel(s.h.access_token, { property_id: s.hProp, caption: 'corrupt' }, corrupt);
    assert.ok([415, 422].includes(r.status), `${r.status} ${r.raw}`);
    assert.ok(!LEAK.test(r.raw), r.raw);
    const after = (await owner.query('select count(*)::int n from public.property_reels where property_id = $1', [s.hProp])).rows[0].n;
    assert.equal(after, before);
  });

  test('an interrupted upload leaves no record and no temp file', async () => {
    const tmpBefore = new Set(readdirSync(reelDirs.tmp));
    const before = (await owner.query('select count(*)::int n from public.property_reels where property_id = $1', [s.hProp])).rows[0].n;
    await app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = app.server.address() as AddressInfo;
    const { boundary, payload } = reelForm({ property_id: s.hProp, caption: 'interrupted' }, Buffer.alloc(2 * 1024 * 1024, 1));
    await new Promise<void>((resolve) => {
      const req = http.request({ host: '127.0.0.1', port, method: 'POST', path: '/v1/host/reels', headers: { authorization: `Bearer ${s.h.access_token}`, 'content-type': `multipart/form-data; boundary=${boundary}`, 'content-length': payload.length } });
      req.on('error', () => resolve());
      req.on('response', () => resolve());
      req.write(payload.subarray(0, 512 * 1024));
      setTimeout(() => {
        req.destroy();
        resolve();
      }, 300);
    });
    // Other test files may upload at the same time; wait until every new temp file is gone (max 20 s).
    let leftovers: string[] = [];
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 500));
      leftovers = readdirSync(reelDirs.tmp).filter((f) => !tmpBefore.has(f));
      if (!leftovers.length) break;
    }
    assert.deepEqual(leftovers, [], 'temporary upload file was cleaned up');
    const after = (await owner.query('select count(*)::int n from public.property_reels where property_id = $1', [s.hProp])).rows[0].n;
    assert.equal(after, before);
  });

  test('concurrent likes and saves never double count', async () => {
    const pub = (await call('GET', '/v1/reels?limit=1')).body.items[0];
    if (!pub) return; // no published reel in this database
    await call('DELETE', `/v1/reels/${pub.id}/like`, s.t2.access_token);
    await call('DELETE', `/v1/reels/${pub.id}/save`, s.t2.access_token);
    const likes = await Promise.all(Array.from({ length: 8 }, () => call('POST', `/v1/reels/${pub.id}/like`, s.t2.access_token)));
    const saves = await Promise.all(Array.from({ length: 8 }, () => call('POST', `/v1/reels/${pub.id}/save`, s.t2.access_token)));
    assert.ok([...likes, ...saves].every((r) => r.status < 300), [...likes, ...saves].map((r) => r.status).join(','));
    assert.equal((await owner.query('select count(*)::int n from public.reel_likes where reel_id = $1 and user_id = $2', [pub.id, s.t2.user.id])).rows[0].n, 1);
    assert.equal((await owner.query('select count(*)::int n from public.reel_saves where reel_id = $1 and user_id = $2', [pub.id, s.t2.user.id])).rows[0].n, 1);
    assert.equal((await call('POST', `/v1/reels/${randomUUID()}/like`, s.t2.access_token)).status, 404);
    await call('DELETE', `/v1/reels/${pub.id}/like`, s.t2.access_token);
    await call('DELETE', `/v1/reels/${pub.id}/save`, s.t2.access_token);
  });
});
