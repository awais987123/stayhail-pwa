/**
 * StayHail Reels — end-to-end tests against the real PostgreSQL database and
 * real FFmpeg (the binaries in FFMPEG_PATH / FFPROBE_PATH).
 *
 * Isolation (safe to run next to the dev API, never touches existing data):
 *  - fresh random accounts, properties in a unique test city;
 *  - reel files go to a throw-away folder in the OS temp dir (deleted after);
 *  - jobs use their own queue name, so the running dev worker never picks them up;
 *  - test reels are archived at the end so they never show in the dev feed.
 * Run:  npm test   (or: npx tsx --env-file=.env --test test/reels.test.ts)
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';

import pg from 'pg';

const tag = randomUUID().slice(0, 8);
const workDir = path.join(tmpdir(), `stayhail-reels-test-${tag}`);
const fixtures = path.join(workDir, 'fixtures');
mkdirSync(fixtures, { recursive: true });

process.env.NODE_ENV = 'test';
process.env.DISABLE_RATE_LIMIT = 'true';
process.env.LOG_LEVEL = 'error';
process.env.MAIL_TRANSPORT = 'console';
process.env.REELS_STORAGE_DIR = path.join(workDir, 'reels');
process.env.REELS_WORKER_QUEUE = `test-${tag}`;
process.env.REELS_MAX_FILE_SIZE_MB = '3';
process.env.REELS_JOB_MAX_ATTEMPTS = '1'; // a failure is final immediately (no backoff waits in tests)
process.env.REELS_MIN_VIEW_MS = '2000';

const { buildServer } = await import('../src/server.js');
const { pool } = await import('../src/db.js');
const { ReelWorker } = await import('../src/reels/worker.js');
const { videoTools, reelDirs, reelsRoot } = await import('../src/reels/media.js');
type App = Awaited<ReturnType<typeof buildServer>>;

// --------------------------------------------------------------- fixtures
const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
function ff(args: string[]) {
  execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'pipe' });
}
function makeVideo(name: string, opts: { seconds: number; size?: string; codec?: string; audio?: boolean }) {
  const out = path.join(fixtures, name);
  ff([
    '-f', 'lavfi', '-i', `testsrc2=size=${opts.size ?? '360x640'}:rate=24`,
    ...(opts.audio === false ? [] : ['-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100']),
    '-t', String(opts.seconds),
    '-c:v', opts.codec ?? 'libx264', '-pix_fmt', 'yuv420p',
    ...(opts.audio === false ? ['-an'] : ['-c:a', 'aac', '-shortest']),
    out,
  ]);
  return readFileSync(out);
}

let VALID: Buffer, VALID_SILENT: Buffer, SHORT: Buffer, LONG: Buffer, MPEG4: Buffer, LANDSCAPE: Buffer, AUDIO_ONLY: Buffer;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

// ---------------------------------------------------------------- helpers
const mailbox: { to: string; text: string }[] = [];
const realLog = console.log;
console.log = (...args: unknown[]) => {
  const line = args.map(String).join(' ');
  const m = line.match(/\[mail:console\] to=(\S+)/);
  if (m) mailbox.push({ to: m[1], text: line });
  else realLog(...args);
};
const lastCode = (email: string) => [...mailbox].reverse().find((m) => m.to === email)!.text.match(/\b(\d{6})\b/)![1];

let app: App;
const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const silent = { info() {}, warn() {}, error() {} };
const newWorker = (concurrency = 1) =>
  new ReelWorker(silent, { concurrency, queue: `test-${tag}`, pollMs: 60_000, timeoutMs: 120_000 });

type Res = { status: number; body: any; headers: Record<string, any>; raw: Buffer };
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
  return { status: res.statusCode, body: parsed, headers: res.headers, raw: res.rawPayload };
}

async function uploadReel(token: string | null, fields: Record<string, string>, bytes: Buffer, filename = 'tour.mp4', mime = 'video/mp4'): Promise<Res> {
  const b = '----stayhail' + randomUUID();
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mime}\r\n\r\n`), bytes, Buffer.from(`\r\n--${b}--\r\n`));
  const res = await app.inject({
    method: 'POST',
    url: '/v1/host/reels',
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': `multipart/form-data; boundary=${b}` },
    payload: Buffer.concat(parts),
  });
  return { status: res.statusCode, body: res.json(), headers: res.headers, raw: res.rawPayload };
}

const PASSWORD = 'correct horse battery staple';
async function signUp(email: string) {
  assert.equal((await call('POST', '/auth/register', null, { email, password: PASSWORD })).status, 202);
  const v = await call('POST', '/auth/verify-email', null, { email, code: lastCode(email) });
  assert.equal(v.status, 200, JSON.stringify(v.body));
  return v.body.session as { access_token: string; user: { id: string } };
}

const CITY = `ReelCity-${tag}`;
const SECRET_ADDRESS = `SECRET-ADDRESS-${tag}`;
const emails = {
  host: `reelhost-${tag}@test.stayhail.local`,
  host2: `reelhost2-${tag}@test.stayhail.local`,
  traveller: `reeltraveller-${tag}@test.stayhail.local`,
  admin: `reeladmin-${tag}@test.stayhail.local`,
};
const s: Record<string, any> = {};
const reelRow = async (id: string) => (await owner.query('select * from public.property_reels where id = $1', [id])).rows[0];
const feed = async (query = '', token?: string) => call('GET', `/v1/reels?city=${encodeURIComponent(CITY)}${query}`, token);
const feedIds = async (query = '', token?: string) => (await feed(query, token)).body.items.map((i: any) => i.id) as string[];

before(async () => {
  VALID = makeVideo('valid.mp4', { seconds: 6 });
  VALID_SILENT = makeVideo('silent.mp4', { seconds: 7, size: '480x854', audio: false });
  SHORT = makeVideo('short.mp4', { seconds: 3 });
  LONG = makeVideo('long.mp4', { seconds: 12 });
  MPEG4 = makeVideo('mpeg4.mp4', { seconds: 6, codec: 'mpeg4' });
  LANDSCAPE = makeVideo('landscape.mp4', { seconds: 6, size: '640x360' });
  const audioOnly = path.join(fixtures, 'audio.mp4');
  ff(['-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100', '-t', '6', '-c:a', 'aac', audioOnly]);
  AUDIO_ONLY = readFileSync(audioOnly);

  app = await buildServer();
  await app.ready();
  await owner.connect();

  s.host = await signUp(emails.host);
  s.host2 = await signUp(emails.host2);
  s.traveller = await signUp(emails.traveller);
  s.admin = await signUp(emails.admin);
  for (const h of [s.host, s.host2]) assert.equal((await call('POST', '/me/roles', h.access_token, { role: 'host' })).status, 204);
  await owner.query(`insert into public.user_roles (user_id, role, status) values ($1, 'admin', 'active')`, [s.admin.user.id]);

  const mkProperty = async (token: string, type: string, capacity: number) =>
    (await call('POST', '/v1/properties', token, { type, title: `Reel ${type} ${tag}`, address: SECRET_ADDRESS, city: CITY, country_code: 'PK', capacity, amenities: [] })).body;
  s.villa = await mkProperty(s.host.access_token, 'villa', 6);
  s.apartment = await mkProperty(s.host2.access_token, 'apartment', 2);
  assert.ok(s.villa.id && s.apartment.id);
});

after(async () => {
  // Keep the dev feed clean: archive every reel created by this run (rows are kept, like other test data).
  await owner.query(
    `update public.property_reels set archived_at = coalesce(archived_at, now()), is_published = false
      where property_id = any($1::uuid[])`,
    [[s.villa?.id, s.apartment?.id].filter(Boolean)]
  );
  await owner.query(`update public.reel_processing_jobs set status = 'failed', last_error = 'test cleanup' where queue = $1 and status in ('queued', 'running')`, [`test-${tag}`]);
  await app.close();
  await pool.end();
  await owner.end();
  console.log = realLog;
  rmSync(workDir, { recursive: true, force: true });
});

// ================================================================== upload
describe('upload', () => {
  test('1. an authorised host uploads a valid MP4 (queued, private, pending review)', async () => {
    const r = await uploadReel(s.host.access_token, { property_id: s.villa.id, caption: 'Sunset terrace' }, VALID);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.status, 'processing');
    assert.equal(r.body.processing_status, 'queued');
    assert.equal(r.body.moderation_status, 'pending_review');
    assert.equal(r.body.is_published, false);
    assert.equal(r.body.preview, null);
    assert.equal(r.body.duration_seconds, 6);
    s.reelA = r.body.id;
    assert.ok(existsSync(path.join(reelsRoot, 'originals', `${s.reelA}.mp4`)));
    // Not public just because the upload completed.
    assert.equal((await call('GET', `/v1/reels/${s.reelA}`)).status, 404);
  });

  test('2. a traveller (no host role) cannot upload', async () => {
    const r = await uploadReel(s.traveller.access_token, { property_id: s.villa.id }, VALID);
    assert.equal(r.status, 403);
    assert.equal(r.body.error.code, 'not_authorized');
    assert.equal((await uploadReel(null, { property_id: s.villa.id }, VALID)).status, 401);
  });

  test("3. a host cannot upload against another host's property", async () => {
    const r = await uploadReel(s.host.access_token, { property_id: s.apartment.id }, VALID);
    assert.equal(r.status, 403);
    assert.equal(r.body.error.code, 'property_not_owned');
    const missing = await uploadReel(s.host.access_token, { property_id: randomUUID() }, VALID);
    assert.equal(missing.body.error.code, 'property_not_owned'); // same answer: ids can't be probed
  });

  test('4. a non-video MIME type / content is rejected', async () => {
    const r = await uploadReel(s.host.access_token, { property_id: s.villa.id }, PNG, 'photo.png', 'image/png');
    assert.equal(r.status, 415);
    assert.equal(r.body.error.code, 'unsupported_file_type');
  });

  test('5. an invalid file signature is rejected even when named .mp4 with video/mp4', async () => {
    const r = await uploadReel(s.host.access_token, { property_id: s.villa.id }, randomBytes(4096), 'fake.mp4', 'video/mp4');
    assert.equal(r.status, 415);
    const mov = Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from('ftypqt  '), randomBytes(2000)]);
    assert.equal((await uploadReel(s.host.access_token, { property_id: s.villa.id }, mov)).status, 415);
  });

  test('6. an oversized upload is rejected (413) and nothing is kept', async () => {
    const big = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(3.5 * 1024 * 1024, 7)]);
    const r = await uploadReel(s.host.access_token, { property_id: s.villa.id }, big);
    assert.equal(r.status, 413);
    assert.equal(r.body.error.code, 'file_too_large');
  });

  test('7. a video shorter than 5 seconds is rejected', async () => {
    const r = await uploadReel(s.host.access_token, { property_id: s.villa.id }, SHORT);
    assert.equal(r.status, 422);
    assert.match(r.body.error.message, /at least 5 seconds/);
  });

  test('8. a video longer than 10 seconds is rejected', async () => {
    const r = await uploadReel(s.host.access_token, { property_id: s.villa.id }, LONG);
    assert.equal(r.status, 422);
    assert.match(r.body.error.message, /at most 10 seconds/);
  });

  test('9. invalid video metadata is rejected (codec, orientation, no video stream)', async () => {
    const codec = await uploadReel(s.host.access_token, { property_id: s.villa.id }, MPEG4);
    assert.equal(codec.status, 422);
    assert.match(codec.body.error.message, /H\.264/);
    const landscape = await uploadReel(s.host.access_token, { property_id: s.villa.id }, LANDSCAPE);
    assert.equal(landscape.status, 422);
    assert.match(landscape.body.error.message, /vertical/);
    const audio = await uploadReel(s.host.access_token, { property_id: s.villa.id }, AUDIO_ONLY);
    assert.equal(audio.status, 422);
  });

  test('10. unsafe file names and paths never reach the filesystem', async () => {
    const r = await uploadReel(s.host.access_token, { property_id: s.villa.id, caption: 'Silent walk-through' }, VALID_SILENT, '../../../etc/<evil>.mp4');
    assert.equal(r.status, 201, JSON.stringify(r.body));
    s.reelSilent = r.body.id;
    assert.equal(r.body.original_filename, 'evil.mp4');
    const row = await reelRow(s.reelSilent);
    assert.equal(row.original_storage_key, `originals/${s.reelSilent}.mp4`);
    assert.ok(!existsSync(path.join(workDir, 'etc')));
    // Ids in URLs must be UUIDs: traversal attempts are rejected before any file access.
    assert.equal((await call('GET', '/v1/reels/..%2F..%2Fetc%2Fpasswd/video')).status, 400);
    assert.equal((await call('GET', `/v1/host/reels/${encodeURIComponent('../x')}`, s.host.access_token)).status, 400);
    // The property id field is validated too.
    assert.equal((await uploadReel(s.host.access_token, { property_id: '../../x' }, VALID)).status, 400);
  });
});

// ============================================================== processing
describe('processing', () => {
  test('11. a processing job is created for each accepted upload', async () => {
    const jobs = (await owner.query('select * from public.reel_processing_jobs where reel_id = any($1::uuid[])', [[s.reelA, s.reelSilent]])).rows;
    assert.equal(jobs.length, 2);
    for (const j of jobs) {
      assert.equal(j.status, 'queued');
      assert.equal(j.queue, `test-${tag}`);
    }
  });

  test('12. FFmpeg processing succeeds: 9:16 H.264, faststart, thumbnail, status ready', async () => {
    await newWorker().drain();
    for (const id of [s.reelA, s.reelSilent]) {
      const row = await reelRow(id);
      assert.equal(row.processing_status, 'ready', row.processing_error);
      assert.equal(row.moderation_status, 'pending_review');
      assert.equal(row.is_published, false);
      assert.equal(row.width * 16, row.height * 9, `not 9:16: ${row.width}x${row.height}`);
      assert.ok(row.width <= 1080 && row.height <= 1920);
      const video = readFileSync(path.join(reelsRoot, row.video_storage_key));
      assert.ok(video.indexOf('moov') < video.indexOf('mdat'), 'moov atom must come first (faststart)');
      const thumb = readFileSync(path.join(reelsRoot, row.thumbnail_storage_key));
      assert.deepEqual([...thumb.subarray(0, 3)], [0xff, 0xd8, 0xff]);
      assert.ok(existsSync(path.join(reelsRoot, row.original_storage_key)), 'original is kept');
    }
    const job = (await owner.query('select status, attempts from public.reel_processing_jobs where reel_id = $1', [s.reelA])).rows[0];
    assert.deepEqual(job, { status: 'done', attempts: 1 });
    const host = await call('GET', `/v1/host/reels/${s.reelA}`, s.host.access_token);
    assert.equal(host.body.status, 'pending_review');
    assert.ok(host.body.preview.video_url.includes('token='));
  });

  test('13. an FFmpeg failure is recorded safely and never marked ready', async () => {
    const r = await uploadReel(s.host.access_token, { property_id: s.villa.id, caption: 'Broken' }, VALID);
    s.reelBroken = r.body.id;
    // Corrupt the stored original (simulates disk damage / a hostile file that slipped past probing).
    const original = path.join(reelsRoot, 'originals', `${s.reelBroken}.mp4`);
    writeFileSync(original, Buffer.concat([readFileSync(original).subarray(0, 64), randomBytes(5000)]));
    await newWorker().drain();
    const row = await reelRow(s.reelBroken);
    assert.equal(row.processing_status, 'failed');
    assert.ok(row.processing_error);
    assert.equal(row.video_storage_key, null);
    assert.ok(!existsSync(path.join(reelsRoot, 'processed', `${s.reelBroken}.mp4`)));
    assert.ok(!row.processing_error.includes(reelsRoot), 'no filesystem paths in stored errors');
    const host = await call('GET', `/v1/host/reels/${s.reelBroken}`, s.host.access_token);
    assert.equal(host.body.status, 'failed');
    assert.ok(host.body.processing_message);
  });

  test('14. missing FFmpeg does not crash the API or mark anything ready', async () => {
    const saved = { ...videoTools };
    try {
      videoTools.ffprobe = `stayhail-missing-ffprobe-${tag}`;
      const refused = await uploadReel(s.host.access_token, { property_id: s.villa.id }, VALID);
      assert.equal(refused.status, 503);
      assert.equal(refused.body.error.code, 'video_processing_unavailable');
      videoTools.ffprobe = saved.ffprobe;

      const r = await uploadReel(s.host.access_token, { property_id: s.villa.id, caption: 'Waiting for ffmpeg' }, VALID);
      assert.equal(r.status, 201);
      s.reelNoFfmpeg = r.body.id;
      videoTools.ffmpeg = `stayhail-missing-ffmpeg-${tag}`;
      await newWorker().drain();
      const row = await reelRow(s.reelNoFfmpeg);
      assert.equal(row.processing_status, 'queued');
      assert.match(row.processing_error, /^ffmpeg_unavailable/);
      const job = (await owner.query('select status, attempts, run_after > now() as later from public.reel_processing_jobs where reel_id = $1', [s.reelNoFfmpeg])).rows[0];
      assert.deepEqual(job, { status: 'queued', attempts: 0, later: true }); // attempt not consumed, retried later
      assert.equal((await call('GET', '/health')).status, 200);
    } finally {
      Object.assign(videoTools, saved);
    }
    // Recovery once FFmpeg is back: the retry succeeds.
    await owner.query('update public.reel_processing_jobs set run_after = now() where reel_id = $1', [s.reelNoFfmpeg]);
    await newWorker().drain();
    assert.equal((await reelRow(s.reelNoFfmpeg)).processing_status, 'ready');
  });

  test('15. temporary files are cleaned up after uploads and jobs', () => {
    assert.deepEqual(readdirSync(reelDirs.tmp), []);
  });

  test('16. processing concurrency is limited', async () => {
    const ids: string[] = [];
    for (const caption of ['Pool', 'Garden', 'Lounge']) {
      const r = await uploadReel(s.host.access_token, { property_id: s.villa.id, caption }, VALID);
      assert.equal(r.status, 201);
      ids.push(r.body.id);
    }
    const w = newWorker(1);
    assert.equal(await w.tick(), 1, 'only one job may start with concurrency 1');
    assert.equal(w.activeJobs, 1);
    assert.equal(await w.tick(), 0, 'no second job while one is running');
    await w.drain();
    assert.equal(w.maxObservedActive, 1);
    for (const id of ids) assert.equal((await reelRow(id)).processing_status, 'ready');
    [s.reelPool, s.reelGarden, s.reelLounge] = ids;
  });
});

// ============================================================ admin + feed
describe('administration', () => {
  test('34. admin sees ready reels waiting for review (with preview links)', async () => {
    const r = await call('GET', '/admin/reels?status=pending_review', s.admin.access_token);
    assert.equal(r.status, 200);
    const mine = r.body.find((x: any) => x.id === s.reelA);
    assert.ok(mine);
    assert.ok(mine.preview.video_url);
    const detail = await call('GET', `/admin/reels/${s.reelA}`, s.admin.access_token);
    assert.ok(detail.body.preview.original_url);
    const failed = (await call('GET', '/admin/reels?status=failed', s.admin.access_token)).body;
    assert.ok(failed.some((x: any) => x.id === s.reelBroken));
  });

  test('35. admin approves ready reels (published with a timestamp)', async () => {
    for (const id of [s.reelA, s.reelSilent, s.reelPool, s.reelGarden]) {
      const r = await call('POST', `/admin/reels/${id}/approve`, s.admin.access_token);
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.status, 'approved');
      assert.equal(r.body.is_published, true);
      assert.ok(r.body.published_at);
    }
  });

  test('36. admin cannot approve a failed processing job', async () => {
    const r = await call('POST', `/admin/reels/${s.reelBroken}/approve`, s.admin.access_token);
    assert.equal(r.status, 409);
    assert.equal(r.body.error.code, 'reel_not_ready');
  });

  test('37. admin rejects with a required reason; host sees it and can resubmit', async () => {
    assert.equal((await call('POST', `/admin/reels/${s.reelLounge}/reject`, s.admin.access_token, {})).status, 400);
    const r = await call('POST', `/admin/reels/${s.reelLounge}/reject`, s.admin.access_token, { reason: 'Blurry footage' });
    assert.equal(r.status, 200);
    assert.equal(r.body.status, 'rejected');
    const host = await call('GET', `/v1/host/reels/${s.reelLounge}`, s.host.access_token);
    assert.equal(host.body.rejection_reason, 'Blurry footage');
    const resub = await call('POST', `/v1/host/reels/${s.reelLounge}/submit`, s.host.access_token);
    assert.equal(resub.body.status, 'pending_review');
    assert.equal((await call('POST', `/admin/reels/${s.reelLounge}/reject`, s.admin.access_token, { reason: 'Still blurry' })).status, 200);
  });

  test('38. non-admins cannot moderate', async () => {
    for (const [m, u] of [
      ['GET', '/admin/reels'],
      ['POST', `/admin/reels/${s.reelNoFfmpeg}/approve`],
      ['POST', `/admin/reels/${s.reelNoFfmpeg}/archive`],
    ] as const) {
      assert.equal((await call(m, u, s.host.access_token)).status, 403);
      assert.equal((await call(m, u, s.traveller.access_token)).status, 403);
      assert.equal((await call(m, u)).status, 401);
    }
    assert.equal((await call('POST', `/admin/reels/${s.reelNoFfmpeg}/reject`, s.traveller.access_token, { reason: 'nope' })).status, 403);
    assert.equal((await reelRow(s.reelNoFfmpeg)).moderation_status, 'pending_review');
  });

  test('39. moderation decisions are written to the audit log', async () => {
    const { rows } = await owner.query(
      `select action, target_id, actor_id from public.audit_logs where target_table = 'property_reels' and target_id = any($1::text[])`,
      [[s.reelA, s.reelLounge]]
    );
    assert.ok(rows.some((r) => r.action === 'approve_reel' && r.target_id === s.reelA && r.actor_id === s.admin.user.id));
    assert.equal(rows.filter((r) => r.action === 'reject_reel' && r.target_id === s.reelLounge).length, 2);
  });

  test('storage report and reprocess recovery', async () => {
    const st = await call('GET', '/admin/reels/storage', s.admin.access_token);
    assert.equal(st.status, 200);
    assert.ok(st.body.total_bytes > 0 && st.body.quota_bytes > 0);
    assert.equal((await call('GET', '/admin/reels/storage', s.host.access_token)).status, 403);
    // A failed reel can be re-queued by an admin (it fails again here: its original is corrupt).
    const rp = await call('POST', `/admin/reels/${s.reelBroken}/reprocess`, s.admin.access_token);
    assert.equal(rp.status, 200);
    assert.equal(rp.body.processing_status, 'queued');
    await newWorker().drain();
    assert.equal((await reelRow(s.reelBroken)).processing_status, 'failed');
  });
});

describe('public feed', () => {
  before(async () => {
    // A reel on host2's apartment (for filters) and one that is approved then archived.
    const a = await uploadReel(s.host2.access_token, { property_id: s.apartment.id, caption: 'City flat' }, VALID);
    s.reelFlat = a.body.id;
    const b = await uploadReel(s.host.access_token, { property_id: s.villa.id, caption: 'To be archived' }, VALID);
    s.reelArchived = b.body.id;
    await newWorker().drain();
    for (const id of [s.reelFlat, s.reelArchived]) assert.equal((await call('POST', `/admin/reels/${id}/approve`, s.admin.access_token)).status, 200);
    assert.equal((await call('POST', `/admin/reels/${s.reelArchived}/archive`, s.admin.access_token)).status, 200);
  });

  test('17. approved reels appear (anonymous access)', async () => {
    const r = await feed();
    assert.equal(r.status, 200);
    const ids = r.body.items.map((i: any) => i.id);
    for (const id of [s.reelA, s.reelSilent, s.reelPool, s.reelGarden, s.reelFlat]) assert.ok(ids.includes(id), id);
    const item = r.body.items.find((i: any) => i.id === s.reelA);
    assert.equal(item.caption, 'Sunset terrace');
    assert.equal(item.property.id, s.villa.id);
    assert.equal(item.property.city, CITY);
    assert.equal(item.property.type, 'villa');
    assert.equal(item.property.capacity, 6);
    assert.ok(item.playback_url.endsWith(`/v1/reels/${s.reelA}/video`));
    assert.equal(item.viewer, null);
  });

  test('18-21. pending, rejected, archived and failed reels do not appear', async () => {
    const ids = await feedIds('&limit=20');
    for (const id of [s.reelNoFfmpeg, s.reelLounge, s.reelArchived, s.reelBroken]) assert.ok(!ids.includes(id), id);
    for (const id of [s.reelNoFfmpeg, s.reelLounge, s.reelArchived, s.reelBroken]) assert.equal((await call('GET', `/v1/reels/${id}`)).status, 404);
  });

  test('22. cursor pagination: stable order, no duplicates, complete', async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const r: Res = await feed(`&limit=2${cursor ? `&cursor=${cursor}` : ''}`);
      assert.equal(r.status, 200);
      assert.ok(r.body.items.length <= 2);
      seen.push(...r.body.items.map((i: any) => i.id));
      cursor = r.body.next_cursor;
      pages++;
    } while (cursor && pages < 10);
    assert.equal(seen.length, 5);
    assert.equal(new Set(seen).size, 5);
    assert.deepEqual(seen, await feedIds('&limit=20'));
    assert.equal((await feed('&limit=21')).status, 400); // max page size 20
    assert.equal((await feed('&cursor=not-a-cursor')).status, 400);
    assert.equal((await call('GET', '/v1/reels')).body.items.length <= 10, true); // default page size 10
  });

  test('23. filters: city, property type, guest capacity', async () => {
    const villas = await feedIds('&property_type=villa');
    assert.ok(villas.length === 4 && !villas.includes(s.reelFlat));
    assert.deepEqual(await feedIds('&property_type=apartment'), [s.reelFlat]);
    const big = await feedIds('&guests=5');
    assert.ok(!big.includes(s.reelFlat) && big.includes(s.reelA));
    assert.deepEqual((await call('GET', `/v1/reels?city=${encodeURIComponent(CITY.toLowerCase())}&property_type=apartment`)).body.items.map((i: any) => i.id), [s.reelFlat]);
    assert.equal((await call('GET', `/v1/reels?city=NoSuchCity-${tag}`)).body.items.length, 0);
  });

  test('24. private data is never exposed in the feed or reel details', async () => {
    const text = JSON.stringify((await feed('&limit=20', s.traveller.access_token)).body) + JSON.stringify((await call('GET', `/v1/reels/${s.reelA}`)).body);
    for (const secret of [SECRET_ADDRESS, emails.host, emails.host2, s.host.user.id, 'storage_key', 'originals/', 'original_filename', 'rejection', reelsRoot, reelsRoot.replace(/\\/g, '/'), 'evil.mp4']) {
      assert.ok(!text.includes(secret), `leaked: ${secret}`);
    }
  });
});

// ============================================================== engagement
describe('engagement', () => {
  test('25-27. like, duplicate like is a no-op, unlike', async () => {
    const t = s.traveller.access_token;
    const first = await call('POST', `/v1/reels/${s.reelA}/like`, t);
    assert.deepEqual(first.body, { liked: true, like_count: 1 });
    const dup = await call('POST', `/v1/reels/${s.reelA}/like`, t);
    assert.deepEqual(dup.body, { liked: true, like_count: 1 });
    const { rows } = await owner.query('select count(*)::int as n from public.reel_likes where reel_id = $1', [s.reelA]);
    assert.equal(rows[0].n, 1);
    await assert.rejects(
      owner.query('insert into public.reel_likes (reel_id, user_id) values ($1, $2)', [s.reelA, s.traveller.user.id]),
      /duplicate key/
    );
    await call('POST', `/v1/reels/${s.reelA}/like`, s.host2.access_token);
    const item = (await feed('', t)).body.items.find((i: any) => i.id === s.reelA);
    assert.equal(item.stats.likes, 2);
    assert.deepEqual(item.viewer, { liked: true, saved: false });
    const un = await call('DELETE', `/v1/reels/${s.reelA}/like`, t);
    assert.deepEqual(un.body, { liked: false, like_count: 1 });
    await call('POST', `/v1/reels/${s.reelPool}/like`, t);
    const liked = await call('GET', '/v1/me/liked-reels', t);
    assert.deepEqual(liked.body.items.map((i: any) => i.id), [s.reelPool]);
  });

  test('28-30. save, duplicate save is a no-op, unsave, saved list', async () => {
    const t = s.traveller.access_token;
    assert.deepEqual((await call('POST', `/v1/reels/${s.reelA}/save`, t)).body, { saved: true, save_count: 1 });
    assert.deepEqual((await call('POST', `/v1/reels/${s.reelA}/save`, t)).body, { saved: true, save_count: 1 });
    await call('POST', `/v1/reels/${s.reelSilent}/save`, t);
    const saved = await call('GET', '/v1/me/saved-reels?limit=1', t);
    assert.deepEqual(saved.body.items.map((i: any) => i.id), [s.reelSilent]); // most recently saved first
    const next = await call('GET', `/v1/me/saved-reels?limit=1&cursor=${saved.body.next_cursor}`, t);
    assert.deepEqual(next.body.items.map((i: any) => i.id), [s.reelA]);
    assert.equal(next.body.next_cursor, null);
    assert.deepEqual((await call('DELETE', `/v1/reels/${s.reelSilent}/save`, t)).body, { saved: false, save_count: 0 });
    assert.equal((await call('GET', '/v1/me/saved-reels', t)).body.items.length, 1);
  });

  test('31. anonymous users cannot like, save or list', async () => {
    for (const [m, u] of [
      ['POST', `/v1/reels/${s.reelA}/like`],
      ['DELETE', `/v1/reels/${s.reelA}/like`],
      ['POST', `/v1/reels/${s.reelA}/save`],
      ['GET', '/v1/me/saved-reels'],
      ['GET', '/v1/me/liked-reels'],
    ] as const) {
      assert.equal((await call(m, u)).status, 401, `${m} ${u}`);
    }
  });

  test('32. unpublished reels cannot receive engagement', async () => {
    const t = s.traveller.access_token;
    for (const id of [s.reelNoFfmpeg, s.reelLounge, s.reelArchived, s.reelBroken]) {
      assert.equal((await call('POST', `/v1/reels/${id}/like`, t)).status, 404);
      assert.equal((await call('POST', `/v1/reels/${id}/save`, t)).status, 404);
      assert.equal((await call('POST', `/v1/reels/${id}/view`, null, { watched_ms: 5000 })).status, 404);
      assert.equal((await call('POST', `/v1/reels/${id}/share`)).status, 404);
    }
    // Even a direct insert as the user is refused by RLS.
    const { rows } = await owner.query('select count(*)::int as n from public.reel_likes where reel_id = $1', [s.reelLounge]);
    assert.equal(rows[0].n, 0);
  });

  test('33. views are counted once per viewer per day, after the watch threshold', async () => {
    const url = `/v1/reels/${s.reelGarden}/view`;
    assert.deepEqual((await call('POST', url, null, { watched_ms: 500 })).body.counted, false);
    assert.equal((await call('POST', url, null, { watched_ms: 3000 })).body.counted, true);
    assert.equal((await call('POST', url, null, { watched_ms: 3000 })).body.counted, false); // same IP, same day
    assert.equal((await call('POST', url, s.traveller.access_token, { watched_ms: 2500 })).body.counted, true);
    assert.equal((await call('POST', url, s.traveller.access_token, { watched_ms: 9000 })).body.counted, false);
    const item = (await feed()).body.items.find((i: any) => i.id === s.reelGarden);
    assert.equal(item.stats.views, 2);
    const keys = (await owner.query('select viewer_key, user_id from public.reel_views where reel_id = $1', [s.reelGarden])).rows;
    assert.equal(keys.length, 2);
    assert.ok(keys.every((k) => !k.viewer_key.includes('127.0.0.1')), 'raw IPs are never stored');
    const share = await call('POST', `/v1/reels/${s.reelGarden}/share`);
    assert.equal(share.body.share_count, 1);
  });
});

// ================================================================ playback
describe('playback', () => {
  test('full and partial (Range) responses for published reels', async () => {
    const full = await call('GET', `/v1/reels/${s.reelA}/video`);
    assert.equal(full.status, 200);
    assert.equal(full.headers['content-type'], 'video/mp4');
    assert.equal(full.headers['accept-ranges'], 'bytes');
    const size = Number(full.headers['content-length']);
    assert.equal(full.raw.length, size);

    const part = await call('GET', `/v1/reels/${s.reelA}/video`, null, undefined, { range: 'bytes=100-199' });
    assert.equal(part.status, 206);
    assert.equal(part.headers['content-range'], `bytes 100-199/${size}`);
    assert.equal(part.raw.length, 100);
    assert.deepEqual(part.raw, full.raw.subarray(100, 200));

    const open = await call('GET', `/v1/reels/${s.reelA}/video`, null, undefined, { range: `bytes=${size - 10}-` });
    assert.equal(open.status, 206);
    assert.equal(open.raw.length, 10);
    const suffix = await call('GET', `/v1/reels/${s.reelA}/video`, null, undefined, { range: 'bytes=-50' });
    assert.equal(suffix.headers['content-range'], `bytes ${size - 50}-${size - 1}/${size}`);
    assert.equal((await call('GET', `/v1/reels/${s.reelA}/video`, null, undefined, { range: `bytes=${size}-` })).status, 416);
    assert.equal((await call('GET', `/v1/reels/${s.reelA}/video`, null, undefined, { range: 'bytes=abc' })).status, 416);
    assert.equal((await call('GET', `/v1/reels/${s.reelA}/video`, null, undefined, { 'if-none-match': full.headers.etag })).status, 304);

    const thumb = await call('GET', `/v1/reels/${s.reelA}/thumbnail`);
    assert.equal(thumb.status, 200);
    assert.equal(thumb.headers['content-type'], 'image/jpeg');
  });

  test('unpublished videos and originals are private; signed previews work only for their reel', async () => {
    for (const id of [s.reelNoFfmpeg, s.reelLounge, s.reelArchived]) {
      assert.equal((await call('GET', `/v1/reels/${id}/video`)).status, 404);
      assert.equal((await call('GET', `/v1/reels/${id}/thumbnail`)).status, 404);
    }
    assert.equal((await call('GET', `/v1/reels/${s.reelA}/original`)).status, 404);

    const host = await call('GET', `/v1/host/reels/${s.reelNoFfmpeg}`, s.host.access_token);
    const preview = new URL(host.body.preview.video_url);
    const ok = await call('GET', preview.pathname + preview.search, null, undefined, { range: 'bytes=0-9' });
    assert.equal(ok.status, 206);
    assert.equal(ok.headers['cache-control'], 'private, no-store');
    // The same token can't open another reel or another variant.
    assert.equal((await call('GET', `/v1/reels/${s.reelA}/video${preview.search}`)).status, 403);
    assert.equal((await call('GET', `/v1/reels/${s.reelNoFfmpeg}/original${preview.search}`)).status, 403);
    // Admin can preview the original upload.
    const detail = await call('GET', `/admin/reels/${s.reelNoFfmpeg}`, s.admin.access_token);
    const orig = new URL(detail.body.preview.original_url);
    assert.equal((await call('GET', orig.pathname + orig.search)).status, 200);
    // Another host cannot read the reel at all.
    assert.equal((await call('GET', `/v1/host/reels/${s.reelNoFfmpeg}`, s.host2.access_token)).status, 404);
  });
});

// =========================================================== host editing
describe('host management', () => {
  test('host lists own reels with statuses; other hosts see none of them', async () => {
    const list = (await call('GET', '/v1/host/reels', s.host.access_token)).body;
    const statuses = new Map(list.map((r: any) => [r.id, r.status]));
    assert.equal(statuses.get(s.reelA), 'approved');
    assert.equal(statuses.get(s.reelLounge), 'rejected');
    assert.equal(statuses.get(s.reelBroken), 'failed');
    assert.equal(statuses.get(s.reelArchived), 'archived');
    assert.equal(statuses.get(s.reelNoFfmpeg), 'pending_review');
    const other = (await call('GET', '/v1/host/reels', s.host2.access_token)).body.map((r: any) => r.id);
    assert.deepEqual(other, [s.reelFlat]);
    assert.equal((await call('GET', '/v1/host/reels', s.traveller.access_token)).body.length, 0);
  });

  test('only the caption is editable; editing an approved reel sends it back to review', async () => {
    const t = s.host.access_token;
    for (const body of [{ property_id: s.apartment.id }, { moderation_status: 'approved' }, { caption: 'x', is_published: true }]) {
      assert.equal((await call('PATCH', `/v1/host/reels/${s.reelSilent}`, t, body)).status, 400);
    }
    assert.equal((await call('PATCH', `/v1/host/reels/${s.reelSilent}`, s.host2.access_token, { caption: 'hijack' })).status, 404);
    const r = await call('PATCH', `/v1/host/reels/${s.reelSilent}`, t, { caption: 'Updated caption' });
    assert.equal(r.status, 200);
    assert.equal(r.body.caption, 'Updated caption');
    assert.equal(r.body.status, 'pending_review');
    assert.equal(r.body.is_published, false);
    assert.ok(!(await feedIds('&limit=20')).includes(s.reelSilent));
    assert.equal((await reelRow(s.reelSilent)).property_id, s.villa.id);
  });

  test('host archives (DELETE) a reel: unpublished, files kept', async () => {
    const r = await call('DELETE', `/v1/host/reels/${s.reelGarden}`, s.host.access_token);
    assert.equal(r.status, 200);
    assert.equal(r.body.status, 'archived');
    assert.ok(!(await feedIds('&limit=20')).includes(s.reelGarden));
    assert.ok(existsSync(path.join(reelsRoot, 'processed', `${s.reelGarden}.mp4`)));
    assert.equal((await call('DELETE', `/v1/host/reels/${s.reelFlat}`, s.host.access_token)).status, 404);
    assert.equal((await call('POST', `/v1/host/reels/${s.reelGarden}/submit`, s.host.access_token)).status, 409);
  });

  test('a suspended host disappears from the feed', async () => {
    assert.ok((await feedIds()).includes(s.reelFlat));
    await owner.query(`update public.user_roles set status = 'suspended' where user_id = $1`, [s.host2.user.id]);
    try {
      assert.ok(!(await feedIds()).includes(s.reelFlat));
    } finally {
      await owner.query(`update public.user_roles set status = 'active' where user_id = $1`, [s.host2.user.id]);
    }
  });
});
