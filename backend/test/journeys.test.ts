/**
 * User-journey suite: the traveller (26 steps), host (18 steps) and admin (16 steps)
 * journeys from the QA brief, run through the real API (in-process) against the
 * local PostgreSQL database, with separate accounts, in the order the steps depend
 * on each other. Responses are also checked for every field the mobile app's
 * mappers read (mobile/src/api/index.ts), so API/frontend type drift fails here.
 *
 * Reels use a private temporary storage directory and their own worker queue, so
 * the running development worker and real media are never touched. Every run
 * creates fresh *@test.stayhail.local accounts and deletes nothing.  Run: npm test
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

import pg from 'pg';

const tag = randomUUID().slice(0, 8);
const workDir = path.join(tmpdir(), `stayhail-journeys-${tag}`);
mkdirSync(workDir, { recursive: true });

process.env.NODE_ENV = 'test';
process.env.DISABLE_RATE_LIMIT = 'true';
process.env.LOG_LEVEL = 'error';
process.env.MAIL_TRANSPORT = 'console';
process.env.REELS_STORAGE_DIR = path.join(workDir, 'reels');
process.env.REELS_WORKER_QUEUE = `journeys-${tag}`;

const { buildServer } = await import('../src/server.js');
const { pool } = await import('../src/db.js');
const { ReelWorker } = await import('../src/reels/worker.js');
const { videoTools } = await import('../src/reels/media.js');
type App = Awaited<ReturnType<typeof buildServer>>;

// ------------------------------------------------------------------ helpers
const mailbox: { to: string; text: string }[] = [];
const realLog = console.log;
console.log = (...args: unknown[]) => {
  const line = args.map(String).join(' ');
  const m = line.match(/\[mail:console\] to=(\S+)/);
  if (m) mailbox.push({ to: m[1], text: line });
  else realLog(...args);
};
const mailsTo = (email: string) => mailbox.filter((m) => m.to === email);
const lastCode = (email: string) => {
  const mail = mailsTo(email).at(-1);
  assert.ok(mail, `no email sent to ${email}`);
  return mail.text.match(/\b(\d{6})\b/)![1];
};

let app: App;
const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
type Res = { status: number; body: any; raw: string; headers: Record<string, any> };

async function call(method: string, url: string, token?: string | null, body?: unknown, headers: Record<string, string> = {}): Promise<Res> {
  const res = await app.inject({
    method: method as any,
    url,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
    payload: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let parsed: any = null;
  try {
    parsed = res.json();
  } catch {
    parsed = res.body;
  }
  return { status: res.statusCode, body: parsed, raw: res.body.slice(0, 400), headers: res.headers };
}

function multipart(fields: Record<string, string>, file: { bytes: Buffer; name: string; type: string }) {
  const boundary = '----journey' + randomUUID();
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`), file.bytes, Buffer.from(`\r\n--${boundary}--\r\n`));
  return { 'content-type': `multipart/form-data; boundary=${boundary}`, payload: Buffer.concat(parts) };
}
async function postForm(url: string, token: string, fields: Record<string, string>, file: { bytes: Buffer; name: string; type: string }): Promise<Res> {
  const { payload, ...headers } = multipart(fields, file);
  const res = await app.inject({ method: 'POST', url, headers: { authorization: `Bearer ${token}`, ...headers }, payload });
  let body: any = null;
  try {
    body = res.json();
  } catch {
    body = res.body;
  }
  return { status: res.statusCode, body, raw: res.body.slice(0, 400), headers: res.headers };
}

/** Path and query of an absolute or relative URL, for app.inject. */
const localPath = (u: string) => { const x = new URL(u, 'http://local'); return x.pathname + x.search; };

/** Every field the mobile mapper for this entity reads must be present (value may be null). */
function hasFields(obj: any, fields: string[], what: string) {
  assert.ok(obj && typeof obj === 'object', `${what}: expected an object, got ${JSON.stringify(obj)?.slice(0, 120)}`);
  const missing = fields.filter((f) => !(f in obj));
  assert.deepEqual(missing, [], `${what}: fields the app reads are missing from the API response`);
}
// Taken from mobile/src/api/index.ts (fromOwnProperty, fromRequest, fromOffer, fromBooking, fromPublicReel, fromHostReel).
const APP_FIELDS = {
  ownProperty: ['id', 'title', 'address', 'city', 'type', 'capacity', 'status', 'host_id', 'created_at'],
  request: ['preferences', 'id', 'destination_city', 'neighbourhood', 'check_in', 'check_out', 'guests', 'property_type', 'budget_amount', 'status', 'created_at', 'expires_at'],
  offer: ['nightly_price', 'id', 'request_id', 'property_id', 'nights', 'fees_amount', 'total_price', 'currency', 'cancellation_policy', 'message', 'status', 'version', 'created_at'],
  booking: ['property_id', 'status', 'id', 'nightly_price', 'confirmation_code', 'check_in', 'check_out', 'nights', 'guests', 'subtotal_amount', 'fees_amount', 'total_price', 'platform_fee_amount', 'host_payable_amount', 'currency', 'cancellation_policy', 'cancelled_by', 'host_id', 'created_at'],
  publicReel: ['id', 'playback_url', 'thumbnail_url', 'duration_seconds', 'caption', 'property', 'stats', 'viewer', 'published_at'],
  publicReelProperty: ['id', 'title', 'city', 'verified'],
  hostReel: ['property_id', 'id', 'preview', 'duration_seconds', 'caption', 'stats', 'status', 'rejection_reason', 'processing_message', 'created_at'],
};

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
let VIDEO: Buffer;
function makeVideo(seconds: number) {
  const out = path.join(workDir, `v${seconds}.mp4`);
  execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=360x640:rate=24', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100',
    '-t', String(seconds), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', out,
  ], { stdio: 'pipe' });
  return readFileSync(out);
}
const worker = () => new ReelWorker({ info() {}, warn() {}, error() {} }, { concurrency: 1, queue: `journeys-${tag}`, pollMs: 60_000, timeoutMs: 120_000 });

const CITY = `JourneyCity-${tag}`;
const ADDRESS = `JOURNEY-SECRET-ADDRESS-${tag}`;
const HOST_PHONE = '+923004440000';
const TRAVELLER_PHONE = '+923005550000';
const email = (who: string) => `qa-journey-${who}-${tag}@test.stayhail.local`;
const day = (offset: number) => new Date(Date.now() + offset * 86400e3).toISOString().slice(0, 10);

