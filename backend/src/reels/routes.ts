/**
 * StayHail Reels API (host upload/management, public feed, engagement, playback).
 * Registered as its own plugin so the public feed can be read anonymously
 * (appRoutes requires a session for every /v1 route).
 *
 * All data access follows the existing pattern: asUser() runs each query as
 * the caller under RLS, and state changes go through SECURITY DEFINER SQL
 * functions (migration 0013) that check role, ownership and status.
 */
import { createHmac, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';

import { verifyAccessToken, verifyFileToken } from '../auth/crypto.js';
import { config } from '../config.js';
import { asAuthService, asUser, type Db } from '../db.js';
import { badRequest, HttpError, notFound, unauthorized } from '../errors.js';
import {
  checkMp4Signature,
  ensureReelDirs,
  freeDiskBytes,
  InvalidVideoError,
  invalidVideo,
  keyToPath,
  probeVideo,
  readHead,
  reelDirs,
  reelKeys,
  sanitizeFilename,
  sendRangeFile,
  ToolMissingError,
  validateProbe,
} from './media.js';
import { hostReel, publicReel, REEL_TOKEN_BUCKET, type ReelVariant } from './present.js';
import { kickReelWorker } from './worker.js';

const uuid = z.uuid();
const idParam = (req: FastifyRequest) => z.object({ id: uuid }).parse(req.params).id;
const caption = z.string().trim().max(300);
const propertyType = z.enum(['apartment', 'hotel', 'guest_house', 'villa', 'resort', 'holiday_home', 'hostel', 'other']);

async function rows<T = Record<string, any>>(db: Db, sql: string, params: unknown[] = []) {
  return (await db.query(sql, params)).rows as T[];
}

// ------------------------------------------------------------ cursor helpers
const cursorSchema = z.object({ t: z.string().min(10).max(40).regex(/^[0-9 :.+\-T]+$/), id: uuid });
type Cursor = z.infer<typeof cursorSchema>;
const encodeCursor = (c: Cursor) => Buffer.from(JSON.stringify(c)).toString('base64url');
function decodeCursor(raw: string | undefined): Cursor | null {
  if (!raw) return null;
  try {
    return cursorSchema.parse(JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')));
  } catch {
    throw badRequest('invalid_cursor', 'The cursor is invalid or expired');
  }
}

const pageSize = z.coerce.number().int().min(1).max(20).default(10);

/** Anonymous viewer key: HMAC of the IP with a daily salt. The IP itself is never stored. */
function anonViewerKey(req: FastifyRequest) {
  const day = new Date().toISOString().slice(0, 10);
  return createHmac('sha256', config.JWT_SECRET).update(`reel-view:${day}:${req.ip}`).digest('hex').slice(0, 32);
}

export async function reelsRoutes(app: FastifyInstance) {
  await ensureReelDirs();

  /** Accepts an optional session: anonymous callers get identity null; a bad token is still a 401. */
  const optionalAuth = async (req: FastifyRequest) => {
    const header = req.headers.authorization;
    if (!header) return;
    if (!header.startsWith('Bearer ')) throw unauthorized();
    try {
      req.identity = await verifyAccessToken(header.slice(7));
    } catch {
      throw unauthorized('Session expired or invalid');
    }
  };
  const auth = { preHandler: app.requireAuth };
  const engagementLimit = { rateLimit: { max: 120, timeWindow: '1 minute' } };

  // ======================================================= host management

  /**
   * Hourly quota of accepted uploads for the calling host (migration 0016). The DB function takes a
   * per-host advisory lock that lasts until `db`'s transaction ends, so calling it in the transaction
   * that inserts the reel makes check-and-insert atomic across parallel uploads.
   */
  const enforceUploadQuota = async (db: Db, reply: FastifyReply) => {
    const q = (await db.query<{ used: number; quota: number; retry_after_seconds: number }>(
      'select * from public.reel_upload_quota($1)',
      [config.REELS_UPLOADS_PER_HOUR]
    )).rows[0];
    if (q.used >= q.quota) {
      reply.header('retry-after', String(q.retry_after_seconds));
      const minutes = Math.max(1, Math.ceil(q.retry_after_seconds / 60));
      throw new HttpError(
        429,
        'reel_upload_quota_reached',
        `You can upload ${q.quota} videos per hour. You can upload again in about ${minutes} minute${minutes === 1 ? '' : 's'}.`
      );
    }
  };

  // Attempts (accepted or not) are limited per verified account, not per IP: hosts on one network do
  // not share a budget, and changing IP does not reset it. Requests without a valid token are keyed
  // by IP and refused by requireAuth anyway.
  const uploadAttemptKey = async (req: FastifyRequest) => {
    const h = req.headers.authorization;
    if (h?.startsWith('Bearer ')) {
      try {
        return `reel-upload:user:${(await verifyAccessToken(h.slice(7))).userId}`;
      } catch {
        /* fall through */
      }
    }
    return `reel-upload:ip:${req.ip}`;
  };

  app.post(
    '/v1/host/reels',
    {
      preHandler: app.requireAuth,
      config: { rateLimit: { max: config.REELS_UPLOAD_ATTEMPTS_PER_HOUR, timeWindow: '1 hour', keyGenerator: uploadAttemptKey } },
    },
    async (req, reply) => {
      const part = await req.file({ limits: { fileSize: config.reelsMaxFileBytes, files: 1, fields: 5 } });
      if (!part) throw badRequest('file_required', 'Send the video in a multipart field named "file" (after the property_id and caption fields).');
      const discard = () => part.file.resume(); // drain an unread upload so the connection is released

      const fieldValue = (name: string) => {
        const f = part.fields[name] as { type?: string; value?: unknown } | undefined;
        return f && f.type === 'field' ? String(f.value ?? '') : undefined;
      };
      const parsed = z.object({ property_id: uuid, caption: caption.default('') }).safeParse({
        property_id: fieldValue('property_id'),
        caption: fieldValue('caption'),
      });
      if (!parsed.success) {
        discard();
        throw badRequest('invalid_input', 'property_id (a property you own) must be sent as a field before the file; caption max 300 characters');
      }
      const { property_id, caption: text } = parsed.data;

      // 1. Role, ownership, eligibility and per-host limits — before any bytes hit the disk.
      try {
        await asUser(req.identity, async (db) => {
          await db.query('select public.reel_upload_check($1)', [property_id]);
          await enforceUploadQuota(db, reply); // early answer, before the file is read
        });
        await assertStorageCapacity();
      } catch (err) {
        discard();
        throw err;
      }

      // 2. Stream to a private temp file (never buffered in memory).
      const reelId = randomUUID();
      const tmp = path.join(reelDirs.tmp, `${reelId}.upload.part`);
      const dest = keyToPath(reelKeys(reelId).original);
      let moved = false;
      try {
        try {
          await pipeline(part.file, createWriteStream(tmp, { flags: 'wx' }));
        } catch (err) {
          if ((err as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE') throw tooLarge();
          throw err;
        }
        if (part.file.truncated) throw tooLarge();
        const size = part.file.bytesRead;
        if (!size) throw badRequest('file_required', 'The uploaded file is empty');

        // 3. Content checks: signature, then ffprobe metadata (the client's MIME type and file name are ignored).
        const sigProblem = checkMp4Signature(await readHead(tmp));
        if (sigProblem) throw new HttpError(415, 'unsupported_file_type', `Only MP4 (H.264/AAC) videos are accepted: ${sigProblem}`);
        let probe;
        try {
          probe = await probeVideo(tmp);
          validateProbe(probe);
        } catch (err) {
          if (err instanceof InvalidVideoError) throw invalidVideo(err.message);
          if (err instanceof ToolMissingError) {
            req.log.error({ err }, 'reels: ffprobe unavailable');
            throw new HttpError(503, 'video_processing_unavailable', 'Video processing is temporarily unavailable. Please try again later.');
          }
          throw err;
        }

        // 4. Row + job (authoritative re-check inside the function), file moved into place in the same transaction.
        const row = await asUser(req.identity, async (db) => {
          await enforceUploadQuota(db, reply); // authoritative: holds the per-host lock until commit
          const r = (
            await rows(db, 'select * from public.create_property_reel($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)', [
              reelId,
              property_id,
              text,
              sanitizeFilename(part.filename),
              size,
              Math.round(probe.duration * 100) / 100,
              probe.width,
              probe.height,
              config.REELS_WORKER_QUEUE,
              config.REELS_JOB_MAX_ATTEMPTS,
            ])
          )[0];
          await rename(tmp, dest);
          moved = true;
          return r;
        });
        kickReelWorker();
        return reply.status(201).send(await hostReel(row));
      } catch (err) {
        if (moved) await rm(dest, { force: true }).catch(() => undefined);
        throw err;
      } finally {
        await rm(tmp, { force: true }).catch(() => undefined);
      }
    }
  );

  app.get('/v1/host/reels', auth, async (req) => {
    const q = z.object({ property_id: uuid.optional() }).parse(req.query);
    const list = await asUser(req.identity, (db) =>
      rows(
        db,
        `select * from public.property_reels
          where host_user_id = auth.uid() and ($1::uuid is null or property_id = $1)
          order by created_at desc limit 200`,
        [q.property_id ?? null]
      )
    );
    return Promise.all(list.map(hostReel));
  });

  const ownReel = (req: FastifyRequest) =>
    asUser(req.identity, async (db) => {
      const r = (await rows(db, 'select * from public.property_reels where id = $1 and host_user_id = auth.uid()', [idParam(req)]))[0];
      if (!r) throw notFound('reel_not_found');
      return r;
    });

  app.get('/v1/host/reels/:id', auth, async (req) => hostReel(await ownReel(req)));

  // Only the caption is editable; property, status and moderation fields are rejected by .strict().
  app.patch('/v1/host/reels/:id', auth, async (req) => {
    const b = z.object({ caption }).strict().parse(req.body);
    const row = await asUser(req.identity, async (db) => (await rows(db, 'select * from public.update_reel_caption($1, $2)', [idParam(req), b.caption]))[0]);
    return hostReel(row);
  });

  // "Delete" archives: unpublished at once; files and history kept (no data-retention policy permits hard deletes yet).
  app.delete('/v1/host/reels/:id', auth, async (req) => {
    const id = idParam(req);
    await ownReel(req);
    const row = await asUser(req.identity, async (db) => (await rows(db, 'select * from public.archive_reel($1)', [id]))[0]);
    return hostReel(row);
  });

  app.post('/v1/host/reels/:id/submit', auth, async (req) => {
    const row = await asUser(req.identity, async (db) => (await rows(db, 'select * from public.submit_reel_for_review($1)', [idParam(req)]))[0]);
    return hostReel(row);
  });

  // ============================================================ public feed

  app.get('/v1/reels', { preHandler: optionalAuth }, async (req) => {
    const q = z
      .object({
        cursor: z.string().max(200).optional(),
        limit: pageSize,
        city: z.string().trim().min(1).max(100).optional(),
        property_type: propertyType.optional(),
        guests: z.coerce.number().int().min(1).max(100).optional(),
      })
      .parse(req.query);
    const cursor = decodeCursor(q.cursor);
    const viewer = req.identity
      ? `, exists (select 1 from public.reel_likes l where l.reel_id = v.reel_id and l.user_id = auth.uid()) as liked,
           exists (select 1 from public.reel_saves s where s.reel_id = v.reel_id and s.user_id = auth.uid()) as saved`
      : '';
    const list = await asUser(req.identity, (db) =>
      rows(
        db,
        `select v.* ${viewer}
           from public.published_reels v
          where ($1::timestamptz is null or (v.published_at, v.reel_id) < ($1::timestamptz, $2::uuid))
            and ($3::text is null or lower(v.city) = lower($3))
            and ($4::public.property_type is null or v.property_type = $4)
            and ($5::int is null or v.capacity >= $5)
          order by v.published_at desc, v.reel_id desc
          limit $6`,
        [cursor?.t ?? null, cursor?.id ?? null, q.city ?? null, q.property_type ?? null, q.guests ?? null, q.limit + 1]
      )
    );
    return page(list, q.limit, (r) => ({ t: r.cursor_ts, id: r.reel_id }));
  });

  app.get('/v1/reels/:id', { preHandler: optionalAuth }, async (req) => {
    const id = idParam(req);
    const r = await asUser(req.identity, async (db) => (await rows(db, viewerSelect(req) + ' where v.reel_id = $1', [id]))[0]);
    if (!r) throw notFound('reel_not_found');
    return publicReel(r);
  });

  // ============================================================= engagement

  app.post('/v1/reels/:id/view', { preHandler: optionalAuth, config: engagementLimit }, async (req) => {
    const id = idParam(req);
    const { watched_ms } = z.object({ watched_ms: z.number().int().min(0).max(600_000).default(config.REELS_MIN_VIEW_MS) }).parse(req.body ?? {});
    if (watched_ms < config.REELS_MIN_VIEW_MS) {
      await requirePublic(req, id);
      return { counted: false, reason: 'below_watch_threshold', min_watch_ms: config.REELS_MIN_VIEW_MS };
    }
    const counted = await asUser(req.identity, async (db) =>
      (await rows<{ counted: boolean }>(db, 'select public.record_reel_view($1, $2, $3) as counted', [id, anonViewerKey(req), watched_ms]))[0].counted
    );
    return { counted, reason: counted ? null : 'already_counted_today' };
  });

  app.post('/v1/reels/:id/share', { preHandler: optionalAuth, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const id = idParam(req);
    const share_count = await asUser(req.identity, async (db) =>
      (await rows<{ c: number }>(db, 'select public.record_reel_share($1) as c', [id]))[0].c
    );
    return { shared: true, share_count, share_url: `${config.reelsPublicBaseUrl}/v1/reels/${id}` };
  });

  const toggle = (table: 'reel_likes' | 'reel_saves', on: boolean) => async (req: FastifyRequest) => {
    const id = idParam(req);
    return asUser(req.identity, async (db) => {
      if (on) {
        if (!(await isPublic(db, id))) throw notFound('reel_not_found');
        // Primary key (reel_id, user_id) makes duplicates impossible; repeating the call is a no-op.
        await db.query(`insert into public.${table} (reel_id, user_id) values ($1, auth.uid()) on conflict do nothing`, [id]);
      } else {
        await db.query(`delete from public.${table} where reel_id = $1 and user_id = auth.uid()`, [id]);
      }
      const counts = (await rows(db, 'select like_count, save_count from public.published_reels where reel_id = $1', [id]))[0];
      return table === 'reel_likes'
        ? { liked: on, like_count: counts?.like_count ?? null }
        : { saved: on, save_count: counts?.save_count ?? null };
    });
  };
  const authed = { preHandler: app.requireAuth, config: engagementLimit };
  app.post('/v1/reels/:id/like', authed, toggle('reel_likes', true));
  app.delete('/v1/reels/:id/like', authed, toggle('reel_likes', false));
  app.post('/v1/reels/:id/save', authed, toggle('reel_saves', true));
  app.delete('/v1/reels/:id/save', authed, toggle('reel_saves', false));

  const myList = (table: 'reel_saves' | 'reel_likes') => async (req: FastifyRequest) => {
    const q = z.object({ cursor: z.string().max(200).optional(), limit: pageSize }).parse(req.query);
    const cursor = decodeCursor(q.cursor);
    const list = await asUser(req.identity, (db) =>
      rows(
        db,
        `select v.*, e.created_at::text as engaged_ts,
                exists (select 1 from public.reel_likes l where l.reel_id = v.reel_id and l.user_id = auth.uid()) as liked,
                exists (select 1 from public.reel_saves s where s.reel_id = v.reel_id and s.user_id = auth.uid()) as saved
           from public.${table} e
           join public.published_reels v on v.reel_id = e.reel_id
          where e.user_id = auth.uid()
            and ($1::timestamptz is null or (e.created_at, e.reel_id) < ($1::timestamptz, $2::uuid))
          order by e.created_at desc, e.reel_id desc
          limit $3`,
        [cursor?.t ?? null, cursor?.id ?? null, q.limit + 1]
      )
    );
    return page(list, q.limit, (r) => ({ t: r.engaged_ts, id: r.reel_id }));
  };
  app.get('/v1/me/saved-reels', auth, myList('reel_saves'));
  app.get('/v1/me/liked-reels', auth, myList('reel_likes'));

  // ============================================================== playback

  const mediaLimit = { rateLimit: { max: 1200, timeWindow: '1 minute' } };
  const serve = (variant: ReelVariant) => async (req: FastifyRequest, reply: FastifyReply) => {
    const id = idParam(req);
    const { token } = z.object({ token: z.string().min(10).max(2000).optional() }).parse(req.query);
    const keys = reelKeys(id);
    const key = variant === 'thumbnail' ? keys.thumbnail : variant === 'original' ? keys.original : keys.video;
    const mime = variant === 'thumbnail' ? 'image/jpeg' : 'video/mp4';

    if (token) {
      // Signed preview for hosts/admins (issued only after an ownership/admin check).
      let target: { bucket: string; name: string };
      try {
        target = await verifyFileToken(token);
      } catch {
        throw new HttpError(403, 'invalid_signature', 'Link expired or invalid');
      }
      if (target.bucket !== REEL_TOKEN_BUCKET[variant] || target.name !== id) throw new HttpError(403, 'invalid_signature', 'Link expired or invalid');
      return sendRangeFile(req, reply, keyToPath(key), mime, 'private, no-store');
    }
    if (variant === 'original') throw notFound(); // originals are never public
    const media = await asUser(null, async (db) => (await rows(db, 'select * from public.reel_public_media($1)', [id]))[0]);
    const publicKey = media && (variant === 'thumbnail' ? media.thumbnail_storage_key : media.video_storage_key);
    if (!publicKey) throw notFound();
    // Short cache: archiving/rejecting a reel must take effect quickly.
    return sendRangeFile(req, reply, keyToPath(publicKey), mime, 'public, max-age=300');
  };
  app.get('/v1/reels/:id/video', { config: mediaLimit }, serve('video'));
  app.get('/v1/reels/:id/thumbnail', { config: mediaLimit }, serve('thumbnail'));
  app.get('/v1/reels/:id/original', { config: mediaLimit }, serve('original'));
}

// ------------------------------------------------------------------ helpers

function page(list: Record<string, any>[], limit: number, cursorOf: (r: Record<string, any>) => Cursor) {
  const more = list.length > limit;
  const items = more ? list.slice(0, limit) : list;
  return { items: items.map(publicReel), next_cursor: more ? encodeCursor(cursorOf(items[items.length - 1])) : null };
}

function viewerSelect(req: FastifyRequest) {
  return req.identity
    ? `select v.*, exists (select 1 from public.reel_likes l where l.reel_id = v.reel_id and l.user_id = auth.uid()) as liked,
              exists (select 1 from public.reel_saves s where s.reel_id = v.reel_id and s.user_id = auth.uid()) as saved
         from public.published_reels v`
    : 'select v.* from public.published_reels v';
}

async function isPublic(db: Db, id: string) {
  return (await rows<{ ok: boolean }>(db, 'select public.reel_is_public($1) as ok', [id]))[0].ok;
}

async function requirePublic(req: FastifyRequest, id: string) {
  if (!(await asUser(req.identity, (db) => isPublic(db, id)))) throw notFound('reel_not_found');
}

const tooLarge = () => new HttpError(413, 'file_too_large', `Max ${config.REELS_MAX_FILE_SIZE_MB} MB`);

/** Refuses uploads when the reels quota is used up or the disk is nearly full. */
async function assertStorageCapacity() {
  const used = await asAuthService(async (db) => {
    const s = (await db.query<{ s: Record<string, number> }>('select public.reel_storage_summary() as s')).rows[0].s;
    return Number(s.original_bytes) + Number(s.processed_bytes) + Number(s.thumbnail_bytes);
  });
  if (used + config.reelsMaxFileBytes * 2 > config.REELS_MAX_STORAGE_GB * 1024 ** 3) {
    throw new HttpError(507, 'storage_full', 'Video storage is full. Please contact support.');
  }
  const free = await freeDiskBytes();
  if (free !== null && free < config.REELS_MIN_FREE_DISK_MB * 1024 * 1024 + config.reelsMaxFileBytes * 3) {
    throw new HttpError(507, 'storage_full', 'Video storage is full. Please contact support.');
  }
}
