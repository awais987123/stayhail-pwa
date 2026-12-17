import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';

import { asUser, type Db } from '../db.js';
import { config } from '../config.js';
import { HttpError, notFound } from '../errors.js';

/**
 * Traveller + host API used by the mobile app. Every handler runs inside
 * asUser(): queries execute as the `authenticated` role with auth.uid() set
 * to the caller, so the original RLS policies (backend/db/migrations) decide
 * which rows are visible/writable. "Owner" ids always come from the verified
 * token, never from the client. Business rules (negotiation caps, the
 * verification gate, payment workflow, ...) stay in the SQL functions.
 */

const uuid = z.uuid();
const idParam = (req: FastifyRequest) => z.object({ id: uuid }).parse(req.params).id;
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const propertyType = z.enum(['apartment', 'hotel', 'guest_house', 'villa', 'resort', 'holiday_home', 'hostel', 'other']);
const text = (max: number) => z.string().trim().max(max);

async function rows<T = Record<string, unknown>>(db: Db, sql: string, params: unknown[] = []) {
  return (await db.query(sql, params)).rows as T[];
}
async function one<T = Record<string, unknown>>(db: Db, sql: string, params: unknown[] = []) {
  const r = await rows<T>(db, sql, params);
  if (!r[0]) throw notFound();
  return r[0];
}
async function maybeOne<T = Record<string, unknown>>(db: Db, sql: string, params: unknown[] = []) {
  return (await rows<T>(db, sql, params))[0] ?? null;
}
/** Calls a security-definer business function and returns its composite result as JSON. */
async function call(db: Db, fn: string, args: unknown[]) {
  const placeholders = args.map((_, i) => `$${i + 1}`).join(', ');
  const r = await rows<{ result: unknown }>(db, `select to_jsonb(public.${fn}(${placeholders})) as result`, args);
  return r[0]?.result ?? null;
}