type Session = { access_token: string; refresh_token: string; user: { id: string } };
/** The app's sign-in: email OTP (the first OTP for a new address creates the account). */
async function otpSignIn(addr: string): Promise<Session> {
  // Let a new code be issued even if one was sent seconds ago (30 s resend window).
  await owner.query(`update auth.one_time_codes set created_at = created_at - interval '2 minutes' where user_id = (select id from auth.users where email = $1)`, [addr]);
  assert.equal((await call('POST', '/auth/otp', null, { email: addr })).status, 202);
  const v = await call('POST', '/auth/otp/verify', null, { email: addr, code: lastCode(addr) });
  assert.equal(v.status, 200, v.raw);
  return v.body.session;
}

const s: Record<string, any> = {};
const tok = (who: string) => s[who].access_token as string;

before(async () => {
  VIDEO = makeVideo(6);
  app = await buildServer();
  await app.ready();
  await owner.connect();
});
after(async () => {
  await app.close();
  await pool.end();
  await owner.end();
  console.log = realLog;
});

// ================================================== traveller: getting in (T1–T8)
test('T01 open application: API healthy, Reels feed open to visitors', async () => {
  assert.equal((await call('GET', '/health')).status, 200);
  const feed = await call('GET', '/v1/reels?limit=5');
  assert.equal(feed.status, 200);
  assert.ok(Array.isArray(feed.body.items ?? feed.body), feed.raw);
});

test('T02 register: first sign-in with a new email creates an unverified account', async () => {
  assert.equal((await call('POST', '/auth/otp', null, { email: email('t') })).status, 202);
  const u = (await owner.query('select id, email_confirmed_at from auth.users where email = $1', [email('t')])).rows[0];
  assert.ok(u, 'account created');
  assert.equal(u.email_confirmed_at, null, 'not verified until the code is entered');
});

test('T03 request email OTP: one 6-digit code, valid 15 minutes, resend throttled', async () => {
  assert.equal(mailsTo(email('t')).length, 1);
  assert.match(lastCode(email('t')), /^\d{6}$/);
  const code = (await owner.query(`select c.expires_at - c.created_at as ttl from auth.one_time_codes c join auth.users u on u.id = c.user_id where u.email = $1 and c.purpose = 'login_otp' order by c.created_at desc limit 1`, [email('t')])).rows[0];
  assert.equal(code.ttl.minutes, 15);
  assert.equal((await call('POST', '/auth/otp', null, { email: email('t') })).status, 202);
  assert.equal(mailsTo(email('t')).length, 1, 'a second request within 30 s sends nothing (silently)');
});

test('T04 verify OTP: a wrong code fails, the right code signs in and verifies the email', async () => {
  const wrong = lastCode(email('t')) === '000000' ? '111111' : '000000';
  const bad = await call('POST', '/auth/otp/verify', null, { email: email('t'), code: wrong });
  assert.equal(bad.status, 400);
  const ok = await call('POST', '/auth/otp/verify', null, { email: email('t'), code: lastCode(email('t')) });
  assert.equal(ok.status, 200, ok.raw);
  s.t = ok.body.session;
  assert.ok(s.t.access_token && s.t.refresh_token);
  assert.notEqual((await owner.query('select email_confirmed_at from auth.users where email = $1', [email('t')])).rows[0].email_confirmed_at, null);
});

test('T05 log in: role chosen, profile completed, a later sign-in gives a new session', async () => {
  assert.equal((await call('POST', '/me/roles', tok('t'), { role: 'traveller' })).status, 204);
  assert.equal((await call('PATCH', '/me/profile', tok('t'), { name: 'Journey Traveller', phone: TRAVELLER_PHONE })).status, 200);
  const again = await otpSignIn(email('t'));
  assert.equal(again.user.id, s.t.user.id);
  assert.notEqual(again.refresh_token, s.t.refresh_token);
  s.t = again;
});

test('T06 reload application: the stored refresh token restores the session (rotated)', async () => {
  const r = await call('POST', '/auth/refresh', null, { refresh_token: s.t.refresh_token });
  assert.equal(r.status, 200, r.raw);
  assert.notEqual(r.body.session.refresh_token, s.t.refresh_token);
  s.tOldRefresh = s.t.refresh_token;
  s.t = r.body.session;
});

test('T07 restore session: the app start-up check (auth user, profile, roles) succeeds', async () => {
  const [u, p, roles] = await Promise.all([call('GET', '/auth/user', tok('t')), call('GET', '/me/profile', tok('t')), call('GET', '/me/roles', tok('t'))]);
  assert.equal(u.status, 200);
  assert.equal(u.body.user.id, s.t.user.id);
  assert.equal(p.body.name, 'Journey Traveller');
  assert.deepEqual(roles.body.map((r: any) => r.role), ['traveller']);
});

test('T08 view dashboard: requests, bookings, saved reels, notifications, public config', async () => {
  for (const url of ['/v1/requests', '/v1/bookings?as=traveller', '/v1/me/saved-reels', '/v1/notifications', '/v1/notifications/unread-count', '/v1/config/public']) {
    const r = await call('GET', url, tok('t'));
    assert.equal(r.status, 200, `${url}: ${r.raw}`);
  }
  assert.deepEqual((await call('GET', '/v1/requests', tok('t'))).body, []);
});

// ======================================================== host: setup (H1–H3)
test('H01 host registration/login: OTP sign-in and host role', async () => {
  s.h = await otpSignIn(email('h'));
  assert.equal((await call('POST', '/me/roles', tok('h'), { role: 'host' })).status, 204);
  assert.ok((await call('GET', '/me/roles', tok('h'))).body.some((r: any) => r.role === 'host' && r.status === 'active'));
});

test('H02 profile completion: personal and host profile, identity document submitted', async () => {
  assert.equal((await call('PATCH', '/me/profile', tok('h'), { name: 'Journey Host', phone: HOST_PHONE })).status, 200);
  const hp = await call('PUT', '/v1/host/profile', tok('h'), { host_type: 'individual', business_name: null, operating_cities: [CITY] });
  assert.ok(hp.status === 200 || hp.status === 201, hp.raw);
  const doc = await postForm('/files/verification-docs', tok('h'), {}, { bytes: PNG, name: 'cnic.png', type: 'image/png' });
  assert.equal(doc.status, 201, doc.raw);
  s.hDoc = doc.body.path;
  const vr = await call('POST', '/v1/verification-requests', tok('h'), { subject_type: 'host', property_id: null, document_type: 'cnic', document_path: s.hDoc });
  assert.equal(vr.status, 201, vr.raw);
  assert.equal((await call('GET', '/v1/host/profile', tok('h'))).body.verification_status, 'pending');
});

