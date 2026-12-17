import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';

import { signFileToken, verifyFileToken } from './auth/crypto.js';
import { config } from './config.js';
import { asUser } from './db.js';
import { badRequest, HttpError, notFound } from './errors.js';

/**
 * Self-hosted replacement for Supabase Storage.
 *  - bytes:    STORAGE_DIR/<bucket>/<owner_id>/<uuid>.<ext> on the VPS disk (a Docker volume)
 *  - metadata: storage.objects, guarded by the original RLS policies (migration 0009):
 *      property-media     public read, owner-only upload/delete into "<uid>/..."
 *      verification-docs  private: only the uploader and admins can read
 */
export const BUCKETS = ['property-media', 'verification-docs'] as const;
type Bucket = (typeof BUCKETS)[number];

const ALLOWED: Record<Bucket, Record<string, string>> = {
  'property-media': { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' },
  'verification-docs': { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' },
};

/** Object names are always server-generated: "<uuid>/<uuid>.<ext>". Anything else is rejected (no traversal). */
const NAME_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$/;

/** Detects the real file type from its first bytes; the client-declared type is ignored. */
function sniffMime(buf: Buffer): string | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.length >= 5 && buf.toString('ascii', 0, 5) === '%PDF-') return 'application/pdf';
  return null;
}

const root = path.resolve(config.STORAGE_DIR);
const filePath = (bucket: Bucket, name: string) => path.join(root, bucket, ...name.split('/'));

export const publicFileUrl = (name: string) => `${config.PUBLIC_API_URL}/files/property-media/${name}`;

const bucketParam = z.enum(BUCKETS);

async function sendFile(reply: FastifyReply, bucket: Bucket, name: string, mime: string, cache: string) {
  const p = filePath(bucket, name);
  const info = await stat(p).catch(() => null);
  if (!info) throw notFound();
  return reply
    .header('Content-Type', mime)
    .header('Content-Length', info.size)
    .header('Cache-Control', cache)
    .header('X-Content-Type-Options', 'nosniff')
    .header('Content-Disposition', 'inline')
    .send(createReadStream(p));
}

export async function storageRoutes(app: FastifyInstance) {
  await mkdir(root, { recursive: true });

  // Upload: multipart field "file". Returns the object path to store in the DB.
  app.post('/files/:bucket', { preHandler: app.requireAuth, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const bucket = bucketParam.parse((req.params as { bucket: string }).bucket);
    const part = await req.file();
    if (!part) throw badRequest('file_required', 'Send the file in a multipart field named "file".');
    const buf = await part.toBuffer().catch((err: { code?: string }) => {
      if (err.code === 'FST_REQ_FILE_TOO_LARGE') throw new HttpError(413, 'file_too_large', `Max ${Math.round(config.MAX_UPLOAD_BYTES / 1048576)} MB`);
      throw err;
    });
    const mime = sniffMime(buf);
    const ext = mime ? ALLOWED[bucket][mime] : undefined;
    if (!mime || !ext) throw new HttpError(415, 'unsupported_file_type', `Allowed: ${Object.values(ALLOWED[bucket]).join(', ')}`);

    const uid = req.identity!.userId;
    const name = `${uid}/${randomUUID()}.${ext}`;
    const dest = filePath(bucket, name);
    const tmp = `${dest}.${randomUUID()}.part`;
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(tmp, buf, { flag: 'wx' });
    try {
      // RLS ("owner can upload to their own folder") authorises the write.
      await asUser(req.identity, (db) =>
        db.query('insert into storage.objects (bucket_id, name, owner, mime_type, size_bytes) values ($1, $2, $3, $4, $5)', [
          bucket,
          name,
          uid,
          mime,
          buf.length,
        ])
      );
      await rename(tmp, dest);
    } catch (err) {
      await rm(tmp, { force: true });
      throw err;
    }
    return reply.status(201).send({ path: name, bucket, url: bucket === 'property-media' ? publicFileUrl(name) : null });
  });

  // Public bucket read (property photos). RLS still decides, evaluated as `anon`.
  app.get('/files/property-media/:owner/:file', async (req, reply) => {
    const { owner, file } = req.params as { owner: string; file: string };
    const name = `${owner}/${file}`;
    if (!NAME_RE.test(name)) throw notFound();
    const obj = await asUser(null, async (db) => {
      const { rows } = await db.query<{ mime_type: string }>('select mime_type from storage.objects where bucket_id = $1 and name = $2', [
        'property-media',
        name,
      ]);
      return rows[0];
    });
    if (!obj) throw notFound();
    return sendFile(reply, 'property-media', name, obj.mime_type, 'public, max-age=86400, immutable');
  });

  // Private files: exchange an authorised session for a 5-minute signed URL.
  app.post('/files/sign', { preHandler: app.requireAuth }, async (req) => {
    const body = z.object({ bucket: bucketParam, path: z.string().regex(NAME_RE) }).parse(req.body);
    const visible = await asUser(req.identity, async (db) => {
      const { rowCount } = await db.query('select 1 from storage.objects where bucket_id = $1 and name = $2', [body.bucket, body.path]);
      return rowCount === 1;
    });
    if (!visible) throw notFound(); // RLS hides files the caller may not read
    const token = await signFileToken(body.bucket, body.path);
    return { signedUrl: `${config.PUBLIC_API_URL}/files/signed?token=${encodeURIComponent(token)}`, expiresIn: 300 };
  });

  app.get('/files/signed', async (req, reply) => {
    const { token } = z.object({ token: z.string().min(10).max(2000) }).parse(req.query);
    let target: { bucket: string; name: string };
    try {
      target = await verifyFileToken(token);
    } catch {
      throw new HttpError(403, 'invalid_signature', 'Link expired or invalid');
    }
    const bucket = bucketParam.parse(target.bucket);
    if (!NAME_RE.test(target.name)) throw notFound();
    // Signature already proves an authorised user asked for it; read metadata directly.
    const ext = target.name.split('.').pop()!;
    const mime = Object.entries(ALLOWED[bucket]).find(([, e]) => e === ext)?.[0] ?? 'application/octet-stream';
    return sendFile(reply, bucket, target.name, mime, 'private, no-store');
  });

  // Delete own file (RLS: owner can delete their own files).
  app.delete('/files/:bucket/:owner/:file', { preHandler: app.requireAuth }, async (req, reply) => {
    const { owner, file } = req.params as { owner: string; file: string };
    const bucket = bucketParam.parse((req.params as { bucket: string }).bucket);
    const name = `${owner}/${file}`;
    if (!NAME_RE.test(name)) throw notFound();
    const deleted = await asUser(req.identity, async (db) => {
      const { rowCount } = await db.query('delete from storage.objects where bucket_id = $1 and name = $2', [bucket, name]);
      return rowCount === 1;
    });
    if (!deleted) throw notFound();
    await rm(filePath(bucket, name), { force: true });
    return reply.status(204).send();
  });
}
