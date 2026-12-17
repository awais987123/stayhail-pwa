/**
 * Per-host Reels upload quota (migration 0016), through the real API and database.
 * The quota is set to 3 per hour here to keep the run short. Uploads go to a private
 * temporary storage directory and their own worker queue; the extra test reels are
 * processed and archived at the end (nothing is deleted).
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

import pg from 'pg';

const tag = randomUUID().slice(0, 8);
const workDir = path.join(tmpdir(), `stayhail-quota-${tag}`);
mkdirSync(workDir, { recursive: true });
const LIMIT = 3;
process.env.NODE_ENV = 'test';
process.env.DISABLE_RATE_LIMIT = 'true'; // the IP/attempt limiter is off, so only the per-host quota is under test
process.env.LOG_LEVEL = 'error';
process.env.MAIL_TRANSPORT = 'console';
process.env.REELS_STORAGE_DIR = path.join(workDir, 'reels');
process.env.REELS_WORKER_QUEUE = `quota-${tag}`;
process.env.REELS_UPLOADS_PER_HOUR = String(LIMIT);

const { buildServer } = await import('../src/server.js');
const { pool } = await import('../src/db.js');
const { ReelWorker } = await import('../src/reels/worker.js');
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
const email = (who: string) => `qa-quota-${who}-${tag}@test.stayhail.local`;
type Res = { status: number; body: any; headers: Record<string, any> };

async function call(method: string, url: string, token?: string | null, body?: unknown): Promise<Res> {
  const res = await app.inject({
    method: method as any, url,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    payload: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let parsed: any = null;
  try { parsed = res.json(); } catch { parsed = res.body; }
  return { status: res.statusCode, body: parsed, headers: res.headers };
}

let VIDEO: Buffer;
function upload(token: string | null, propertyId: string, opts: { bytes?: Buffer; ip?: string; rawAuth?: string } = {}): Promise<Res> {
  const boundary = '----quota' + randomUUID();
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="property_id"\r\n\r\n${propertyId}\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="caption"\r\n\r\nquota test\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="v.mp4"\r\nContent-Type: video/mp4\r\n\r\n`),
    opts.bytes ?? VIDEO,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const authorization = opts.rawAuth ?? (token ? `Bearer ${token}` : undefined);
  return app
    .inject({
      method: 'POST', url: '/v1/host/reels', payload, remoteAddress: opts.ip ?? '127.0.0.1',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}`, ...(authorization ? { authorization } : {}) },
    })
    .then((r) => {
      let body: any = null;
      try { body = r.json(); } catch { body = r.body; }
      return { status: r.statusCode, body, headers: r.headers };
    });
}

type Host = { token: string; userId: string; prop: string };
const hosts: Record<string, Host> = {};

async function makeHost(who: string): Promise<Host> {
  const addr = email(who);
  assert.equal((await call('POST', '/auth/otp', null, { email: addr })).status, 202);
  const code = mailbox.filter((m) => m.to === addr).at(-1)!.text.match(/\b(\d{6})\b/)![1];
  const v = await call('POST', '/auth/otp/verify', null, { email: addr, code });
  assert.equal(v.status, 200);
  const token = v.body.session.access_token as string;
  assert.equal((await call('POST', '/me/roles', token, { role: 'host' })).status, 204);
  const p = await call('POST', '/v1/properties', token, { type: 'guest_house', title: `Quota ${who} ${tag}`, address: 'x', city: `QuotaCity-${tag}`, country_code: 'PK', capacity: 2, amenities: [] });
  assert.equal(p.status, 201, JSON.stringify(p.body));
  return { token, userId: v.body.session.user.id, prop: p.body.id };
}
const countReels = async (h: Host) => Number((await owner.query('select count(*) from public.property_reels where host_user_id = $1', [h.userId])).rows[0].count);

before(async () => {
  execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=360x640:rate=24', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100',
    '-t', '6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', path.join(workDir, 'v.mp4'),
  ], { stdio: 'pipe' });
  VIDEO = readFileSync(path.join(workDir, 'v.mp4'));
  app = await buildServer();
  await app.ready();
  await owner.connect();
  for (const who of ['a', 'b', 'c', 'd']) hosts[who] = await makeHost(who);
});

after(async () => {
  // Process the test reels on the private queue and archive them, so nothing looks stuck.
  await new ReelWorker({ info() {}, warn() {}, error() {} }, { concurrency: 2, queue: `quota-${tag}`, pollMs: 60_000, timeoutMs: 120_000 }).drain();
  for (const h of Object.values(hosts)) {
    const list = (await call('GET', '/v1/host/reels', h.token)).body as { id: string }[];
    for (const r of list) await call('DELETE', `/v1/host/reels/${r.id}`, h.token);
  }
  await app.close();
  await pool.end();
  await owner.end();
  console.log = realLog;
});

test('Q01 one host: the first 3 uploads are accepted, the 4th gets 429 with Retry-After and a clear message', async () => {
  const a = hosts.a;
  for (let i = 0; i < LIMIT; i++) assert.equal((await upload(a.token, a.prop)).status, 201);
  const over = await upload(a.token, a.prop);
  assert.equal(over.status, 429);
  assert.equal(over.body.error.code, 'reel_upload_quota_reached');
  assert.match(over.body.error.message, /3 videos per hour/);
  const retry = Number(over.headers['retry-after']);
  assert.ok(retry >= 3500 && retry <= 3600, `retry-after ${retry}s is about an hour away`);
  assert.equal(await countReels(a), LIMIT, 'the refused upload left no record');
});

test('Q02 a second host on the same IP is not affected by the first host reaching the quota', async () => {
  const b = hosts.b;
  assert.equal((await upload(b.token, b.prop, { ip: '127.0.0.1' })).status, 201);
  assert.equal(await countReels(b), 1);
});

test('Q03 changing IP address does not reset a host\'s quota', async () => {
  const a = hosts.a;
  for (const ip of ['10.1.2.3', '192.168.50.7', '2001:db8::1']) {
    const r = await upload(a.token, a.prop, { ip });
    assert.equal(r.status, 429, `from ${ip}`);
  }
});

test('Q04 archiving an upload does not give the slot back', async () => {
  const a = hosts.a;
  const first = ((await call('GET', '/v1/host/reels', a.token)).body as { id: string }[])[0];
  assert.equal((await call('DELETE', `/v1/host/reels/${first.id}`, a.token)).status, 200);
  assert.equal((await upload(a.token, a.prop)).status, 429);
});

test('Q05 concurrent uploads from one host: 6 at once → exactly 3 accepted, 3 refused, 3 records', async () => {
  const c = hosts.c;
  const rs = await Promise.all(Array.from({ length: 6 }, () => upload(c.token, c.prop)));
  const codes = rs.map((r) => r.status).sort();
  assert.deepEqual(codes, [201, 201, 201, 429, 429, 429], codes.join(','));
  assert.equal(await countReels(c), LIMIT);
});

test('Q06 refused uploads (invalid file) do not use up the quota', async () => {
  const d = hosts.d;
  for (let i = 0; i < 4; i++) {
    const bad = await upload(d.token, d.prop, { bytes: Buffer.from('this is not a video at all, just text '.repeat(40)) });
    assert.equal(bad.status, 415, JSON.stringify(bad.body));
  }
  assert.equal(await countReels(d), 0);
  for (let i = 0; i < LIMIT; i++) assert.equal((await upload(d.token, d.prop)).status, 201);
  assert.equal((await upload(d.token, d.prop)).status, 429);
});

test('Q07 no way round authentication: no token, a forged token, or another user\'s property', async () => {
  const a = hosts.a;
  assert.equal((await upload(null, a.prop)).status, 401);
  assert.equal((await upload(null, a.prop, { rawAuth: 'Bearer eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0.' })).status, 401);
  assert.equal((await upload(null, a.prop, { rawAuth: `Bearer ${a.token.slice(0, -3)}abc` })).status, 401);
  const stranger = await upload(hosts.b.token, a.prop);
  assert.equal(stranger.status, 403, JSON.stringify(stranger.body));
});

test('Q08 the quota function needs a signed-in caller and is not callable anonymously', async () => {
  await assert.rejects(
    owner.query(`set role anon; select * from public.reel_upload_quota(10)`).finally(() => owner.query('reset role')),
    (e: any) => e.code === '42501'
  );
});