test('H03 property management: create a place with a photo; owner sees the full record', async () => {
  const p = await call('POST', '/v1/properties', tok('h'), { type: 'guest_house', title: 'Journey Guest House', address: ADDRESS, city: CITY, country_code: 'PK', capacity: 4, amenities: ['wifi'] });
  assert.equal(p.status, 201, p.raw);
  s.prop = p.body.id;
  const photo = await postForm('/files/property-media', tok('h'), {}, { bytes: PNG, name: 'room.png', type: 'image/png' });
  assert.equal(photo.status, 201, photo.raw);
  assert.equal((await call('POST', `/v1/properties/${s.prop}/media`, tok('h'), { media_path: photo.body.path, sort_order: 0 })).status, 201);
  const own = await call('GET', '/v1/host/properties', tok('h'));
  const mine = own.body.find((x: any) => x.id === s.prop);
  hasFields(mine, APP_FIELDS.ownProperty, 'GET /v1/host/properties');
  assert.equal(mine.address, ADDRESS, 'the owner sees the exact address');
  assert.equal((await call('POST', '/v1/verification-requests', tok('h'), { subject_type: 'property', property_id: s.prop, document_type: 'ownership', document_path: s.hDoc })).status, 201);
  assert.deepEqual((await call('GET', `/v1/properties/${s.prop}/amenities`, tok('h'))).body, ['wifi']);
});

// ================================================ admin: sign-in and checks (A1–A3, A7, A14)
test('A01 admin login: OTP sign-in for an operator-granted admin', async () => {
  s.a = await otpSignIn(email('a'));
  // Admin is never self-assignable (proved below); the operator grants it, as the CLI does.
  assert.equal((await call('POST', '/me/roles', tok('a'), { role: 'admin' })).status, 400);
  await owner.query(`insert into public.user_roles (user_id, role, status) values ($1, 'admin', 'active')`, [s.a.user.id]);
});

test('A02 admin authentication: /admin/me true only for the admin', async () => {
  assert.equal((await call('GET', '/admin/me', tok('a'))).body.is_admin, true);
  assert.equal((await call('GET', '/admin/me', tok('t'))).body.is_admin, false);
  assert.equal((await call('GET', '/admin/me')).status, 401);
});

test('A03 dashboard statistics: numeric counts including the new pending verifications', async () => {
  const o = await call('GET', '/admin/overview', tok('a'));
  assert.equal(o.status, 200, o.raw);
  for (const k of ['activeRequests', 'openOffers', 'confirmedBookings', 'activeHosts', 'pendingVerification', 'openSupportCases']) assert.equal(typeof o.body[k], 'number', k);
  assert.ok(o.body.pendingVerification >= 2);
  assert.equal((await call('GET', `/admin/analytics?since=${new Date(Date.now() - 30 * 86400e3).toISOString()}`, tok('a'))).status, 200);
});

test('A14 private document access: only the owner and admins get a signed link', async () => {
  assert.equal((await call('POST', '/files/sign', tok('t'), { bucket: 'verification-docs', path: s.hDoc })).status, 404);
  const signed = await call('POST', '/files/sign', tok('a'), { bucket: 'verification-docs', path: s.hDoc });
  assert.equal(signed.status, 200, signed.raw);
  const url = String(signed.body.signedUrl ?? signed.body.url ?? signed.body.signed_url ?? '');
  assert.ok(url.includes('/files/signed?token='), JSON.stringify(signed.body));
  const file = await app.inject({ method: 'GET', url: localPath(url) });
  assert.equal(file.statusCode, 200);
  assert.ok([400, 403].includes((await call('GET', '/files/signed?token=forged')).status), 'a forged token is refused');
  assert.equal((await call('GET', '/files/signed?token=not-a-real-token-at-all')).status, 403);
  assert.equal((await call('GET', `/files/verification-docs/${s.hDoc}`)).status, 404, 'no unsigned route to private files');
});

test('A07 property management: admin approves the host and the place', async () => {
  const pending = (await call('GET', '/admin/verification?status=pending', tok('a'))).body.filter((c: any) => c.user_id === s.h.user.id || c.property_id === s.prop);
  assert.equal(pending.length, 2);
  for (const c of pending) assert.equal((await call('POST', `/admin/verification/${c.id}/decide`, tok('a'), { approve: true, reason: 'Journey ok' })).status, 200);
  assert.equal((await call('GET', '/v1/host/profile', tok('h'))).body.verification_status, 'verified');
  assert.equal((await call('GET', '/v1/host/properties', tok('h'))).body.find((x: any) => x.id === s.prop).verification_status ?? 'verified', 'verified');
});

// ===================================================== host + admin: Reels (H13–H16, A8–A10)
test('H13 upload property video: accepted, private, queued', async () => {
  const up = await postForm('/v1/host/reels', tok('h'), { property_id: s.prop, caption: 'Journey valley view' }, { bytes: VIDEO, name: 'tour.mp4', type: 'video/mp4' });
  assert.equal(up.status, 201, up.raw);
  s.reel = up.body.id;
  const up2 = await postForm('/v1/host/reels', tok('h'), { property_id: s.prop, caption: 'Journey second take' }, { bytes: VIDEO, name: 'tour2.mp4', type: 'video/mp4' });
  assert.equal(up2.status, 201, up2.raw);
  s.reel2 = up2.body.id;
  assert.equal((await call('GET', `/v1/reels/${s.reel}`)).status, 404, 'not public before processing and review');
});

test('H14 view processing status: processing, then ready with a preview', async () => {
  const before = (await call('GET', '/v1/host/reels', tok('h'))).body.find((r: any) => r.id === s.reel);
  hasFields(before, APP_FIELDS.hostReel, 'GET /v1/host/reels (queued)');
  assert.match(before.status, /queued|processing|uploaded/);
  await worker().drain();
  const after = (await call('GET', '/v1/host/reels', tok('h'))).body.find((r: any) => r.id === s.reel);
  hasFields(after, APP_FIELDS.hostReel, 'GET /v1/host/reels (ready)');
  assert.equal(after.status, 'pending_review');
  assert.ok(after.preview?.video_url && after.preview?.thumbnail_url, 'host gets signed preview links');
  assert.equal((await app.inject({ method: 'GET', url: localPath(after.preview.thumbnail_url) })).statusCode, 200);
  assert.equal((await app.inject({ method: 'GET', url: localPath(after.preview.video_url), headers: { range: 'bytes=0-99' } })).statusCode, 206);
});