export async function appRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (req, reply) => {
    if (req.routeOptions.url?.startsWith('/me') || req.routeOptions.url?.startsWith('/v1')) await app.requireAuth(req, reply);
  });

  const run = <T>(req: FastifyRequest, fn: (db: Db) => Promise<T>) => asUser(req.identity, fn);

  // ------------------------------------------------------------------ me
  app.get('/me/profile', (req) => run(req, (db) => maybeOne(db, 'select * from public.profiles where id = auth.uid()')));

  app.patch('/me/profile', async (req) => {
    const body = z
      .object({
        name: text(120).nullable().optional(),
        preferred_language: z.enum(['en', 'ur', 'ur-roman']).optional(),
        // Contact number shared with the other party only once a booking is confirmed
        // (booking_contact(), migration 0014). E.164, e.g. +923001234567. Not SMS-verified.
        phone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/, 'phone must be in international format, e.g. +923001234567').nullable().optional(),
      })
      .strict()
      .parse(req.body);
    return run(req, (db) =>
      one(
        db,
        `update public.profiles
            set name = case when $1::boolean then $2 else name end,
                preferred_language = coalesce($3, preferred_language),
                phone = case when $4::boolean then $5 else phone end
          where id = auth.uid() returning *`,
        ['name' in body, body.name || null, body.preferred_language ?? null, 'phone' in body, body.phone || null]
      )
    );
  });

  app.get('/me/roles', (req) =>
    run(req, (db) => rows(db, `select role, status from public.user_roles where user_id = auth.uid() and status = 'active'`))
  );

  // Self-assign traveller/host (RLS forbids self-assigning admin). Idempotent.
  app.post('/me/roles', async (req, reply) => {
    const { role } = z.object({ role: z.enum(['traveller', 'host']) }).parse(req.body);
    await run(req, (db) =>
      db.query(`insert into public.user_roles (user_id, role, status) values (auth.uid(), $1, 'active') on conflict do nothing`, [role])
    );
    return reply.status(204).send();
  });

  // Non-secret settings the apps need (cities, currency, request expiry, Reels limits).
  app.get('/v1/config/public', (req) =>
    run(req, async (db) => {
      const cfg = Object.fromEntries(
        (await rows<{ key: string; value: any }>(
          db,
          `select key, value from public.platform_config
            where key in ('supported_cities', 'supported_currencies', 'request_expiry_hours', 'default_cancellation_policy')`
        )).map((r) => [r.key, r.value])
      );
      return {
        cities: (cfg.supported_cities?.cities ?? []) as string[],
        currencies: (cfg.supported_currencies?.currencies ?? []) as string[],
        request_expiry_hours: cfg.request_expiry_hours?.hours ?? null,
        default_cancellation_policy: cfg.default_cancellation_policy?.text ?? null,
        reels: {
          min_duration_seconds: config.REELS_MIN_DURATION_SECONDS,
          max_duration_seconds: config.REELS_MAX_DURATION_SECONDS,
        },
      };
    })
  );

  // ---------------------------------------------------- traveller requests
  app.post('/v1/requests', async (req, reply) => {
    const b = z
      .object({
        destination_city: text(100).min(1),
        destination_country_code: text(8).min(1),
        neighbourhood: text(200).nullable().optional(),
        check_in: date,
        check_out: date,
        guests: z.number().int().min(1).max(100),
        property_type: propertyType.nullable(),
        amenities: z.array(text(50)).max(30).default([]),
        budget_amount: z.number().positive().max(1e9),
        budget_currency: text(8).min(3),
      })
      .parse(req.body);
    const row = await run(req, (db) =>
      one(
        db,
        `insert into public.traveller_requests
           (traveller_id, destination_city, destination_country_code, neighbourhood, check_in, check_out, guests,
            property_type, preferences, budget_amount, budget_currency, expires_at)
         values (auth.uid(), $1, $2, $3, $4, $5, $6, $7, jsonb_build_object('amenities', $8::jsonb), $9, $10,
                 now() + interval '24 hours')
         returning *`,
        [
          b.destination_city,
          b.destination_country_code,
          b.neighbourhood ?? null,
          b.check_in,
          b.check_out,
          b.guests,
          b.property_type,
          JSON.stringify(b.amenities),
          b.budget_amount,
          b.budget_currency,
        ]
      )
    );
    return reply.status(201).send(row);
  });

  app.get('/v1/requests', (req) =>
    run(req, async (db) => {
      await db.query('select public.expire_overdue_requests()');
      return rows(db, 'select * from public.traveller_requests where traveller_id = auth.uid() order by created_at desc');
    })
  );

  app.get('/v1/requests/:id', (req) => run(req, (db) => one(db, 'select * from public.traveller_requests where id = $1', [idParam(req)])));

  app.get('/v1/requests/:id/matches', (req) => run(req, (db) => rows(db, 'select * from public.matches where request_id = $1', [idParam(req)])));

  app.get('/v1/requests/:id/matches/count', (req) =>
    run(req, async (db) => ({ count: (await one<{ count: number }>(db, 'select count(*) from public.matches where request_id = $1', [idParam(req)])).count }))
  );

  app.post('/v1/requests/:id/cancel', async (req, reply) => {
    await run(req, (db) => db.query('select public.cancel_traveller_request($1)', [idParam(req)]));
    return reply.status(204).send();
  });

  app.get('/v1/requests/:id/offers', (req) =>
    run(req, (db) => rows(db, 'select * from public.offers where request_id = $1 order by created_at asc', [idParam(req)]))
  );

  app.get('/v1/requests/:id/offers/mine', (req) =>
    run(req, (db) => maybeOne(db, 'select * from public.offers where request_id = $1 and host_id = auth.uid()', [idParam(req)]))
  );

  // ---------------------------------------------------------- messages
  app.get('/v1/requests/:id/messages', (req) =>
    run(req, (db) => rows(db, 'select * from public.messages where request_id = $1 order by created_at asc', [idParam(req)]))
  );

  app.post('/v1/requests/:id/messages', async (req, reply) => {
    const b = z.object({ body: text(4000).min(1), offer_id: uuid.nullable().optional() }).parse(req.body);
    const row = await run(req, (db) =>
      one(db, 'insert into public.messages (request_id, sender_id, body, offer_id) values ($1, auth.uid(), $2, $3) returning *', [
        idParam(req),
        b.body,
        b.offer_id ?? null,
      ])
    );
    return reply.status(201).send(row);
  });

  // ------------------------------------------------------------ offers
  app.get('/v1/offers/:id', (req) => run(req, (db) => one(db, 'select * from public.offers where id = $1', [idParam(req)])));

  app.get('/v1/offers/:id/versions', (req) =>
    run(req, (db) => rows(db, 'select * from public.offer_versions where offer_id = $1 order by version asc', [idParam(req)]))
  );

  app.post('/v1/offers', async (req, reply) => {
    const b = z
      .object({
        request_id: uuid,
        property_id: uuid,
        nightly_price: z.number().positive().max(1e9),
        availability_confirmed: z.boolean(),
        cancellation_policy: text(500).min(1),
        message: text(2000).nullable(),
      })
      .parse(req.body);
    const offer = await run(req, (db) =>
      call(db, 'host_submit_offer', [b.request_id, b.property_id, b.nightly_price, b.availability_confirmed, b.cancellation_policy, b.message])
    );
    return reply.status(201).send(offer);
  });

  app.post('/v1/offers/:id/counter', async (req) => {
    const b = z.object({ nightly_price: z.number().positive().max(1e9), message: text(2000).nullable() }).parse(req.body);
    return run(req, (db) => call(db, 'propose_offer_change', [idParam(req), b.nightly_price, b.message]));
  });

  app.post('/v1/offers/:id/status', async (req) => {
    const { status } = z.object({ status: z.enum(['declined', 'withdrawn']) }).parse(req.body);
    return run(req, (db) => call(db, 'set_offer_status', [idParam(req), status]));
  });

  // Accepting goes through accept_offer (verification gate + booking creation), never set_offer_status.
  // expected_total (optional): the total the traveller saw. If the host changed the price in the
  // meantime, nothing is accepted (the whole transaction rolls back) and the app shows the new price.
  app.post('/v1/offers/:id/accept', async (req) => {
    const body = z.object({ expected_total: z.number().positive().finite().optional() }).parse(req.body ?? {});
    return run(req, async (db) => {
      const booking = await call(db, 'accept_offer', [idParam(req)]);
      // accept_offer has locked the offer row, so this is the total that was actually accepted.
      const offer = await maybeOne<{ total_price: string }>(db, 'select total_price from public.offers where id = $1', [idParam(req)]);
      if (body.expected_total !== undefined && Math.abs(Number(offer?.total_price) - body.expected_total) > 0.005) {
        throw new HttpError(409, 'offer_changed', 'The host changed this offer. Please check the new price before accepting.');
      }
      return booking;
    });
  });

  // ------------------------------------------------------------- host side
  // All of this host's own offers (RLS: host can read own offers), newest first, with the request.
  app.get('/v1/host/offers', (req) =>
    run(req, (db) =>
      rows(
        db,
        `select o.*, to_jsonb(r) as request
           from public.offers o
           join public.traveller_requests r on r.id = o.request_id
          where o.host_id = auth.uid()
          order by o.created_at desc`
      )
    )
  );

  app.get('/v1/host/matches', (req) =>
    run(req, (db) =>
      rows(
        db,
        `select m.*, to_jsonb(r) as request
           from public.matches m
           join public.traveller_requests r on r.id = m.request_id
          where m.host_id = auth.uid()
          order by m.notified_at desc`
      )
    )
  );

  app.get('/v1/host/profile', (req) => run(req, (db) => maybeOne(db, 'select * from public.host_profiles where user_id = auth.uid()')));

  app.put('/v1/host/profile', async (req) => {
    const b = z
      .object({
        host_type: z.enum(['individual', 'property_manager', 'hotel_company']),
        business_name: text(200).nullable(),
        operating_cities: z.array(text(100)).max(50),
      })
      .parse(req.body);
    return run(req, (db) =>
      one(
        db,
        `insert into public.host_profiles (user_id, host_type, business_name, operating_cities)
         values (auth.uid(), $1, $2, $3)
         on conflict (user_id) do update
           set host_type = excluded.host_type, business_name = excluded.business_name, operating_cities = excluded.operating_cities
         returning *`,
        [b.host_type, b.business_name, b.operating_cities]
      )
    );
  });

  app.get('/v1/host/properties', (req) =>
    run(req, (db) => rows(db, 'select * from public.properties where host_id = auth.uid() order by created_at desc'))
  );

  app.get('/v1/host/payouts', (req) =>
    run(req, (db) => rows(db, 'select * from public.payouts where host_id = auth.uid() order by created_at desc'))
  );

  app.post('/v1/properties', async (req, reply) => {
    const b = z
      .object({
        type: propertyType,
        title: text(200).min(1),
        address: text(500).nullable(),
        city: text(100).min(1),
        country_code: text(8).min(1),
        capacity: z.number().int().min(1).max(1000),
        amenities: z.array(text(50)).max(50).default([]),
      })
      .parse(req.body);
    // Property + amenities in one transaction (previously two separate client calls).
    const row = await run(req, async (db) => {
      const property = await one<{ id: string }>(
        db,
        `insert into public.properties (host_id, type, title, address, city, country_code, capacity, status)
         values (auth.uid(), $1, $2, $3, $4, $5, $6, 'active') returning *`,
        [b.type, b.title, b.address, b.city, b.country_code, b.capacity]
      );
      if (b.amenities.length) {
        await db.query(
          'insert into public.property_amenities (property_id, amenity) select $1, unnest($2::text[]) on conflict do nothing',
          [property.id, b.amenities]
        );
      }
      return property;
    });
    return reply.status(201).send(row);
  });

  // RLS lets a traveller read a property that was offered to them, but the exact address is
  // contact information: it is only for the owner here, and for travellers via
  // /v1/bookings/:id/contact once the booking is confirmed.
  app.get('/v1/properties/:id', (req) =>
    run(req, async (db) => {
      const p = await one<Record<string, unknown>>(db, 'select * from public.properties where id = $1', [idParam(req)]);
      return p.host_id === req.identity?.userId ? p : { ...p, address: null };
    })
  );

  // Safe browsing summary (no address / phone / email); see public_property_card() in migration 0014.
  app.get('/v1/properties/:id/card', (req) =>
    run(req, async (db) => (await one<{ card: unknown }>(db, 'select public.public_property_card($1) as card', [idParam(req)])).card)
  );

  app.get('/v1/properties/:id/amenities', (req) =>
    run(req, async (db) => (await rows<{ amenity: string }>(db, 'select amenity from public.property_amenities where property_id = $1', [idParam(req)])).map((r) => r.amenity))
  );

  app.get('/v1/properties/:id/media', (req) =>
    run(req, (db) => rows(db, 'select * from public.property_media where property_id = $1 order by sort_order asc', [idParam(req)]))
  );

  app.post('/v1/properties/:id/media', async (req, reply) => {
    const b = z.object({ media_path: z.string().max(200), sort_order: z.number().int().min(0).max(1000) }).parse(req.body);
    const row = await run(req, async (db) => {
      // The photo must be a file this host uploaded to the public bucket.
      await one(db, `select 1 from storage.objects where bucket_id = 'property-media' and name = $1 and owner = auth.uid()`, [b.media_path]);
      return one(
        db,
        `insert into public.property_media (property_id, media_url, sort_order, moderation_status)
         values ($1, $2, $3, 'approved') returning *`,
        [idParam(req), b.media_path, b.sort_order]
      );
    });
    return reply.status(201).send(row);
  });

  app.post('/v1/verification-requests', async (req, reply) => {
    const b = z
      .object({
        subject_type: z.enum(['host', 'property']),
        property_id: uuid.nullable(),
        document_type: text(50).min(1),
        document_path: z.string().max(200),
      })
      .parse(req.body);
    const row = await run(req, async (db) => {
      await one(db, `select 1 from storage.objects where bucket_id = 'verification-docs' and name = $1 and owner = auth.uid()`, [b.document_path]);
      return call(db, 'submit_verification_request', [b.subject_type, b.property_id, b.document_type, b.document_path]);
    });
    return reply.status(201).send(row);
  });

  // ---------------------------------------------------------- bookings
  app.get('/v1/bookings', (req) => {
    const { as } = z.object({ as: z.enum(['traveller', 'host']) }).parse(req.query);
    return run(req, async (db) => {
      await db.query('select public.complete_past_bookings()');
      const col = as === 'host' ? 'host_id' : 'traveller_id';
      return rows(db, `select * from public.bookings where ${col} = auth.uid() order by created_at desc`);
    });
  });

  app.get('/v1/bookings/:id', (req) => run(req, (db) => one(db, 'select * from public.bookings where id = $1', [idParam(req)])));
  // Contact details of the other party. booking_contact() checks the caller's relationship
  // to the booking and that its current status is 'confirmed'; otherwise 409 contact_locked.
  app.get('/v1/bookings/:id/contact', (req) =>
    run(req, (db) => one(db, 'select * from public.booking_contact($1)', [idParam(req)]))
  );
  app.get('/v1/bookings/:id/payment', (req) => run(req, (db) => maybeOne(db, 'select * from public.payments where booking_id = $1', [idParam(req)])));
  app.get('/v1/bookings/:id/payout', (req) => run(req, (db) => maybeOne(db, 'select * from public.payouts where booking_id = $1', [idParam(req)])));

  app.post('/v1/bookings/:id/host-confirm', (req) => run(req, (db) => call(db, 'host_confirm_booking', [idParam(req)])));

  app.post('/v1/bookings/:id/report-payment', (req) => {
    const { reference } = z.object({ reference: text(200).min(1) }).parse(req.body);
    return run(req, (db) => call(db, 'report_payment', [idParam(req), reference]));
  });

  app.post('/v1/bookings/:id/cancel', (req) => {
    const { reason } = z.object({ reason: text(1000).nullable() }).parse(req.body);
    return run(req, (db) => call(db, 'cancel_booking', [idParam(req), reason]));
  });

  app.get('/v1/bookings/:id/reviews/mine', (req) =>
    run(req, (db) => maybeOne(db, 'select * from public.reviews where booking_id = $1 and reviewer_id = auth.uid()', [idParam(req)]))
  );

  app.post('/v1/bookings/:id/reviews', async (req, reply) => {
    const b = z.object({ rating: z.number().int().min(1).max(5), body: text(4000).nullable() }).parse(req.body);
    const row = await run(req, (db) => call(db, 'submit_review', [idParam(req), b.rating, b.body]));
    return reply.status(201).send(row);
  });

  // ----------------------------------------------------- notifications
  // Newest first. RLS limits rows to the caller's own; dedupe_key stays internal.
  app.get('/v1/notifications', (req) =>
    run(req, (db) =>
      rows(
        db,
        `select id, type, title, body, data, read_at, created_at from public.notifications
          where user_id = auth.uid() order by created_at desc limit 50`
      )
    )
  );

  app.get('/v1/notifications/unread-count', (req) =>
    run(req, async (db) => ({
      count: (await one<{ count: number }>(db, 'select count(*) from public.notifications where user_id = auth.uid() and read_at is null')).count,
    }))
  );

  app.post('/v1/notifications/:id/read', async (req, reply) => {
    await run(req, (db) =>
      one(db, 'update public.notifications set read_at = coalesce(read_at, now()) where id = $1 and user_id = auth.uid() returning id', [idParam(req)])
    );
    return reply.status(204).send();
  });

  app.post('/v1/notifications/read-all', async (req, reply) => {
    await run(req, (db) => db.query('update public.notifications set read_at = now() where user_id = auth.uid() and read_at is null'));
    return reply.status(204).send();
  });

  // ------------------------------------------------------------ support
  app.post('/v1/support-cases', async (req, reply) => {
    const b = z
      .object({
        type: z.enum(['dispute', 'safety_report', 'payment_issue', 'other']),
        description: text(5000).min(1),
        booking_id: uuid.nullable().optional(),
        subject_user_id: uuid.nullable().optional(),
      })
      .parse(req.body);
    const row = await run(req, (db) =>
      one(
        db,
        `insert into public.support_cases (opened_by, type, description, booking_id, subject_user_id)
         values (auth.uid(), $1, $2, $3, $4) returning *`,
        [b.type, b.description, b.booking_id ?? null, b.subject_user_id ?? null]
      )
    );
    return reply.status(201).send(row);
  });

}
