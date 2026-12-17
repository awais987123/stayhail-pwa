import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';

import { revokeAllSessions } from '../auth/service.js';
import { config } from '../config.js';
import { asAuthService, asUser, type Db } from '../db.js';
import { forbidden, notFound } from '../errors.js';
import { freeDiskBytes } from '../reels/media.js';
import { adminReel } from '../reels/present.js';
import { kickReelWorker } from '../reels/worker.js';

/**
 * Admin dashboard API. Two independent guards:
 *  1. every route first checks public.is_admin() for the caller (403 otherwise);
 *  2. queries still run as the caller under RLS, and the business functions
 *     (confirm_payment, decide_verification, ...) re-check is_admin() themselves.
 */

const uuid = z.uuid();
const REEL_PENDING = `r.archived_at is null and r.processing_status = 'ready' and r.moderation_status = 'pending_review'`;
const idParam = (req: FastifyRequest) => z.object({ id: uuid }).parse(req.params).id;

async function rows<T = Record<string, unknown>>(db: Db, sql: string, params: unknown[] = []) {
  return (await db.query(sql, params)).rows as T[];
}
async function count(db: Db, sql: string, params: unknown[] = []) {
  return (await rows<{ count: number }>(db, sql, params))[0].count;
}
async function call(db: Db, fn: string, args: unknown[]) {
  const placeholders = args.map((_, i) => `$${i + 1}`).join(', ');
  return (await rows<{ result: unknown }>(db, `select to_jsonb(public.${fn}(${placeholders})) as result`, args))[0]?.result ?? null;
}

async function isAdmin(db: Db) {
  return (await rows<{ is_admin: boolean }>(db, 'select public.is_admin() as is_admin'))[0].is_admin;
}