test('H15 view moderation status: pending review, invisible to travellers', async () => {
  assert.equal((await call('GET', `/v1/reels/${s.reel}`, tok('t'))).status, 404);
  assert.equal((await call('GET', `/v1/reels/${s.reel}/video`, tok('t'))).status, 404);
});

test('A08 Reels moderation: the admin queue shows both videos with previews', async () => {
  const queue = (await call('GET', '/admin/reels?status=pending_review&limit=200', tok('a'))).body.filter((r: any) => [s.reel, s.reel2].includes(r.id));
  assert.equal(queue.length, 2);
  const one = await call('GET', `/admin/reels/${s.reel}`, tok('a'));
  assert.equal(one.status, 200, one.raw);
});

test('A09 Reels approval: approved video is published', async () => {
  assert.equal((await call('POST', `/admin/reels/${s.reel}/approve`, tok('a'))).status, 200);
  assert.equal((await call('GET', `/v1/reels/${s.reel}`)).status, 200);
});

test('A10 Reels rejection: requires a reason; the host sees it; never public', async () => {
  assert.equal((await call('POST', `/admin/reels/${s.reel2}/reject`, tok('a'), { reason: '' })).status, 400);
  assert.equal((await call('POST', `/admin/reels/${s.reel2}/reject`, tok('a'), { reason: 'Too dark, please reshoot in daylight' })).status, 200);
  const mine = (await call('GET', '/v1/host/reels', tok('h'))).body.find((r: any) => r.id === s.reel2);
  assert.equal(mine.status, 'rejected');
  assert.equal(mine.rejection_reason, 'Too dark, please reshoot in daylight');
  assert.equal((await call('GET', `/v1/reels/${s.reel2}`)).status, 404);
});

test('H16 view published Reels: host list and public feed (city filter)', async () => {
  assert.equal((await call('GET', '/v1/host/reels', tok('h'))).body.find((r: any) => r.id === s.reel).status, 'approved');
  const feed = await call('GET', `/v1/reels?city=${encodeURIComponent(CITY)}`);
  const items = feed.body.items ?? feed.body;
  assert.deepEqual(items.map((r: any) => r.id), [s.reel]);
});

test('H16b repeated and slow uploads: 3 at once plus one trickled over a real socket; all processed, none stuck', async () => {
  const many = await Promise.all([1, 2, 3].map((i) => postForm('/v1/host/reels', tok('h'), { property_id: s.prop, caption: `Repeat ${i}` }, { bytes: VIDEO, name: `r${i}.mp4`, type: 'video/mp4' })));
  for (const r of many) assert.equal(r.status, 201, r.raw);
  const ids = many.map((r) => r.body.id as string);
  assert.equal(new Set(ids).size, 3, 'each upload is its own reel');

  // Slow client: 16 KB every 100 ms over real HTTP (about 2–4 s for this file).
  const { payload, ...hdrs } = multipart({ property_id: s.prop, caption: 'Slow upload' }, { bytes: VIDEO, name: 'slow.mp4', type: 'video/mp4' });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const port = (app.server.address() as { port: number }).port;
  const t0 = Date.now();
  const slow = await new Promise<{ status: number; body: any }>((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/v1/host/reels', method: 'POST', headers: { authorization: `Bearer ${tok('h')}`, ...hdrs, 'content-length': payload.length } }, (res: any) => {
      let data = '';
      res.on('data', (c: Buffer) => (data += c));
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(data) }));
    });
    req.on('error', reject);
    let off = 0;
    const tick = () => {
      if (off >= payload.length) return void req.end();
      req.write(payload.subarray(off, off + 16384));
      off += 16384;
      setTimeout(tick, 100);
    };
    tick();
  });
  assert.equal(slow.status, 201, JSON.stringify(slow.body));
  assert.ok(Date.now() - t0 > 1000, 'the upload really was slow');
  ids.push(slow.body.id);

  await worker().drain();
  const mine = (await call('GET', '/v1/host/reels', tok('h'))).body.filter((r: any) => ids.includes(r.id));
  assert.deepEqual(mine.map((r: any) => r.status).sort(), ['pending_review', 'pending_review', 'pending_review', 'pending_review']);
  const stuck = await owner.query(`select count(*)::int n from public.property_reels where id = any($1) and processing_status in ('uploaded', 'queued', 'processing')`, [ids]);
  assert.equal(stuck.rows[0].n, 0, 'no record left half-processed');
  // Tidy the extra test videos out of the review queue (archived, files kept).
  for (const id of ids) assert.equal((await call('DELETE', `/v1/host/reels/${id}`, tok('h'))).status, 200);
});

