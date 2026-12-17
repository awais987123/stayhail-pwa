import { randomUUID } from 'node:crypto';

import { config } from '../config.js';
import type { Db } from '../db.js';
import { hashOneTimeCode, newOneTimeCode, newRefreshToken, safeEqualHex, sha256, signAccessToken } from './crypto.js';

export type AuthUser = {
  id: string;
  email: string | null;
  phone: string | null;
  password_hash: string | null;
  email_confirmed_at: string | null;
  failed_login_count: number;
  locked_until: string | null;
  created_at: string;
};

export type CodePurpose = 'email_verification' | 'login_otp' | 'password_reset';

export const CODE_TTL_MINUTES = 15;
const CODE_MAX_ATTEMPTS = 5;
const CODE_RESEND_SECONDS = 30;
const CODE_MAX_PER_HOUR = 10;
export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;

export const normaliseEmail = (email: string) => email.trim().toLowerCase();

export async function findUserByEmail(db: Db, email: string) {
  const { rows } = await db.query<AuthUser>('select * from auth.users where email = $1', [normaliseEmail(email)]);
  return rows[0] ?? null;
}

export async function findUserById(db: Db, id: string) {
  const { rows } = await db.query<AuthUser>('select * from auth.users where id = $1', [id]);
  return rows[0] ?? null;
}

/** Public view of a user — never includes the password hash or lockout state. */
export const publicUser = (u: AuthUser) => ({
  id: u.id,
  email: u.email,
  phone: u.phone,
  email_confirmed_at: u.email_confirmed_at,
  created_at: u.created_at,
});

/**
 * Creates a one-time code and returns it (for emailing), or null when one was
 * sent very recently / too many were sent this hour (silently throttled so the
 * response never reveals whether the account exists).
 */
export async function issueCode(db: Db, userId: string, purpose: CodePurpose): Promise<string | null> {
  const { rows } = await db.query<{ recent: number; last_hour: number }>(
    `select count(*) filter (where created_at > now() - make_interval(secs => $3)) as recent,
            count(*) filter (where created_at > now() - interval '1 hour') as last_hour
       from auth.one_time_codes where user_id = $1 and purpose = $2`,
    [userId, purpose, CODE_RESEND_SECONDS]
  );
  if (rows[0].recent > 0 || rows[0].last_hour >= CODE_MAX_PER_HOUR) return null;

  // Only the newest code of a purpose is ever valid.
  await db.query(
    `update auth.one_time_codes set consumed_at = now()
      where user_id = $1 and purpose = $2 and consumed_at is null`,
    [userId, purpose]
  );
  const code = newOneTimeCode();
  await db.query(
    `insert into auth.one_time_codes (user_id, purpose, code_hash, expires_at)
     values ($1, $2, $3, now() + make_interval(mins => $4))`,
    [userId, purpose, hashOneTimeCode(userId, purpose, code), CODE_TTL_MINUTES]
  );
  return code;
}

/** Checks a code. Wrong guesses are counted (5 max) — caller must commit even on failure. */
export async function consumeCode(db: Db, userId: string, purpose: CodePurpose, code: string) {
  const { rows } = await db.query<{ id: string; code_hash: string; attempts: number }>(
    `select id, code_hash, attempts from auth.one_time_codes
      where user_id = $1 and purpose = $2 and consumed_at is null and expires_at > now()
      order by created_at desc limit 1
      for update`,
    [userId, purpose]
  );
  const row = rows[0];
  if (!row || row.attempts >= CODE_MAX_ATTEMPTS) return false;
  if (!/^\d{6}$/.test(code) || !safeEqualHex(row.code_hash, hashOneTimeCode(userId, purpose, code))) {
    await db.query('update auth.one_time_codes set attempts = attempts + 1 where id = $1', [row.id]);
    return false;
  }
  await db.query('update auth.one_time_codes set consumed_at = now() where id = $1', [row.id]);
  return true;
}

type ClientInfo = { userAgent?: string; ip?: string };

async function buildSession(db: Db, user: AuthUser, familyId: string, client: ClientInfo) {
  const refreshToken = newRefreshToken();
  const { rows } = await db.query<{ id: string }>(
    `insert into auth.refresh_tokens (user_id, family_id, token_hash, expires_at, user_agent, ip)
     values ($1, $2, $3, now() + make_interval(days => $4), $5, $6) returning id`,
    [user.id, familyId, sha256(refreshToken), config.REFRESH_TOKEN_TTL_DAYS, client.userAgent?.slice(0, 300) ?? null, client.ip ?? null]
  );
  const accessToken = await signAccessToken(user);
  const expiresIn = config.ACCESS_TOKEN_TTL_SECONDS;
  return {
    refreshTokenId: rows[0].id,
    session: {
      access_token: accessToken,
      token_type: 'bearer',
      expires_in: expiresIn,
      expires_at: Math.floor(Date.now() / 1000) + expiresIn,
      refresh_token: refreshToken,
      user: publicUser(user),
    },
  };
}

export async function createSession(db: Db, user: AuthUser, client: ClientInfo) {
  await db.query('update auth.users set last_sign_in_at = now(), failed_login_count = 0, locked_until = null where id = $1', [user.id]);
  return (await buildSession(db, user, randomUUID(), client)).session;
}

export type RefreshOutcome =
  | { ok: true; session: Awaited<ReturnType<typeof buildSession>>['session'] }
  | { ok: false; reason: 'invalid' | 'reused' | 'expired' };

/** Rotates a refresh token. Re-presenting an already-rotated token revokes its whole family. */
export async function rotateRefreshToken(db: Db, presented: string, client: ClientInfo): Promise<RefreshOutcome> {
  const { rows } = await db.query<{
    id: string;
    user_id: string;
    family_id: string;
    expires_at: Date;
    revoked_at: Date | null;
  }>('select id, user_id, family_id, expires_at, revoked_at from auth.refresh_tokens where token_hash = $1 for update', [sha256(presented)]);
  const token = rows[0];
  if (!token) return { ok: false, reason: 'invalid' };

  if (token.revoked_at) {
    await db.query('update auth.refresh_tokens set revoked_at = coalesce(revoked_at, now()) where family_id = $1', [token.family_id]);
    return { ok: false, reason: 'reused' };
  }
  if (token.expires_at.getTime() < Date.now()) return { ok: false, reason: 'expired' };

  const user = await findUserById(db, token.user_id);
  if (!user) return { ok: false, reason: 'invalid' };

  const next = await buildSession(db, user, token.family_id, client);
  await db.query('update auth.refresh_tokens set revoked_at = now(), replaced_by = $2 where id = $1', [token.id, next.refreshTokenId]);
  return { ok: true, session: next.session };
}

export async function revokeRefreshFamily(db: Db, presented: string) {
  await db.query(
    `update auth.refresh_tokens set revoked_at = coalesce(revoked_at, now())
      where family_id = (select family_id from auth.refresh_tokens where token_hash = $1)`,
    [sha256(presented)]
  );
}

export async function revokeAllSessions(db: Db, userId: string) {
  await db.query('update auth.refresh_tokens set revoked_at = coalesce(revoked_at, now()) where user_id = $1', [userId]);
}
