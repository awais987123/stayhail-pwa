/**
 * Live in-app notifications over Server-Sent Events. No external service:
 *
 *   business action (any route or SQL function)
 *     -> DB trigger inserts into public.notifications (the source of truth, migration 0015)
 *     -> trigger calls pg_notify('stayhail_live', …) — delivered only if the transaction commits (0018)
 *     -> LiveHub (one LISTEN connection per API process) routes it to that user's open streams
 *     -> GET /v1/notifications/stream sends it to each of the user's devices.
 *
 * A client that is offline, or whose stream drops, loses nothing: the rows are in PostgreSQL and
 * the client reloads them whenever a stream (re)connects (the `ready` event) or by polling.
 * This is in-app delivery only; it does not wake a closed app.
 */
import { PassThrough } from 'node:stream';

import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { decodeJwt } from 'jose';
import pg from 'pg';

import { config } from './config.js';
import { asUser } from './db.js';
import { HttpError } from './errors.js';

export type LiveEvent = { event: 'notification'; data: Record<string, unknown> } | { event: 'read' | 'resync'; data: Record<string, never> };
type Listener = (e: LiveEvent) => void;

const CHANNEL = 'stayhail_live';

export class LiveHub {
  private client: pg.Client | null = null;
  private starting: Promise<void> | null = null;
  private listeners = new Map<string, Set<Listener>>();
  private retryTimer: NodeJS.Timeout | null = null;
  private retryMs = 1000;
  private everConnected = false;
  private closed = false;

  constructor(private log: FastifyBaseLogger) {}

  subscribe(userId: string, fn: Listener): () => void {
    let set = this.listeners.get(userId);
    if (!set) this.listeners.set(userId, (set = new Set()));
    set.add(fn);
    return () => {
      set.delete(fn);
      if (!set.size) this.listeners.delete(userId);
    };
  }

  /** Starts listening (lazily, on the first stream). Rejects if PostgreSQL is unreachable. */
  ensure(): Promise<void> {
    if (this.client) return Promise.resolve();
    this.starting ??= this.connect().finally(() => (this.starting = null));
    return this.starting;
  }

  get connected() {
    return !!this.client;
  }

  private async connect() {
    // Named, so operators (and tests) can find this process's listener in pg_stat_activity.
    const c = new pg.Client({ connectionString: config.DATABASE_URL, keepAlive: true, application_name: `stayhail-live-${process.pid}` });
    c.on('notification', (msg) => this.dispatch(msg.payload));
    c.on('error', (err) => {
      this.log.warn({ err }, 'live: notification listener connection error');
      this.drop(c);
    });
    c.on('end', () => this.drop(c));
    try {
      await c.connect();
      await c.query(`listen ${CHANNEL}`);
    } catch (err) {
      c.removeAllListeners('end');
      await c.end().catch(() => undefined);
      throw err;
    }
    this.client = c;
    this.retryMs = 1000;
    if (this.everConnected) {
      // Events committed while the listener was down were not relayed: tell every open stream to reload.
      this.log.info('live: notification listener reconnected');
      for (const set of this.listeners.values()) for (const fn of set) fn({ event: 'resync', data: {} });
    }
    this.everConnected = true;
  }

  private drop(c: pg.Client) {
    if (this.client !== c) return;
    this.client = null;
    c.removeAllListeners('notification');
    void c.end().catch(() => undefined);
    this.scheduleReconnect();
  }

  private scheduleReconnect() {
    if (this.closed || this.retryTimer) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.closed || this.client) return;
      this.ensure().catch((err) => {
        this.log.warn({ err }, 'live: reconnecting the notification listener failed; retrying');
        this.retryMs = Math.min(this.retryMs * 2, 30_000);
        this.scheduleReconnect();
      });
    }, this.retryMs);
  }

  private dispatch(payload: string | undefined) {
    if (!payload) return;
    let msg: { k?: string; u?: string; n?: Record<string, unknown> };
    try {
      msg = JSON.parse(payload);
    } catch {
      return;
    }
    const set = msg.u ? this.listeners.get(msg.u) : undefined;
    if (!set) return; // nobody from this user is connected to this process
    const e: LiveEvent | null =
      msg.k === 'n' && msg.n ? { event: 'notification', data: msg.n } : msg.k === 'r' ? { event: 'read', data: {} } : null;
    if (e) for (const fn of set) fn(e);
  }

  async close() {
    this.closed = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    const c = this.client;
    this.client = null;
    if (c) {
      c.removeAllListeners('end');
      await c.end().catch(() => undefined);
    }
  }
}

type Stream = { userId: string; out: PassThrough; close: (reason?: string) => void };

export async function liveRoutes(app: FastifyInstance) {
  const hub = new LiveHub(app.log);
  const open = new Set<Stream>();

  // Open streams never finish on their own; end them so the server can shut down (deploys, restarts).
  app.addHook('preClose', async () => {
    for (const s of [...open]) s.close('shutdown');
  });
  app.addHook('onClose', async () => hub.close());

  app.get('/v1/notifications/stream', { preHandler: app.requireAuth }, async (req, reply) => {
    const identity = req.identity!;
    const exp = decodeJwt(req.headers.authorization!.slice(7)).exp;

    try {
      await hub.ensure();
    } catch {
      throw new HttpError(503, 'service_unavailable', 'Live updates are unavailable right now.');
    }

    const out = new PassThrough();
    const write = (chunk: string) => {
      if (!out.writableEnded) out.write(chunk);
    };
    const send = (event: string, data: unknown) => write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

    let heartbeat: NodeJS.Timeout | undefined;
    let expiry: NodeJS.Timeout | undefined;
    let unsubscribe = () => {};
    const stream: Stream = {
      userId: identity.userId,
      out,
      close(reason) {
        if (!open.delete(stream)) return;
        clearInterval(heartbeat);
        clearTimeout(expiry);
        unsubscribe();
        if (reason) send('bye', { reason });
        out.end();
      },
    };

    // Several devices (or tabs) per account are fine; past the cap the oldest stream is closed.
    const mine = [...open].filter((s) => s.userId === identity.userId);
    if (mine.length >= config.LIVE_MAX_STREAMS_PER_USER) mine[0].close('replaced');

    open.add(stream);
    unsubscribe = hub.subscribe(identity.userId, (e) => send(e.event, e.data));
    req.raw.on('close', () => stream.close());

    // Subscribed first, then counted: nothing committed after this point can be missed.
    let unread: number;
    try {
      unread = await asUser(identity, async (db) =>
        Number((await db.query<{ c: number }>('select count(*) as c from public.notifications where user_id = auth.uid() and read_at is null')).rows[0].c)
      );
    } catch (err) {
      stream.close();
      throw err;
    }

    reply
      .header('content-type', 'text/event-stream; charset=utf-8')
      .header('cache-control', 'no-cache, no-transform')
      .header('x-accel-buffering', 'no')
      // Never reuse this socket: when the stream ends (token expiry, shutdown) the connection closes
      // at once instead of idling for the keep-alive timeout, which would also hold up a restart.
      .header('connection', 'close');
    write('retry: 5000\n\n');
    send('ready', { unread });
    heartbeat = setInterval(() => write(': ping\n\n'), config.LIVE_HEARTBEAT_SECONDS * 1000);
    // The stream must not outlive the access token it was opened with; the client reconnects with a fresh one.
    if (exp) expiry = setTimeout(() => stream.close('token_expired'), Math.max(0, exp * 1000 - Date.now()));
    return reply.send(out);
  });
}