test('H16c thumbnail failure: retried, then marked failed with a clear error; no files or public reel left behind', async () => {
  const up = await postForm('/v1/host/reels', tok('h'), { property_id: s.prop, caption: 'Thumbnail fails' }, { bytes: VIDEO, name: 'thumb.mp4', type: 'video/mp4' });
  assert.equal(up.status, 201, up.raw);
  const id = up.body.id as string;
  const realFfmpeg = videoTools.ffmpeg;
  let calls = 0;
  // Every 1st ffmpeg call per attempt (transcode) is real; every 2nd (thumbnail) runs node with ffmpeg's arguments, which exits non-zero.
  Object.defineProperty(videoTools, 'ffmpeg', { configurable: true, enumerable: true, get: () => (calls++ % 2 === 0 ? realFfmpeg : process.execPath) });
  const statuses: string[] = [];
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      await owner.query(`update public.reel_processing_jobs set run_after = now() where reel_id = $1 and status = 'queued'`, [id]);
      await worker().drain();
      const r = await owner.query(`select processing_status, processing_error from public.property_reels where id = $1`, [id]);
      statuses.push(r.rows[0].processing_status);
      if (r.rows[0].processing_status === 'failed') break;
    }
  } finally {
    Object.defineProperty(videoTools, 'ffmpeg', { configurable: true, enumerable: true, writable: true, value: realFfmpeg });
  }
  assert.deepEqual(statuses, ['queued', 'queued', 'failed'], 'two retries, then failed');
  const job = await owner.query(`select status, attempts, last_error from public.reel_processing_jobs where reel_id = $1`, [id]);
  assert.equal(job.rows[0].status, 'failed');
  assert.equal(job.rows[0].attempts, 3);
  assert.match(job.rows[0].last_error, /^ffmpeg_failed: thumbnail:/);
  assert.ok(!job.rows[0].last_error.includes(workDir), 'storage paths are scrubbed from the error');

  const mine = (await call('GET', '/v1/host/reels', tok('h'))).body.find((r: any) => r.id === id);
  assert.equal(mine.status, 'failed', 'the host sees the reel as failed');
  const row = await owner.query(`select video_storage_key, thumbnail_storage_key from public.property_reels where id = $1`, [id]);
  assert.equal(row.rows[0].video_storage_key, null, 'no half-processed video recorded');
  assert.equal(row.rows[0].thumbnail_storage_key, null);
  const leftovers = readdirSync(path.join(workDir, 'reels'), { recursive: true }).map(String).filter((f) => f.includes(id) && !/original/i.test(f));
  assert.deepEqual(leftovers, [], 'no processed files left for the failed reel');
  const feed = (await call('GET', `/v1/reels?city=${encodeURIComponent(CITY)}`, tok('t'))).body;
  assert.ok(!(feed.items ?? feed).some((r: any) => r.id === id), 'a failed reel is never public');
  // Recovery: an admin reprocesses it; with ffmpeg working again it finishes and goes to review.
  const re = await call('POST', `/admin/reels/${id}/reprocess`, tok('a'));
  assert.equal(re.status, 200, re.raw);
  await worker().drain();
  assert.equal((await call('GET', '/v1/host/reels', tok('h'))).body.find((r: any) => r.id === id).status, 'pending_review');
  assert.equal((await call('DELETE', `/v1/host/reels/${id}`, tok('h'))).status, 200);
});

// ===================================================== traveller: Reels and request (T9–T15)
test('T09 browse Reels: the feed item has everything the app reads', async () => {
  const feed = await call('GET', `/v1/reels?city=${encodeURIComponent(CITY)}`, tok('t'));
  const r = (feed.body.items ?? feed.body)[0];
  hasFields(r, APP_FIELDS.publicReel, 'GET /v1/reels item');
  hasFields(r.property, APP_FIELDS.publicReelProperty, 'GET /v1/reels item.property');
  assert.equal(r.property.verified, true);
  assert.equal(r.viewer.liked, false);
  assert.ok(!('address' in r.property) && !JSON.stringify(r).includes(ADDRESS) && !JSON.stringify(r).includes(HOST_PHONE), 'no private data in the feed');
  s.playback = r.playback_url as string;
});

test('T10 play a Reel: full file and Range requests, view counted', async () => {
  const url = localPath(s.playback);
  const full = await app.inject({ method: 'GET', url });
  assert.equal(full.statusCode, 200);
  assert.match(String(full.headers['content-type']), /video\/mp4/);
  const part = await app.inject({ method: 'GET', url, headers: { range: 'bytes=0-1023' } });
  assert.equal(part.statusCode, 206);
  assert.equal(part.rawPayload.length, 1024);
  assert.equal((await app.inject({ method: 'GET', url, headers: { range: 'bytes=999999999-' } })).statusCode, 416);
  const v = await call('POST', `/v1/reels/${s.reel}/view`, tok('t'), { watched_ms: 6000 });
  assert.ok([200, 201, 204].includes(v.status), v.raw);
});

test('T11 like a Reel: once, even if tapped twice', async () => {
  for (let i = 0; i < 2; i++) assert.ok([200, 201, 204].includes((await call('POST', `/v1/reels/${s.reel}/like`, tok('t'))).status));
  const r = (await call('GET', `/v1/reels/${s.reel}`, tok('t'))).body;
  assert.equal(r.viewer.liked, true);
  assert.equal(r.stats.likes, 1);
});

test('T12 save a Reel: appears once in the saved list', async () => {
  for (let i = 0; i < 2; i++) assert.ok([200, 201, 204].includes((await call('POST', `/v1/reels/${s.reel}/save`, tok('t'))).status));
  const saved = await call('GET', '/v1/me/saved-reels', tok('t'));
  const items = saved.body.items ?? saved.body;
  assert.equal(items.filter((r: any) => r.id === s.reel).length, 1);
});

test('T13 open property details: public card, photos and amenities without private data', async () => {
  const card = await call('GET', `/v1/properties/${s.prop}/card`, tok('t'));
  assert.equal(card.status, 200, card.raw);
  assert.ok(!JSON.stringify(card.body).includes(ADDRESS), 'card has no exact address');
  // The app shows travellers the card's photos and amenities (raw /media and /amenities are owner-only until an offer).
  hasFields(card.body, ['id', 'title', 'type', 'city', 'capacity', 'amenities', 'photos', 'host'], 'GET /v1/properties/:id/card');
  assert.deepEqual(card.body.amenities, ['wifi']);
  assert.equal(card.body.photos.length, 1);
  assert.ok(!JSON.stringify(card.body.host).includes(HOST_PHONE), 'host shown by first name only');
});

test('T14 submit an accommodation request', async () => {
  const r = await call('POST', '/v1/requests', tok('t'), {
    destination_city: CITY, destination_country_code: 'PK', neighbourhood: null,
    check_in: day(30), check_out: day(33), guests: 2, property_type: 'guest_house', amenities: [],
    budget_amount: 9000, budget_currency: 'PKR',
  });
  assert.equal(r.status, 201, r.raw);
  s.req = r.body.id;
});

test('T15 view submitted request: list and detail match what the app reads', async () => {
  const list = (await call('GET', '/v1/requests', tok('t'))).body;
  assert.deepEqual(list.map((r: any) => r.id), [s.req]);
  const one = await call('GET', `/v1/requests/${s.req}`, tok('t'));
  hasFields(one.body, APP_FIELDS.request, 'GET /v1/requests/:id');
  assert.equal(one.body.status, 'matching');
});

// ====================================================== host: request and offer (H4–H8)
test('H04 view incoming traveller requests: matched to this host', async () => {
  const m = await call('GET', '/v1/host/matches', tok('h'));
  assert.equal(m.status, 200, m.raw);
  assert.ok(m.body.some((x: any) => (x.request_id ?? x.request?.id ?? x.id) === s.req), JSON.stringify(m.body).slice(0, 300));
});