export async function adminRoutes(app: FastifyInstance) {
  /** Runs fn as the caller after confirming they are an active admin. */
  const admin = <T>(req: FastifyRequest, fn: (db: Db) => Promise<T>) =>
    asUser(req.identity, async (db) => {
      if (!(await isAdmin(db))) throw forbidden('Admin access required');
      return fn(db);
    });

  app.addHook('preHandler', async (req, reply) => {
    if (!req.routeOptions.url?.startsWith('/admin')) return;
    await app.requireAuth(req, reply);
    // Refuse non-admins before any input validation (consistent 403, nothing about the API's shape revealed).
    if (req.routeOptions.url !== '/admin/me' && !(await asUser(req.identity, isAdmin))) throw forbidden('Admin access required');
  });

  // Used by the admin app right after sign-in (non-admins get false, not 403).
  app.get('/admin/me', (req) => asUser(req.identity, async (db) => ({ is_admin: await isAdmin(db) })));

  app.get('/admin/overview', (req) =>
    admin(req, async (db) => ({
      activeRequests: await count(db, `select count(*) from public.traveller_requests where status in ('matching', 'offers_received')`),
      openOffers: await count(db, `select count(*) from public.offers where status in ('sent', 'countered_by_traveller', 'countered_by_host')`),
      confirmedBookings: await count(db, `select count(*) from public.bookings where status = 'confirmed'`),
      activeHosts: await count(db, `select count(*) from public.user_roles where role = 'host' and status = 'active'`),
      pendingVerification: await count(db, `select count(*) from public.verification_cases where status = 'pending'`),
      openSupportCases: await count(db, `select count(*) from public.support_cases where status in ('open', 'in_progress')`),
      // Additional read-only counts for the V3 admin overview (all computed from existing tables).
      ...(await rows(
        db,
        `with active as (
           select r.id, r.destination_city, r.created_at,
                  exists (select 1 from public.offers o where o.request_id = r.id) as has_offer
             from public.traveller_requests r where r.status in ('matching', 'offers_received'))
         select
           (select count(*) from active where not has_offer)::int as "activeRequestsWithoutOffers",
           (select count(*) from active where not has_offer and created_at < now() - interval '24 hours')::int as "requestsNoOffers24h",
           coalesce((select jsonb_agg(c) from (select destination_city as c from active where not has_offer and created_at < now() - interval '24 hours'
                      group by destination_city order by count(*) desc limit 2) x), '[]'::jsonb) as "requestsNoOffersCities",
           (select count(*) from public.offers where created_at >= date_trunc('day', now()))::int as "offersToday",
           (select count(distinct host_id) from public.offers where created_at >= date_trunc('day', now()))::int as "offersTodayHosts",
           (select count(*) from public.bookings where created_at >= now() - interval '7 days')::int as "bookingsThisWeek",
           (select count(*) from public.bookings where check_in = current_date and status in ('pending_payment', 'confirmed'))::int as "bookingsStartingToday",
           (select count(*) from public.bookings where status = 'pending_host_confirmation')::int as "bookingsAwaitingHost",
           (select count(*) from public.payments where status = 'reported')::int as "paymentsToConfirm",
           (select count(*) from public.profiles where created_at >= now() - interval '7 days')::int as "newUsersThisWeek",
           (select count(*) from public.user_roles where role = 'traveller' and created_at >= now() - interval '7 days')::int as "newTravellersThisWeek",
           (select count(*) from public.user_roles where role = 'host' and created_at >= now() - interval '7 days')::int as "newHostsThisWeek",
           (select min(created_at) from public.verification_cases where status = 'pending') as "oldestPendingVerificationAt",
           (select count(*) from public.property_reels r where ${REEL_PENDING})::int as "pendingReels",
           (select min(created_at) from public.property_reels r where ${REEL_PENDING}) as "oldestPendingReelAt",
           (select count(*) from public.support_cases where status = 'open' and assigned_admin_id is null)::int as "unassignedSupportCases"`
      ))[0],
    }))
  );

  app.get('/admin/users', (req) =>
    admin(req, (db) =>
      rows(
        db,
        `select p.*, coalesce((select jsonb_agg(to_jsonb(ur)) from public.user_roles ur where ur.user_id = p.id), '[]'::jsonb) as roles,
                (select hp.verification_status from public.host_profiles hp where hp.user_id = p.id) as host_verification_status,
                (select pr.title from public.properties pr where pr.host_id = p.id order by pr.created_at limit 1) as property_title,
                (select count(*) from public.properties pr where pr.host_id = p.id)::int as property_count,
                (select count(*) from public.traveller_requests r where r.traveller_id = p.id)::int as request_count,
                (select count(*) from public.bookings b where b.traveller_id = p.id)::int as booking_count,
                (select count(*) from public.bookings b where b.host_id = p.id)::int as host_booking_count
           from public.profiles p order by p.created_at desc limit 200`
      )
    )
  );

  app.post('/admin/users/:id/status', async (req, reply) => {
    const { status } = z.object({ status: z.enum(['active', 'suspended']) }).parse(req.body);
    const userId = idParam(req);
    await admin(req, (db) => db.query('select public.set_user_role_status($1, $2)', [userId, status]));
    // Suspension also ends every signed-in session (refresh tokens); writes are refused in requireAuth.
    if (status === 'suspended') await asAuthService((db) => revokeAllSessions(db, userId));
    return reply.status(204).send();
  });

  app.get('/admin/verification', (req) => {
    const { status } = z.object({ status: z.enum(['unverified', 'pending', 'verified', 'rejected']) }).parse(req.query);
    return admin(req, (db) =>
      rows(
        db,
        `select v.*, pr.name as user_name, pr.email as user_email, pr.created_at as user_joined_at,
                (select to_jsonb(x) from (select p.id, p.title, p.type, p.city, p.address, p.capacity, p.verification_status,
                        (select m.media_url from public.property_media m where m.property_id = p.id order by m.sort_order limit 1) as photo_path
                   from public.properties p where p.id = v.property_id) x) as property
           from public.verification_cases v left join public.profiles pr on pr.id = v.user_id
          where v.status = $1 order by v.created_at ${status === 'pending' ? 'asc' : 'desc'}`,
        [status]
      )
    );
  });

  app.post('/admin/verification/:id/decide', (req) => {
    const b = z.object({ approve: z.boolean(), reason: z.string().trim().max(1000).nullable() }).parse(req.body);
    return admin(req, (db) => call(db, 'decide_verification', [idParam(req), b.approve, b.reason]));
  });

  app.get('/admin/requests', (req) =>
    admin(req, (db) =>
      rows(
        db,
        `select r.*, coalesce((select jsonb_agg(to_jsonb(o) order by o.created_at) from public.offers o where o.request_id = r.id), '[]'::jsonb) as offers,
                (select pr.name from public.profiles pr where pr.id = r.traveller_id) as traveller_name
           from public.traveller_requests r order by r.created_at desc limit 200`
      )
    )
  );

  app.get('/admin/bookings', (req) =>
    admin(req, (db) =>
      rows(
        db,
        `select b.*,
                (select to_jsonb(p) from public.payments p where p.booking_id = b.id) as payment,
                (select to_jsonb(po) from public.payouts po where po.booking_id = b.id) as payout,
                p.title as property_title, p.city as property_city,
                (select pr.name from public.profiles pr where pr.id = b.host_id) as host_name,
                (select pr.name from public.profiles pr where pr.id = b.traveller_id) as traveller_name
           from public.bookings b join public.properties p on p.id = b.property_id order by b.created_at desc limit 200`
      )
    )
  );

  app.post('/admin/bookings/:id/confirm-payment', (req) => admin(req, (db) => call(db, 'confirm_payment', [idParam(req)])));

  app.post('/admin/bookings/:id/payout-paid', (req) => {
    const { reference } = z.object({ reference: z.string().trim().max(200) }).parse(req.body);
    return admin(req, (db) => call(db, 'mark_payout_paid', [idParam(req), reference]));
  });

  app.get('/admin/support', (req) => {
    const { status } = z.object({ status: z.enum(['all', 'open', 'in_progress', 'resolved', 'closed']).default('all') }).parse(req.query);
    // Names are added for the dashboard; contact details stay out of this list.
    const select = `select c.*, op.name as opened_by_name, ad.name as assigned_admin_name,
                           (select r.role from public.user_roles r where r.user_id = c.opened_by order by (r.role = 'host') desc limit 1) as opened_by_role
                      from public.support_cases c
                      left join public.profiles op on op.id = c.opened_by
                      left join public.profiles ad on ad.id = c.assigned_admin_id`;
    return admin(req, (db) =>
      status === 'all'
        ? rows(db, `${select} order by c.created_at desc`)
        : rows(db, `${select} where c.status = $1 order by c.created_at desc`, [status])
    );
  });

  app.patch('/admin/support/:id', async (req) => {
    const b = z
      .object({
        assign_to_me: z.boolean().optional(),
        status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(),
        resolution_notes: z.string().trim().max(5000).nullable().optional(),
      })
      .strict()
      .parse(req.body);
    return admin(req, async (db) => {
      const r = await rows(
        db,
        `update public.support_cases
            set assigned_admin_id = case when $2 then auth.uid() else assigned_admin_id end,
                status = coalesce($3::public.support_case_status, status),
                resolution_notes = case when $4 then $5 else resolution_notes end,
                updated_at = now()
          where id = $1 returning *`,
        [idParam(req), b.assign_to_me === true, b.status ?? null, 'resolution_notes' in b, b.resolution_notes ?? null]
      );
      if (!r[0]) throw notFound();
      return r[0];
    });
  });

  app.get('/admin/config', (req) => admin(req, (db) => rows(db, 'select * from public.platform_config order by key')));

  app.put('/admin/config/:key', (req) => {
    const { key } = z.object({ key: z.string().regex(/^[a-z_]{1,64}$/) }).parse(req.params);
    const { value } = z.object({ value: z.record(z.string(), z.unknown()) }).parse(req.body);
    return admin(req, (db) => call(db, 'update_platform_config', [key, JSON.stringify(value)]));
  });

  app.get('/admin/audit', (req) =>
    admin(req, (db) =>
      rows(db, 'select a.*, pr.name as actor_name from public.audit_logs a left join public.profiles pr on pr.id = a.actor_id order by a.created_at desc limit 300')
    )
  );

  app.get('/admin/analytics', (req) => {
    const { since } = z.object({ since: z.iso.datetime({ offset: true }) }).parse(req.query);
    return admin(req, async (db) => (await rows<{ m: unknown }>(db, 'select public.get_funnel_metrics($1) as m', [since]))[0].m);
  });

  // ------------------------------------------------------------------ reels
  // Moderation queue. Approve/reject/archive/reprocess go through SECURITY
  // DEFINER functions that re-check is_admin() and write audit_logs.
  const REEL_FILTERS: Record<string, string> = {
    pending_review: `r.archived_at is null and r.processing_status = 'ready' and r.moderation_status = 'pending_review'`,
    processing: `r.archived_at is null and r.processing_status in ('uploaded', 'queued', 'processing')`,
    failed: `r.archived_at is null and r.processing_status = 'failed'`,
    approved: `r.archived_at is null and r.moderation_status = 'approved'`,
    rejected: `r.archived_at is null and r.moderation_status = 'rejected'`,
    archived: `r.archived_at is not null`,
  };
  const REEL_SELECT = `
    select r.*, p.title as property_title, p.city as property_city, p.status as property_status,
           pr.name as host_name, pr.email as host_email
      from public.property_reels r
      join public.properties p on p.id = r.property_id
      left join public.profiles pr on pr.id = r.host_user_id`;

  app.get('/admin/reels', async (req) => {
    const q = z
      .object({
        status: z.enum(['pending_review', 'processing', 'failed', 'approved', 'rejected', 'archived']).default('pending_review'),
        limit: z.coerce.number().int().min(1).max(200).default(100),
      })
      .parse(req.query);
    const list = await admin(req, (db) =>
      rows(db, `${REEL_SELECT} where ${REEL_FILTERS[q.status]} order by r.created_at ${q.status === 'pending_review' ? 'asc' : 'desc'} limit $1`, [q.limit])
    );
    return Promise.all(list.map((r) => adminReel(r)));
  });

  app.get('/admin/reels/storage', (req) =>
    admin(req, async () => {
      const summary = await asAuthService(async (db) => (await db.query('select public.reel_storage_summary() as s')).rows[0].s);
      return {
        ...summary,
        total_bytes: Number(summary.original_bytes) + Number(summary.processed_bytes) + Number(summary.thumbnail_bytes),
        quota_bytes: Math.round(config.REELS_MAX_STORAGE_GB * 1024 ** 3),
        free_disk_bytes: await freeDiskBytes(),
        min_free_disk_bytes: config.REELS_MIN_FREE_DISK_MB * 1024 * 1024,
        limits: {
          max_file_size_mb: config.REELS_MAX_FILE_SIZE_MB,
          min_duration_seconds: config.REELS_MIN_DURATION_SECONDS,
          max_duration_seconds: config.REELS_MAX_DURATION_SECONDS,
          max_output: `${config.REELS_MAX_WIDTH}x${config.REELS_MAX_HEIGHT}`,
          max_video_bitrate_kbps: config.REELS_VIDEO_MAX_BITRATE_KBPS,
          processing_concurrency: config.REELS_MAX_PROCESSING_CONCURRENCY,
          uploads_per_hour_per_ip: config.REELS_UPLOADS_PER_HOUR,
        },
      };
    })
  );

  app.get('/admin/reels/:id', async (req) => {
    const r = await admin(req, async (db) => (await rows(db, `${REEL_SELECT} where r.id = $1`, [idParam(req)]))[0]);
    if (!r) throw notFound('reel_not_found');
    return adminReel(r, true);
  });

  const reelAction = (fn: (db: Db, id: string, body: unknown) => Promise<unknown>) => async (req: FastifyRequest) => {
    const id = idParam(req);
    const r = await admin(req, async (db) => {
      await fn(db, id, req.body);
      return (await rows(db, `${REEL_SELECT} where r.id = $1`, [id]))[0];
    });
    return adminReel(r);
  };

  app.post('/admin/reels/:id/approve', reelAction((db, id) => db.query('select public.moderate_reel($1, true, null)', [id])));
  app.post(
    '/admin/reels/:id/reject',
    reelAction((db, id, body) => {
      const { reason } = z.object({ reason: z.string().trim().min(3).max(1000) }).parse(body);
      return db.query('select public.moderate_reel($1, false, $2)', [id, reason]);
    })
  );
  app.post('/admin/reels/:id/archive', reelAction((db, id) => db.query('select public.archive_reel($1)', [id])));
  app.post(
    '/admin/reels/:id/reprocess',
    reelAction(async (db, id) => {
      await db.query('select public.reprocess_reel($1, $2, $3)', [id, config.REELS_WORKER_QUEUE, config.REELS_JOB_MAX_ATTEMPTS]);
      setImmediate(kickReelWorker);
    })
  );
}
