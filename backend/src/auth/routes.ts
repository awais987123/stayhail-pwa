import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';

import { config } from '../config.js';
import { asAuthService } from '../db.js';
import { HttpError, unauthorized } from '../errors.js';
import { codeEmail, sendMail } from '../mail.js';
import { hashPassword, verifyDummyPassword, verifyPassword } from './crypto.js';
import {
  CODE_TTL_MINUTES,
  consumeCode,
  createSession,
  findUserByEmail,
  findUserById,
  issueCode,
  LOCKOUT_MINUTES,
  MAX_FAILED_LOGINS,
  normaliseEmail,
  publicUser,
  revokeAllSessions,
  revokeRefreshFamily,
  rotateRefreshToken,
} from './service.js';

const email = z.email().max(254).transform(normaliseEmail);
const password = z.string().min(config.PASSWORD_MIN_LENGTH).max(256);
const code = z.string().trim().regex(/^\d{6}$/, 'must be a 6-digit code');

const clientInfo = (req: FastifyRequest) => ({ userAgent: req.headers['user-agent'], ip: req.ip });

/** Strict per-IP limits on every credential endpoint (on top of the global limit). */
const strict = { rateLimit: { max: 10, timeWindow: '1 minute' } };
const veryStrict = { rateLimit: { max: 5, timeWindow: '1 minute' } };

const invalidCode = () => new HttpError(400, 'invalid_code', 'That code is invalid or has expired.');