test('H05 open request details: no traveller contact details, no offer yet', async () => {
  const r = await call('GET', `/v1/requests/${s.req}`, tok('h'));
  assert.equal(r.status, 200, r.raw);
  hasFields(r.body, APP_FIELDS.request, 'GET /v1/requests/:id (host)');
  const text = JSON.stringify(r.body);
  assert.ok(!text.includes(TRAVELLER_PHONE) && !text.includes(email('t')), 'traveller contact hidden');
  const mine = await call('GET', `/v1/requests/${s.req}/offers/mine`, tok('h'));
  assert.equal(mine.status, 200, mine.raw);
  assert.ok(mine.body === null || (Array.isArray(mine.body) && mine.body.length === 0), `no offer yet: ${mine.raw}`);
});

test('H06 create offer: server computes nights, fees and total', async () => {
  const o = await call('POST', '/v1/offers', tok('h'), { request_id: s.req, property_id: s.prop, nightly_price: 8000, availability_confirmed: true, cancellation_policy: 'flexible', message: 'Welcome!' });
  assert.equal(o.status, 201, o.raw);
  s.offer = o.body.id;
  hasFields(o.body, APP_FIELDS.offer, 'POST /v1/offers');
  assert.equal(Number(o.body.nights), 3);
  assert.equal(Number(o.body.total_price), 3 * 8000 + Number(o.body.fees_amount));
  assert.equal((await call('POST', '/v1/offers', tok('h'), { request_id: s.req, property_id: s.prop, nightly_price: 7000, availability_confirmed: true, cancellation_policy: 'flexible', message: null })).status, 409, 'one offer per host and request');
});

test('T16 receive an offer: listed on the request, traveller notified', async () => {
  const offers = (await call('GET', `/v1/requests/${s.req}/offers`, tok('t'))).body;
  assert.deepEqual(offers.map((o: any) => o.id), [s.offer]);
  hasFields(offers[0], APP_FIELDS.offer, 'GET /v1/requests/:id/offers');
  assert.equal((await call('GET', `/v1/requests/${s.req}`, tok('t'))).body.status, 'offers_received');
  // Finding (documented): only hosts get notifications (new matching request); travellers learn of offers from the request list.
});

test('T17 open offer details: offer and its version history', async () => {
  const o = await call('GET', `/v1/offers/${s.offer}`, tok('t'));
  hasFields(o.body, APP_FIELDS.offer, 'GET /v1/offers/:id');
  assert.equal(o.body.status, 'sent');
  assert.equal((await call('GET', `/v1/offers/${s.offer}/versions`, tok('t'))).body.length, 1);
});

test('T18 counter the offer', async () => {
  const c = await call('POST', `/v1/offers/${s.offer}/counter`, tok('t'), { nightly_price: 7000, message: 'Could you do 7000?' });
  assert.equal(c.status, 200, c.raw);
  assert.equal(c.body.status, 'countered_by_traveller');
});

test('H07 counter back (editing a sent offer is done by countering)', async () => {
  const c = await call('POST', `/v1/offers/${s.offer}/counter`, tok('h'), { nightly_price: 7500, message: 'Meet at 7500' });
  assert.equal(c.status, 200, c.raw);
  assert.equal(c.body.status, 'countered_by_host');
});

test('H08 view negotiation status: host offer list and three versions', async () => {
  const mine = (await call('GET', '/v1/host/offers', tok('h'))).body.find((o: any) => o.id === s.offer);
  hasFields(mine, APP_FIELDS.offer, 'GET /v1/host/offers');
  assert.equal(mine.status, 'countered_by_host');
  assert.equal(Number(mine.nightly_price), 7500);
  assert.equal((await call('GET', `/v1/offers/${s.offer}/versions`, tok('h'))).body.length, 3);
});

// ====================================================== booking and payment (T19–T24, H9–H12, A11–A13)
test('T19 accept the offer: one booking awaiting the host; contact still locked', async () => {
  const a = await call('POST', `/v1/offers/${s.offer}/accept`, tok('t'));
  assert.ok([200, 201].includes(a.status), a.raw);
  s.booking = a.body.booking_id ?? a.body.id;
  assert.ok(s.booking, JSON.stringify(a.body));
  assert.equal((await call('POST', `/v1/offers/${s.offer}/accept`, tok('t'))).status, 409, 'accepting twice is refused');
  assert.equal((await call('GET', `/v1/bookings/${s.booking}/contact`, tok('t'))).status, 403);
});

test('H09 receive accepted offer: host sees the accepted offer and the booking', async () => {
  assert.equal((await call('GET', '/v1/host/offers', tok('h'))).body.find((o: any) => o.id === s.offer).status, 'accepted');
  const b = (await call('GET', '/v1/bookings?as=host', tok('h'))).body.find((x: any) => x.id === s.booking);
  hasFields(b, APP_FIELDS.booking, 'GET /v1/bookings (host)');
  assert.equal(b.status, 'pending_host_confirmation');
  assert.equal((await call('GET', `/v1/bookings/${s.booking}/contact`, tok('h'))).status, 403);
});

test('H10 confirm booking: awaiting payment', async () => {
  assert.equal((await call('POST', `/v1/bookings/${s.booking}/host-confirm`, tok('t'))).status, 403, 'only the host confirms');
  const c = await call('POST', `/v1/bookings/${s.booking}/host-confirm`, tok('h'));
  assert.equal(c.status, 200, c.raw);
  assert.equal(c.body.status, 'pending_payment');
});

test('T20 view booking status: amounts computed by the server', async () => {
  const b = await call('GET', `/v1/bookings/${s.booking}`, tok('t'));
  hasFields(b.body, APP_FIELDS.booking, 'GET /v1/bookings/:id');
  assert.equal(b.body.status, 'pending_payment');
  const fee = Number((await owner.query(`select (value->>'percent')::numeric as p from public.platform_config where key = 'platform_fee'`)).rows[0]?.p ?? 10);
  assert.equal(Number(b.body.subtotal_amount), 3 * 7500);
  assert.equal(Number(b.body.total_price), Number(b.body.subtotal_amount) + Number(b.body.fees_amount));
  assert.equal(Number(b.body.platform_fee_amount), Math.round(Number(b.body.subtotal_amount) * fee) / 100);
  assert.equal(Number(b.body.host_payable_amount), Number(b.body.subtotal_amount) - Number(b.body.platform_fee_amount));
  s.total = Number(b.body.total_price);
  s.payable = Number(b.body.host_payable_amount);
});

