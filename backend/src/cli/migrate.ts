/**
 * Applies backend/db/migrations/*.sql in filename order, each in its own
 * transaction, as the owner role (MIGRATION_DATABASE_URL). Applied files are
 * recorded with a checksum in _migrations.applied.
 */
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import pg from 'pg';

const url = process.env.MIGRATION_DATABASE_URL;
if (!url) throw new Error('MIGRATION_DATABASE_URL is required');
const dir = process.env.MIGRATIONS_DIR ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migrations');

const client = new pg.Client({ connectionString: url });
await client.connect();
await client.query(`create schema if not exists _migrations;
  revoke all on schema _migrations from public;
  create table if not exists _migrations.applied (
    filename text primary key, checksum text not null, applied_at timestamptz not null default now())`);

const applied = new Map(
  (await client.query<{ filename: string; checksum: string }>('select filename, checksum from _migrations.applied')).rows.map((r) => [r.filename, r.checksum])
);
const files = (await readdir(dir)).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();

let ran = 0;
for (const file of files) {
  const sql = await readFile(path.join(dir, file), 'utf8');
  const checksum = createHash('sha256').update(sql).digest('hex');
  if (applied.has(file)) {
    if (applied.get(file) !== checksum) console.warn(`WARNING: ${file} changed after it was applied — write a new migration instead`);
    continue;
  }
  process.stdout.write(`applying ${file} ... `);
  try {
    await client.query('begin');
    await client.query(sql);
    await client.query('insert into _migrations.applied (filename, checksum) values ($1, $2)', [file, checksum]);
    await client.query('commit');
    console.log('ok');
    ran++;
  } catch (err) {
    await client.query('rollback');
    console.log('FAILED');
    console.error(err);
    process.exit(1);
  }
}
console.log(ran ? `${ran} migration(s) applied` : 'database is up to date');
await client.end();
