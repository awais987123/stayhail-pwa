/**
 * Read-only reels integrity report — run after a restore, or any time:
 *   npm run reels:check                                   (development)
 *   docker compose run --rm api node dist/cli/reels-check.js   (production)
 *
 * Reports: reels whose files are missing on disk, files on disk with no reel
 * row (orphans), failed reels, jobs stuck in 'running', and tmp leftovers.
 * Changes nothing. Exit code 1 when a problem is found.
 * Recovery: failed reels -> POST /admin/reels/:id/reprocess (admin);
 * missing files -> restore the files archive (deploy/scripts/restore.sh).
 */
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';

import pg from 'pg';

import { config } from '../config.js';
import { reelDirs, reelsRoot } from '../reels/media.js';

const url = process.env.MIGRATION_DATABASE_URL ?? config.DATABASE_URL;
const client = new pg.Client({ connectionString: url });
await client.connect();

type Row = {
  id: string;
  processing_status: string;
  is_published: boolean;
  archived_at: Date | null;
  original_storage_key: string;
  video_storage_key: string | null;
  thumbnail_storage_key: string | null;
};
let rows: Row[];
try {
  rows = (
    await client.query<Row>(
      'select id, processing_status, is_published, archived_at, original_storage_key, video_storage_key, thumbnail_storage_key from public.property_reels'
    )
  ).rows;
} catch (err) {
  console.error('Could not read public.property_reels. Run this with MIGRATION_DATABASE_URL (the schema owner) set.');
  throw err;
}

const exists = async (key: string) => !!(await stat(path.join(reelsRoot, ...key.split('/'))).catch(() => null));
const problems: string[] = [];
const warnings: string[] = []; // archived reels are never served, so a missing file there is not an outage
const referenced = new Set<string>();

for (const r of rows) {
  for (const key of [r.original_storage_key, r.video_storage_key, r.thumbnail_storage_key]) {
    if (!key) continue;
    referenced.add(key);
    if (!(await exists(key))) {
      if (r.archived_at) warnings.push(`missing file: ${key} (archived reel ${r.id})`);
      else problems.push(`missing file: ${key} (${r.is_published ? 'PUBLISHED reel' : 'reel'} ${r.id})`);
    }
  }
}

const orphans: string[] = [];
for (const dir of ['originals', 'processed', 'thumbnails'] as const) {
  for (const name of await readdir(reelDirs[dir]).catch(() => [] as string[])) {
    if (!referenced.has(`${dir}/${name}`)) orphans.push(`${dir}/${name}`);
  }
}

const failed = rows.filter((r) => r.processing_status === 'failed' && !r.archived_at);
const stuck = (
  await client.query<{ reel_id: string; locked_at: Date }>(
    `select reel_id, locked_at from public.reel_processing_jobs
      where status = 'running' and locked_at < now() - make_interval(secs => $1)`,
    [config.REELS_JOB_TIMEOUT_SECONDS + 60]
  )
).rows;
const queued = (await client.query<{ n: number }>(`select count(*)::int as n from public.reel_processing_jobs where status = 'queued'`)).rows[0].n;
const tmpFiles = await readdir(reelDirs.tmp).catch(() => [] as string[]);

console.log(`Reels storage: ${reelsRoot}`);
console.log(`Reels in database: ${rows.length} (published ${rows.filter((r) => r.is_published).length}, failed ${failed.length})`);
console.log(`Jobs queued: ${queued}, stuck running: ${stuck.length}`);
console.log(`Temp files: ${tmpFiles.length}`);
for (const p of problems) console.log(`PROBLEM  ${p}`);
if (warnings.length) console.log(`WARN     ${warnings.length} missing file(s) belong to archived reels (not served)`);
for (const o of orphans) console.log(`ORPHAN   ${o} (file without a reel row; not deleted)`);
for (const f of failed) console.log(`FAILED   reel ${f.id} -> admin can POST /admin/reels/${f.id}/reprocess`);
for (const s of stuck) console.log(`STUCK    reel ${s.reel_id} since ${s.locked_at.toISOString()} (reclaimed automatically by the worker)`);

await client.end();
const bad = problems.length > 0 || stuck.length > 0;
console.log(bad ? 'RESULT: problems found' : 'RESULT: ok');
process.exit(bad ? 1 : 0);