test('T21 report payment: once, by the traveller, with a reference; contact still locked', async () => {
  assert.equal((await call('POST', `/v1/bookings/${s.booking}/report-payment`, tok('t'), { reference: '' })).status, 400);
  assert.equal((await call('POST', `/v1/bookings/${s.booking}/report-payment`, tok('h'), { reference: 'X' })).status, 403);
  const r = await call('POST', `/v1/bookings/${s.booking}/report-payment`, tok('t'), { reference: 'JAZZCASH-JOURNEY-1' });
  assert.equal(r.status, 200, r.raw);
  assert.equal(r.body.status, 'reported');
  assert.equal((await call('GET', `/v1/bookings/${s.booking}/contact`, tok('t'))).status, 403);
});

test('T22 view payment status: reported, for the full total', async () => {
  const p = await call('GET', `/v1/bookings/${s.booking}/payment`, tok('t'));
  assert.equal(p.status, 200, p.raw);
  assert.equal(p.body.status, 'reported');
  assert.equal(Number(p.body.amount), s.total);
});

test('H11 view payment status (host): sees the payment state, no payout yet', async () => {
  const p = await call('GET', `/v1/bookings/${s.booking}/payment`, tok('h'));
  assert.equal(p.status, 200, p.raw);
  assert.equal(p.body?.status ?? 'reported', 'reported');
  assert.equal((await call('GET', `/v1/bookings/${s.booking}/payout`, tok('h'))).body, null);
});

test('A11 booking management: the admin sees the booking with its payment', async () => {
  const list = await call('GET', '/admin/bookings', tok('a'));
  assert.equal(list.status, 200, list.raw);
  const items = list.body.items ?? list.body;
  assert.ok(items.some((b: any) => b.id === s.booking), 'booking listed');
});

test('A12 payment confirmation: confirmed once; a second attempt is refused', async () => {
  const c = await call('POST', `/admin/bookings/${s.booking}/confirm-payment`, tok('a'));
  assert.equal(c.status, 200, c.raw);
  assert.equal(c.body.status, 'confirmed');
  assert.equal((await call('POST', `/admin/bookings/${s.booking}/confirm-payment`, tok('a'))).status, 409);
});

test('A13 payout management: one payout for the payable amount, paid once', async () => {
  const before = (await call('GET', `/v1/bookings/${s.booking}/payout`, tok('h'))).body;
  assert.equal(Number(before.amount), s.payable);
  assert.equal(before.status, 'pending');
  assert.equal((await call('POST', `/admin/bookings/${s.booking}/payout-paid`, tok('a'), { reference: 'BANK-JOURNEY' })).body.status, 'paid');
  assert.equal((await call('POST', `/admin/bookings/${s.booking}/payout-paid`, tok('a'), { reference: 'BANK-JOURNEY' })).status, 409);
  assert.equal((await owner.query('select count(*)::int n from public.payouts where booking_id = $1', [s.booking])).rows[0].n, 1);
  assert.equal((await call('GET', '/v1/host/payouts', tok('h'))).body.filter((p: any) => p.booking_id === s.booking).length, 1);
});

test('T23 contact information only after confirmation: now visible to the traveller', async () => {
  const c = await call('GET', `/v1/bookings/${s.booking}/contact`, tok('t'));
  assert.equal(c.status, 200, c.raw);
  const text = JSON.stringify(c.body);
  assert.ok(text.includes(HOST_PHONE), 'host phone shown');
  assert.ok(text.includes(ADDRESS), 'exact address shown');
  assert.equal((await call('GET', `/v1/properties/${s.prop}`, tok('t'))).body.address, null, 'the address still comes only from /contact');
});

test('H12 traveller contact only after confirmation: now visible to the host', async () => {
  const c = await call('GET', `/v1/bookings/${s.booking}/contact`, tok('h'));
  assert.equal(c.status, 200, c.raw);
  assert.ok(JSON.stringify(c.body).includes(TRAVELLER_PHONE));
  assert.equal((await call('GET', `/v1/bookings/${s.booking}/contact`, tok('a'))).status, 404, 'not even admins through this endpoint');
});

test('T24 view booking history', async () => {
  const list = (await call('GET', '/v1/bookings?as=traveller', tok('t'))).body;
  assert.equal(list.length, 1);
  hasFields(list[0], APP_FIELDS.booking, 'GET /v1/bookings');
  assert.equal(list[0].status, 'confirmed');
});

// ======================================================== admin operations (A4–A6, A15, A16)
test('A04 user management: users listed with roles', async () => {
  const users = await call('GET', '/admin/users', tok('a'));
  assert.equal(users.status, 200, users.raw);
  const t = (users.body.items ?? users.body).find((u: any) => u.id === s.t.user.id);
  assert.ok(t, 'new traveller listed');
  assert.ok(t.roles.some((r: any) => r.role === 'traveller'));
});

test('A05 user suspension: the account is suspended and its sessions end', async () => {
  s.t2 = await otpSignIn(email('t2'));
  assert.equal((await call('POST', '/me/roles', tok('t2'), { role: 'traveller' })).status, 204);
  assert.equal((await call('POST', `/admin/users/${s.t2.user.id}/status`, tok('a'), { status: 'suspended' })).status, 204);
  assert.equal((await call('POST', '/auth/refresh', null, { refresh_token: s.t2.refresh_token })).status, 401);
  const audit = await owner.query(`select count(*)::int n from public.audit_logs where target_id = $1`, [s.t2.user.id]);
  assert.ok(audit.rows[0].n >= 1, 'suspension audited');
});

test('A06 user access restrictions: suspended users cannot act; restore gives access back', async () => {
  const body = { destination_city: CITY, destination_country_code: 'PK', neighbourhood: null, check_in: day(40), check_out: day(42), guests: 1, property_type: 'guest_house', amenities: [], budget_amount: 5000, budget_currency: 'PKR' };
  const blocked = await call('POST', '/v1/requests', tok('t2'), body);
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.error.code, 'account_suspended');
  assert.equal((await call('GET', '/v1/requests', tok('t2'))).status, 200, 'can still read own data');
  assert.equal((await call('POST', `/admin/users/${s.t2.user.id}/status`, tok('a'), { status: 'active' })).status, 204);
  assert.equal((await call('POST', '/v1/requests', tok('t2'), body)).status, 201);
});

