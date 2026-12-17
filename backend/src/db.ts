import pg from 'pg';

import { config } from './config.js';

// numeric -> JS number (prices/amounts are small decimals; matches what the
// apps previously got from PostgREST, which serialised numerics as numbers).
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
// int8 (count(*)) -> number
pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)));
// date -> 'YYYY-MM-DD' string, never a timezone-shifted Date
pg.types.setTypeParser(1082, (v) => v);

export const pool = new pg.Pool({
  connectionString: config.DATABASE_URL,
  max: config.DATABASE_POOL_MAX,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

pool.on('error', (err) => {
  console.error('Idle PostgreSQL client error', err);
});

export type Db = pg.PoolClient;

export type Identity = { userId: string; email: string | null };

/**
 * Runs `fn` in a transaction *as the caller*: the connection switches to the
 * `authenticated` role (or `anon` when identity is null) and auth.uid()
 * returns the caller's id, so every Row Level Security policy from the
 * original Supabase migrations applies to every query in `fn`.
 * The `stayhail_app` login itself has no rights on public tables, so a query
 * that somehow skipped this wrapper would fail closed.
 */
export async function asUser<T>(identity: Identity | null, fn: (db: Db) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    if (identity) {
      await client.query('set local role authenticated');
      await client.query(
        `select set_config('request.jwt.claim.sub', $1, true),
                set_config('request.jwt.claim.role', 'authenticated', true),
                set_config('request.jwt.claim.email', $2, true)`,
        [identity.userId, identity.email ?? '']
      );
    } else {
      await client.query('set local role anon');
      await client.query(`select set_config('request.jwt.claim.role', 'anon', true)`);
    }
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (err) {
    await client.query('rollback').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Runs `fn` in a transaction as the `stayhail_app` login itself. That role can
 * only touch the auth.* credential tables — used by the auth service, never
 * for application data.
 */
export async function asAuthService<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (err) {
    await client.query('rollback').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