export async function authRoutes(app: FastifyInstance) {
  // ---------------------------------------------------------------- register
  app.post('/auth/register', { config: veryStrict }, async (req, reply) => {
    const body = z.object({ email, password }).parse(req.body);
    const passwordHash = await hashPassword(body.password);

    const mail = await asAuthService(async (db) => {
      const existing = await findUserByEmail(db, body.email);
      if (existing?.email_confirmed_at) {
        // Don't reveal that the account exists; tell the real owner instead.
        const recentlyNotified = await issueCode(db, existing.id, 'password_reset');
        return recentlyNotified
          ? {
              to: body.email,
              subject: 'You already have a StayHail account',
              text: `Someone (hopefully you) tried to sign up with this email, but an account already exists.\n\nIf you forgot your password, use this code in the app to reset it:\n\n    ${recentlyNotified}\n\nIt expires in ${CODE_TTL_MINUTES} minutes. Otherwise you can ignore this email.\n\n— StayHail`,
            }
          : null;
      }
      let userId = existing?.id;
      if (existing) {
        await db.query('update auth.users set password_hash = $2, updated_at = now() where id = $1', [existing.id, passwordHash]);
      } else {
        const { rows } = await db.query<{ id: string }>(
          'insert into auth.users (email, password_hash) values ($1, $2) returning id',
          [body.email, passwordHash]
        );
        userId = rows[0].id;
      }
      const otp = await issueCode(db, userId!, 'email_verification');
      return otp ? codeEmail('email_verification', body.email, otp, CODE_TTL_MINUTES) : null;
    });

    if (mail) await sendMail(mail);
    return reply.status(202).send({ status: 'verification_required', email: body.email });
  });

  // ----------------------------------------------------- email verification
  app.post('/auth/verify-email', { config: strict }, async (req) => {
    const body = z.object({ email, code }).parse(req.body);
    const result = await asAuthService(async (db) => {
      const user = await findUserByEmail(db, body.email);
      if (!user || !(await consumeCode(db, user.id, 'email_verification', body.code))) return null;
      await db.query('update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = $1', [user.id]);
      return createSession(db, (await findUserById(db, user.id))!, clientInfo(req));
    });
    if (!result) throw invalidCode();
    return { session: result };
  });

  app.post('/auth/resend-verification', { config: veryStrict }, async (req, reply) => {
    const body = z.object({ email }).parse(req.body);
    const mail = await asAuthService(async (db) => {
      const user = await findUserByEmail(db, body.email);
      if (!user || user.email_confirmed_at) return null;
      const otp = await issueCode(db, user.id, 'email_verification');
      return otp ? codeEmail('email_verification', body.email, otp, CODE_TTL_MINUTES) : null;
    });
    if (mail) await sendMail(mail);
    return reply.status(202).send({ status: 'sent_if_applicable' });
  });

  // ------------------------------------------------------- password sign-in
  app.post('/auth/login', { config: strict }, async (req) => {
    const body = z.object({ email, password: z.string().min(1).max(256) }).parse(req.body);

    const outcome = await asAuthService(async (db) => {
      const user = await findUserByEmail(db, body.email);
      if (!user || !user.password_hash) {
        await verifyDummyPassword(body.password);
        return { kind: 'invalid' as const };
      }
      if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
        return { kind: 'locked' as const };
      }
      if (!(await verifyPassword(user.password_hash, body.password))) {
        await db.query(
          `update auth.users
              set failed_login_count = failed_login_count + 1,
                  locked_until = case when failed_login_count + 1 >= $2 then now() + make_interval(mins => $3) else locked_until end
            where id = $1`,
          [user.id, MAX_FAILED_LOGINS, LOCKOUT_MINUTES]
        );
        return { kind: 'invalid' as const };
      }
      if (!user.email_confirmed_at) {
        const otp = await issueCode(db, user.id, 'email_verification');
        return { kind: 'unverified' as const, mail: otp ? codeEmail('email_verification', user.email!, otp, CODE_TTL_MINUTES) : null };
      }
      return { kind: 'ok' as const, session: await createSession(db, user, clientInfo(req)) };
    });

    switch (outcome.kind) {
      case 'ok':
        return { session: outcome.session };
      case 'locked':
        throw new HttpError(429, 'account_locked', `Too many failed attempts. Try again in ${LOCKOUT_MINUTES} minutes or reset your password.`);
      case 'unverified':
        if (outcome.mail) await sendMail(outcome.mail);
        throw new HttpError(403, 'email_not_verified', 'Please verify your email. We sent you a 6-digit code.');
      default:
        throw new HttpError(400, 'invalid_credentials', 'Incorrect email or password.');
    }
  });

  // ------------------------------------------------- passwordless email OTP
  app.post('/auth/otp', { config: veryStrict }, async (req, reply) => {
    const body = z.object({ email }).parse(req.body);
    const mail = await asAuthService(async (db) => {
      let user = await findUserByEmail(db, body.email);
      if (!user) {
        // Same behaviour as Supabase's signInWithOtp: first sign-in creates the account.
        const { rows } = await db.query<{ id: string }>('insert into auth.users (email) values ($1) returning id', [body.email]);
        user = await findUserById(db, rows[0].id);
      }
      const otp = await issueCode(db, user!.id, 'login_otp');
      return otp ? codeEmail('login_otp', body.email, otp, CODE_TTL_MINUTES) : null;
    });
    if (mail) await sendMail(mail);
    return reply.status(202).send({ status: 'sent' });
  });

  app.post('/auth/otp/verify', { config: strict }, async (req) => {
    const body = z.object({ email, code }).parse(req.body);
    const result = await asAuthService(async (db) => {
      const user = await findUserByEmail(db, body.email);
      if (!user || !(await consumeCode(db, user.id, 'login_otp', body.code))) return null;
      // Receiving the code proves ownership of the inbox.
      await db.query('update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = $1', [user.id]);
      return createSession(db, (await findUserById(db, user.id))!, clientInfo(req));
    });
    if (!result) throw invalidCode();
    return { session: result };
  });

  // Phone OTP needs an SMS provider account (e.g. Twilio); none is configured.
  app.post('/auth/phone/otp', async () => {
    throw new HttpError(501, 'sms_not_configured', 'Phone sign-in is not available yet. Please use email.');
  });
  app.post('/auth/phone/otp/verify', async () => {
    throw new HttpError(501, 'sms_not_configured', 'Phone sign-in is not available yet. Please use email.');
  });

  // --------------------------------------------------------- password reset
  app.post('/auth/password/forgot', { config: veryStrict }, async (req, reply) => {
    const body = z.object({ email }).parse(req.body);
    const mail = await asAuthService(async (db) => {
      const user = await findUserByEmail(db, body.email);
      if (!user) return null;
      const otp = await issueCode(db, user.id, 'password_reset');
      return otp ? codeEmail('password_reset', body.email, otp, CODE_TTL_MINUTES) : null;
    });
    if (mail) await sendMail(mail);
    return reply.status(202).send({ status: 'sent_if_account_exists' });
  });

  app.post('/auth/password/reset', { config: strict }, async (req) => {
    const body = z.object({ email, code, password }).parse(req.body);
    const passwordHash = await hashPassword(body.password);
    const result = await asAuthService(async (db) => {
      const user = await findUserByEmail(db, body.email);
      if (!user || !(await consumeCode(db, user.id, 'password_reset', body.code))) return null;
      await db.query(
        `update auth.users
            set password_hash = $2, email_confirmed_at = coalesce(email_confirmed_at, now()),
                failed_login_count = 0, locked_until = null, updated_at = now()
          where id = $1`,
        [user.id, passwordHash]
      );
      await revokeAllSessions(db, user.id); // sign out every other device
      return createSession(db, (await findUserById(db, user.id))!, clientInfo(req));
    });
    if (!result) throw invalidCode();
    return { session: result };
  });

  // ------------------------------------------------------- session lifecycle
  app.post('/auth/refresh', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const body = z.object({ refresh_token: z.string().min(20).max(200) }).parse(req.body);
    const outcome = await asAuthService((db) => rotateRefreshToken(db, body.refresh_token, clientInfo(req)));
    if (!outcome.ok) throw new HttpError(401, `refresh_${outcome.reason}`, 'Session expired. Please sign in again.');
    return { session: outcome.session };
  });

  app.post('/auth/logout', async (req, reply) => {
    const body = z.object({ refresh_token: z.string().min(20).max(200) }).parse(req.body);
    await asAuthService((db) => revokeRefreshFamily(db, body.refresh_token));
    return reply.status(204).send();
  });

  app.get('/auth/user', { preHandler: app.requireAuth }, async (req) => {
    const user = await asAuthService((db) => findUserById(db, req.identity!.userId));
    if (!user) throw unauthorized();
    return { user: publicUser(user) };
  });
}