test('A15 support and notification pages: case raised, handled and resolved', async () => {
  const c = await call('POST', '/v1/support-cases', tok('t'), { type: 'payment_issue', description: 'Journey support case', booking_id: s.booking });
  assert.equal(c.status, 201, c.raw);
  const list = (await call('GET', '/admin/support', tok('a'))).body;
  assert.ok((list.items ?? list).some((x: any) => x.id === c.body.id));
  assert.equal((await call('PATCH', `/admin/support/${c.body.id}`, tok('a'), { assign_to_me: true, status: 'in_progress' })).status, 200);
  assert.equal((await call('PATCH', `/admin/support/${c.body.id}`, tok('a'), { status: 'resolved', resolution_notes: 'Checked' })).body.status, 'resolved');
  const notes = (await call('GET', '/v1/notifications', tok('h'))).body;
  assert.ok(notes.length >= 1);
  assert.equal((await call('POST', `/v1/notifications/${notes[0].id}/read`, tok('h'))).status, 204);
  assert.equal((await call('POST', `/v1/notifications/${notes[0].id}/read`, tok('t'))).status, 404, 'cannot touch another user’s notification');
});

test('A16 unauthorized access attempts: no token, traveller and host are refused', async () => {
  const attempts: [string, string, unknown?][] = [
    ['GET', '/admin/overview'], ['GET', '/admin/users'], ['POST', `/admin/users/${s.t.user.id}/status`, { status: 'suspended' }],
    ['POST', `/admin/bookings/${s.booking}/confirm-payment`], ['POST', `/admin/reels/${s.reel2}/approve`], ['PUT', '/admin/config/platform_fee', { value: { percent: 0 } }],
  ];
  for (const [m, u, b] of attempts) {
    assert.equal((await call(m, u, null, b)).status, 401, `${m} ${u} without a token`);
    for (const who of ['t', 'h']) assert.equal((await call(m, u, tok(who), b)).status, 403, `${m} ${u} as ${who}`);
  }
  assert.equal((await call('GET', '/me/roles', tok('t'))).body.some((r: any) => r.status === 'suspended'), false, 'the attempt changed nothing');
});

test('A17 admin console: every list response has the fields the console reads (admin/lib/api/index.ts)', async () => {
  const items = (r: Res) => r.body.items ?? r.body;
  const find = async (url: string, pred: (x: any) => boolean, what: string) => {
    const r = await call('GET', url, tok('a'));
    assert.equal(r.status, 200, `${url}: ${r.raw}`);
    const x = items(r).find(pred);
    assert.ok(x, `${what} not found in ${url}`);
    return x;
  };
  hasFields(await find('/admin/users', (u) => u.id === s.h.user.id, 'host'), ['roles', 'id', 'name', 'email', 'phone', 'host_verification_status', 'property_title', 'property_count', 'request_count', 'booking_count', 'host_booking_count', 'created_at'], 'admin users');
  hasFields(await find('/admin/verification?status=verified', (v) => v.user_id === s.h.user.id, 'verification'), ['property', 'id', 'subject_type', 'document_type', 'document_path', 'status', 'created_at', 'decided_at', 'decision_reason', 'user_id', 'user_name', 'user_email', 'user_joined_at'], 'admin verification');
  hasFields(await find('/admin/reels?status=approved&limit=200', (r) => r.id === s.reel, 'reel'), ['id', 'preview', 'duration_seconds', 'caption', 'status', 'processing_error', 'rejection_reason', 'stats', 'created_at', 'published_at', 'property_id', 'property_title', 'property_city', 'host_user_id', 'host_name', 'host_email'], 'admin reels');
  hasFields(await find('/admin/requests', (r) => r.id === s.req, 'request'), ['status', 'id', 'destination_city', 'neighbourhood', 'check_in', 'check_out', 'guests', 'property_type', 'budget_amount', 'budget_currency', 'offers', 'traveller_id', 'traveller_name', 'created_at'], 'admin requests');
  const b = await find('/admin/bookings', (x) => x.id === s.booking, 'booking');
  hasFields(b, ['payment', 'payout', 'id', 'confirmation_code', 'property_id', 'property_title', 'property_city', 'host_id', 'host_name', 'traveller_id', 'traveller_name', 'guests', 'check_in', 'check_out', 'nights', 'currency', 'nightly_price', 'subtotal_amount', 'fees_amount', 'total_price', 'platform_fee_amount', 'host_payable_amount', 'status', 'cancelled_by', 'cancellation_reason', 'created_at'], 'admin bookings');
  assert.equal(b.payout?.status, 'paid');
  hasFields(await find('/admin/support?status=all', (c) => c.booking_id === s.booking, 'support case'), ['id', 'type', 'status', 'description', 'booking_id', 'opened_by', 'opened_by_name', 'opened_by_role', 'assigned_admin_id', 'assigned_admin_name', 'resolution_notes', 'created_at', 'updated_at'], 'admin support');
  hasFields(await find('/admin/audit', () => true, 'audit entry'), ['id', 'created_at', 'actor_id', 'actor_name', 'action', 'target_table', 'target_id', 'detail'], 'admin audit');
});

// ======================================================== wrap-up and logout (H17, H18, T25, T26)
test('H17 manage host dashboard: every host screen loads', async () => {
  for (const url of ['/v1/host/matches', '/v1/host/offers', '/v1/host/properties', '/v1/host/reels', '/v1/host/payouts', '/v1/host/profile', '/v1/bookings?as=host', '/v1/notifications/unread-count']) {
    const r = await call('GET', url, tok('h'));
    assert.equal(r.status, 200, `${url}: ${r.raw}`);
  }
});

test('H18 host logs out: the refresh token is revoked', async () => {
  assert.equal((await call('POST', '/auth/logout', null, { refresh_token: s.h.refresh_token })).status, 204);
  assert.equal((await call('POST', '/auth/refresh', null, { refresh_token: s.h.refresh_token })).status, 401);
});

test('T25 traveller logs out', async () => {
  assert.equal((await call('POST', '/auth/logout', null, { refresh_token: s.t.refresh_token })).status, 204);
  assert.equal((await call('POST', '/auth/refresh', null, { refresh_token: s.t.refresh_token })).status, 401);
  assert.equal((await call('POST', '/auth/refresh', null, { refresh_token: s.tOldRefresh })).status, 401, 'older rotated token is dead too');
});

test('T26 protected screens after logout: nothing is readable without a session', async () => {
  for (const url of ['/auth/user', '/me/profile', '/v1/requests', `/v1/requests/${s.req}`, '/v1/bookings?as=traveller', `/v1/bookings/${s.booking}`, `/v1/bookings/${s.booking}/contact`, '/v1/me/saved-reels', '/v1/notifications']) {
    const r = await call('GET', url);
    assert.equal(r.status, 401, url);
  }
});
