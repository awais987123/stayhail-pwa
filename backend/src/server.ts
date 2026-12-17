import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';

import { verifyAccessToken } from './auth/crypto.js';
import { authRoutes } from './auth/routes.js';
import { config } from './config.js';
import { asUser, pool, type Identity } from './db.js';
import { errorHandler, HttpError, unauthorized } from './errors.js';
import { liveRoutes } from './live.js';
import { adminRoutes } from './routes/admin.js';
import { appRoutes } from './routes/app.js';
import { reelsRoutes } from './reels/routes.js';
import { storageRoutes } from './storage.js';

declare module 'fastify' {
  interface FastifyRequest {
    identity: Identity | null;
  }
  interface FastifyInstance {
    requireAuth: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

/** Writes a suspended account is still allowed to make. */
const SUSPENDED_MAY_WRITE = new Set(['POST /v1/support-cases', 'POST /v1/notifications/:id/read', 'POST /v1/notifications/read-all']);

export async function buildServer() {
  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      redact: ['req.headers.authorization', 'req.body.password', 'req.body.refresh_token', 'req.body.code'],
    },
    trustProxy: config.TRUST_PROXY,
    bodyLimit: 256 * 1024,
  });

  await app.register(helmet, {
    // JSON API + image responses; a CSP is only meaningful for the admin web app.
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // property photos are shown by the apps
  });

  await app.register(cors, {
    origin: (origin, cb) => {
      // Native mobile apps send no Origin header; browsers must be on the allowlist.
      if (!origin) return cb(null, true);
      if (config.corsOrigins.includes(origin)) return cb(null, true);
      if (!config.isProduction && config.corsOrigins.includes('*')) return cb(null, true);
      cb(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    maxAge: 600,
  });

  if (config.rateLimitEnabled) await app.register(rateLimit, { global: true, max: 300, timeWindow: '1 minute' });
  await app.register(multipart, { limits: { fileSize: config.MAX_UPLOAD_BYTES, files: 1, fields: 5 } });

  app.decorateRequest('identity', null);
  app.decorate('requireAuth', async (req: FastifyRequest) => {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw unauthorized();
    try {
      req.identity = await verifyAccessToken(header.slice(7));
    } catch {
      throw unauthorized('Session expired or invalid');
    }
    // A suspended account may still sign in, read its own data and contact support,
    // but every other write is refused here, in one place, for all routes.
    if (req.method !== 'GET' && req.method !== 'HEAD' && !SUSPENDED_MAY_WRITE.has(`${req.method} ${req.routeOptions.url}`)) {
      const suspended = await asUser(req.identity, async (db) =>
        (await db.query<{ s: boolean }>(`select exists (select 1 from public.user_roles where user_id = auth.uid() and status = 'suspended') as s`)).rows[0].s
      );
      if (suspended) throw new HttpError(403, 'account_suspended', 'This account is suspended. Please contact StayHail support.');
    }
  });

  // Bounded shutdown (deploys, restarts): idle keep-alive sockets close at once; requests still
  // running get SHUTDOWN_GRACE_SECONDS, then their connections are closed. Live notification
  // streams end themselves first (src/live.ts) and the apps reconnect.
  app.addHook('preClose', async () => {
    if (!app.server.listening) return;
    app.server.closeIdleConnections();
    setTimeout(() => app.server.closeAllConnections(), config.SHUTDOWN_GRACE_SECONDS * 1000).unref();
  });

  app.setErrorHandler(errorHandler);
  app.setNotFoundHandler((_req, reply) => reply.status(404).send({ error: { code: 'not_found', message: 'Not found' } }));

  app.get('/health', async () => {
    await pool.query('select 1');
    return { status: 'ok' };
  });

  await app.register(authRoutes);
  await app.register(storageRoutes);
  await app.register(appRoutes);
  await app.register(liveRoutes);
  await app.register(reelsRoutes);
  await app.register(adminRoutes);

  return app;
}
