/**
 * End-to-end workflow + authorization tests against a real PostgreSQL
 * database (the one in .env). Runs the API in-process; emails are captured
 * from the console mail transport so the real code-based flows are exercised.
 * Every run uses fresh random accounts, so it is safe to re-run; it never
 * deletes data. Run:  npm test
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';

import pg from 'pg';

process.env.NODE_ENV = 'test';
process.env.DISABLE_RATE_LIMIT = 'true';
process.env.LOG_LEVEL = 'error';
process.env.MAIL_TRANSPORT = 'console';

const { buildServer } = await import('../src/server.js');
const { pool } = await import('../src/db.js');
type App = Awaited<ReturnType<typeof buildServer>>;

// ---------------------------------------------------------------- helpers
const mailbox: { to: string; text: string }[] = [];
const realLog = console.log;
console.log = (...args: unknown[]) => {
  const line = args.map(String).join(' ');
  const m = line.match(/\[mail:console\] to=(\S+)/);
  if (m) mailbox.push({ to: m[1], text: line });
  else realLog(...args);
};
function lastCode(email: string) {
  const mail = [...mailbox].reverse().find((m) => m.to === email);
  assert.ok(mail, `no email sent to ${email}`);
  return mail.text.match(/\b(\d{6})\b/)![1];
}

let app: App;
const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });

type Res = { status: number; body: any };
async function call(method: string, url: string, token?: string | null, body?: unknown): Promise<Res> {
  const res = await app.inject({
    method: method as any,
    url,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    payload: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let parsed: any = null;
  try {
    parsed = res.json();
  } catch {
    parsed = res.body;
  }
  return { status: res.statusCode, body: parsed };
}

async function upload(bucket: string, token: string, bytes: Buffer, filename: string): Promise<Res> {
  const boundary = '----stayhail' + randomUUID();
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: image/png\r\n\r\n`),
    bytes,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const res = await app.inject({
    method: 'POST',
    url: `/files/${bucket}`,
    headers: { authorization: `Bearer ${token}`, 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload,
  });
  return { status: res.statusCode, body: res.json() };
}

// 1x1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

const tag = randomUUID().slice(0, 8);
const emails = {
  traveller: `traveller-${tag}@test.stayhail.local`,
  host: `host-${tag}@test.stayhail.local`,
  stranger: `stranger-${tag}@test.stayhail.local`,
  admin: `admin-${tag}@test.stayhail.local`,
};
const PASSWORD = 'correct horse battery staple';
const CITY = `TestCity-${tag}`;

async function signUp(email: string) {
  const reg = await call('POST', '/auth/register', null, { email, password: PASSWORD });
  assert.equal(reg.status, 202);
  const v = await call('POST', '/auth/verify-email', null, { email, code: lastCode(email) });
  assert.equal(v.status, 200, JSON.stringify(v.body));
  return v.body.session as { access_token: string; refresh_token: string; user: { id: string } };
}

/** GET /v1/bookings/:id/contact for a token; returns the HTTP status. */
const contactStatus = async (token: string) => (await call('GET', `/v1/bookings/${s.bookingId}/contact`, token)).status;
const hasContactFields = (v: unknown) => /"(phone|email)"\s*:/.test(JSON.stringify(v));

// ------------------------------------------------------------------ state
const s: Record<string, any> = {};

before(async () => {
  app = await buildServer();
  await app.ready();
  await owner.connect();
});

after(async () => {
  await app.close();
  await pool.end();
  await owner.end();
  console.log = realLog;
});

// ------------------------------------------------------------------ tests
describe('authentication', () => {
  test('health check reaches the database', async () => {
    assert.equal((await call('GET', '/health')).status, 200);
  });

  test('registration requires email verification before login', async () => {
    const reg = await call('POST', '/auth/register', null, { email: emails.traveller, password: PASSWORD });
    assert.equal(reg.status, 202);
    const early = await call('POST', '/auth/login', null, { email: emails.traveller, password: PASSWORD });
    assert.equal(early.status, 403);
    assert.equal(early.body.error.code, 'email_not_verified');
    const wrong = await call('POST', '/auth/verify-email', null, { email: emails.traveller, code: '000000' === lastCode(emails.traveller) ? '111111' : '000000' });
    assert.equal(wrong.status, 400);
  });

  test('verified user can log in; passwords are stored as Argon2id', async () => {
    // the failed login above re-issued a code; it is throttled, so use the latest one sent
    const v = await call('POST', '/auth/verify-email', null, { email: emails.traveller, code: lastCode(emails.traveller) });
    assert.equal(v.status, 200, JSON.stringify(v.body));
    const login = await call('POST', '/auth/login', null, { email: emails.traveller, password: PASSWORD });
    assert.equal(login.status, 200);
    s.t = login.body.session;
    const { rows } = await owner.query('select password_hash from auth.users where email = $1', [emails.traveller]);
    assert.match(rows[0].password_hash, /^\$argon2id\$/);
    assert.ok(!JSON.stringify(login.body).includes('argon2'), 'hash must never be returned');
  });

  test('wrong password is rejected with a generic error', async () => {
    const r = await call('POST', '/auth/login', null, { email: emails.traveller, password: 'nope-nope-nope' });
    assert.equal(r.status, 400);
    assert.equal(r.body.error.code, 'invalid_credentials');
    const unknown = await call('POST', '/auth/login', null, { email: `nobody-${tag}@x.test`, password: 'whatever1' });
    assert.equal(unknown.body.error.code, 'invalid_credentials');
  });

  test('other accounts sign up; admin signs in with email OTP', async () => {
    s.h = await signUp(emails.host);
    s.u = await signUp(emails.stranger);
    assert.equal((await call('POST', '/auth/otp', null, { email: emails.admin })).status, 202);
    const v = await call('POST', '/auth/otp/verify', null, { email: emails.admin, code: lastCode(emails.admin) });
    assert.equal(v.status, 200);
    s.a = v.body.session;
  });

  test('protected routes reject missing, malformed and forged tokens', async () => {
    assert.equal((await call('GET', '/v1/requests')).status, 401);
    assert.equal((await call('GET', '/v1/requests', 'garbage')).status, 401);
    const [h, p] = s.t.access_token.split('.');
    const forged = `${h}.${p}.${Buffer.from('forged').toString('base64url')}`;
    assert.equal((await call('GET', '/v1/requests', forged)).status, 401);
    assert.equal((await call('GET', '/auth/user', s.t.access_token)).body.user.email, emails.traveller);
  });

  test('refresh tokens rotate and reuse revokes the session family', async () => {
    const r1 = await call('POST', '/auth/refresh', null, { refresh_token: s.t.refresh_token });
    assert.equal(r1.status, 200);
    assert.notEqual(r1.body.session.refresh_token, s.t.refresh_token);
    const reuse = await call('POST', '/auth/refresh', null, { refresh_token: s.t.refresh_token });
    assert.equal(reuse.status, 401);
    assert.equal(reuse.body.error.code, 'refresh_reused');
    const afterReuse = await call('POST', '/auth/refresh', null, { refresh_token: r1.body.session.refresh_token });
    assert.equal(afterReuse.status, 401, 'whole family must be revoked after reuse');
    s.t = (await call('POST', '/auth/login', null, { email: emails.traveller, password: PASSWORD })).body.session;
  });

  test('logout revokes the refresh token', async () => {
    const sess = (await call('POST', '/auth/login', null, { email: emails.stranger, password: PASSWORD })).body.session;
    assert.equal((await call('POST', '/auth/logout', null, { refresh_token: sess.refresh_token })).status, 204);
    assert.equal((await call('POST', '/auth/refresh', null, { refresh_token: sess.refresh_token })).status, 401);
  });

  test('forgot/reset password', async () => {
    assert.equal((await call('POST', '/auth/password/forgot', null, { email: emails.stranger })).status, 202);
    const code = lastCode(emails.stranger);
    const reset = await call('POST', '/auth/password/reset', null, { email: emails.stranger, code, password: 'a brand new password' });
    assert.equal(reset.status, 200);
    assert.equal((await call('POST', '/auth/login', null, { email: emails.stranger, password: PASSWORD })).status, 400);
    const login = await call('POST', '/auth/login', null, { email: emails.stranger, password: 'a brand new password' });
    assert.equal(login.status, 200);
    s.u = login.body.session;
    // a used code cannot be replayed
    assert.equal((await call('POST', '/auth/password/reset', null, { email: emails.stranger, code, password: 'another password 2' })).status, 400);
  });

  test('forgot-password for an unknown email does not reveal anything', async () => {
    const r = await call('POST', '/auth/password/forgot', null, { email: `ghost-${tag}@x.test` });
    assert.equal(r.status, 202);
  });
});

describe('roles and profile', () => {
  test('users self-assign traveller/host but never admin', async () => {
    for (const sess of [s.t, s.u]) assert.equal((await call('POST', '/me/roles', sess.access_token, { role: 'traveller' })).status, 204);
    assert.equal((await call('POST', '/me/roles', s.h.access_token, { role: 'host' })).status, 204);
    assert.equal((await call('POST', '/me/roles', s.t.access_token, { role: 'admin' })).status, 400);
    const roles = (await call('GET', '/me/roles', s.h.access_token)).body;
    assert.deepEqual(roles.map((r: any) => r.role), ['host']);
  });

  test('profile is created on sign-up and editable only by its owner', async () => {
    const p = await call('PATCH', '/me/profile', s.t.access_token, { name: 'Tess Traveller' });
    assert.equal(p.body.name, 'Tess Traveller');
    assert.equal((await call('GET', '/me/profile', s.t.access_token)).body.email, emails.traveller);
    assert.equal((await call('PATCH', '/me/profile', s.t.access_token, { id: s.u.user.id, name: 'x' })).status, 400);
  });

  test('admin role granted by operator (CLI equivalent)', async () => {
    await owner.query(`insert into public.user_roles (user_id, role, status) values ($1, 'admin', 'active')`, [s.a.user.id]);
    assert.equal((await call('GET', '/admin/me', s.a.access_token)).body.is_admin, true);
    assert.equal((await call('GET', '/admin/me', s.t.access_token)).body.is_admin, false);
  });
});

describe('host supply, storage and matching', () => {
  test('host onboarding and property creation', async () => {
    const hp = await call('PUT', '/v1/host/profile', s.h.access_token, { host_type: 'individual', business_name: 'Test Stays', operating_cities: [CITY] });
    assert.equal(hp.status, 200);
    const prop = await call('POST', '/v1/properties', s.h.access_token, {
      type: 'guest_house',
      title: 'Test Guest House',
      address: '1 Test Road',
      city: CITY,
      country_code: 'PK',
      capacity: 6,
      amenities: ['wifi', 'parking'],
    });
    assert.equal(prop.status, 201, JSON.stringify(prop.body));
    s.propertyId = prop.body.id;
    assert.deepEqual((await call('GET', `/v1/properties/${s.propertyId}/amenities`, s.h.access_token)).body.sort(), ['parking', 'wifi']);
  });

  test('uploads: type sniffing, public photos, private documents', async () => {
    const bad = await upload('property-media', s.h.access_token, Buffer.from('<script>alert(1)</script>'), 'evil.png');
    assert.equal(bad.status, 415);
    const photo = await upload('property-media', s.h.access_token, PNG, 'photo.png');
    assert.equal(photo.status, 201);
    assert.ok(photo.body.path.startsWith(`${s.h.user.id}/`), 'files are stored under the uploader id');
    s.photo = photo.body.path;
    const pub = await app.inject({ method: 'GET', url: `/files/property-media/${s.photo}` });
    assert.equal(pub.statusCode, 200);
    assert.equal(pub.headers['content-type'], 'image/png');
    assert.equal(pub.headers['x-content-type-options'], 'nosniff');

    assert.equal((await call('POST', `/v1/properties/${s.propertyId}/media`, s.h.access_token, { media_path: s.photo, sort_order: 0 })).status, 201);
    // stranger can't attach media to someone else's property
    const sPhoto = (await upload('property-media', s.u.access_token, PNG, 'x.png')).body.path;
    assert.notEqual((await call('POST', `/v1/properties/${s.propertyId}/media`, s.u.access_token, { media_path: sPhoto, sort_order: 1 })).status, 201);
    // and can't attach someone else's upload to their own record
    assert.equal((await call('POST', `/v1/properties/${s.propertyId}/media`, s.h.access_token, { media_path: sPhoto, sort_order: 1 })).status, 404);
    // stranger can't delete the host's photo
    assert.equal((await app.inject({ method: 'DELETE', url: `/files/property-media/${s.photo}`, headers: { authorization: `Bearer ${s.u.access_token}` } })).statusCode, 404);

    const doc = await upload('verification-docs', s.h.access_token, PNG, 'cnic.png');
    assert.equal(doc.status, 201);
    s.doc = doc.body.path;
    assert.equal((await app.inject({ method: 'GET', url: `/files/verification-docs/${s.doc}` })).statusCode, 404, 'no public route for private docs');
    assert.equal((await call('POST', '/files/sign', s.t.access_token, { bucket: 'verification-docs', path: s.doc })).status, 404);
    assert.equal((await call('POST', '/files/sign', s.h.access_token, { bucket: 'verification-docs', path: s.doc })).status, 200);
    assert.equal((await call('GET', '/files/signed?token=not-a-real-token-at-all')).status, 403);
    assert.equal((await call('GET', `/files/property-media/..%2F..%2Fetc/passwd`)).status, 404);
  });

  test('host submits verification for self and property', async () => {
    assert.equal((await call('POST', '/v1/verification-requests', s.h.access_token, { subject_type: 'host', property_id: null, document_type: 'cnic', document_path: s.doc })).status, 201);
    assert.equal(
      (await call('POST', '/v1/verification-requests', s.h.access_token, { subject_type: 'property', property_id: s.propertyId, document_type: 'ownership_proof', document_path: s.doc })).status,
      201
    );
    // stranger cannot request verification of the host's property
    const sDoc = (await upload('verification-docs', s.u.access_token, PNG, 'd.png')).body.path;
    assert.equal(
      (await call('POST', '/v1/verification-requests', s.u.access_token, { subject_type: 'property', property_id: s.propertyId, document_type: 'x', document_path: sDoc })).status,
      403
    );
  });

  test('traveller request is matched deterministically to the host', async () => {
    const checkIn = new Date(Date.now() + 10 * 86400e3).toISOString().slice(0, 10);
    const checkOut = new Date(Date.now() + 13 * 86400e3).toISOString().slice(0, 10);
    const r = await call('POST', '/v1/requests', s.t.access_token, {
      destination_city: CITY,
      destination_country_code: 'PK',
      neighbourhood: null,
      check_in: checkIn,
      check_out: checkOut,
      guests: 4,
      property_type: 'guest_house',
      amenities: ['wifi'],
      budget_amount: 8000,
      budget_currency: 'PKR',
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.traveller_id, s.t.user.id, 'owner comes from the token');
    s.requestId = r.body.id;
    assert.equal((await call('GET', `/v1/requests/${s.requestId}/matches/count`, s.t.access_token)).body.count, 1);
    const inbox = (await call('GET', '/v1/host/matches', s.h.access_token)).body;
    assert.ok(inbox.some((m: any) => m.request_id === s.requestId && m.request.destination_city === CITY));
    assert.equal((await call('GET', `/v1/requests/${s.requestId}`, s.h.access_token)).status, 200, 'matched host can read the request');
  });

  test('ownership: strangers cannot read or act on others’ records', async () => {
    assert.equal((await call('GET', `/v1/requests/${s.requestId}`, s.u.access_token)).status, 404);
    assert.equal((await call('GET', `/v1/properties/${s.propertyId}`, s.u.access_token)).status, 404);
    assert.equal((await call('GET', `/v1/requests/${s.requestId}/matches/count`, s.u.access_token)).body.count, 0);
    assert.equal((await call('POST', `/v1/requests/${s.requestId}/cancel`, s.u.access_token)).status, 409);
    assert.equal((await call('GET', '/v1/requests', s.u.access_token)).body.length, 0);
    assert.equal((await call('GET', '/v1/host/matches', s.u.access_token)).body.length, 0);
    assert.equal((await call('POST', `/v1/requests/${s.requestId}/messages`, s.u.access_token, { body: 'spam' })).status, 403);
  });
});

describe('offers, booking, payment, reviews', () => {
  test('offer and capped negotiation', async () => {
    const o = await call('POST', '/v1/offers', s.h.access_token, {
      request_id: s.requestId,
      property_id: s.propertyId,
      nightly_price: 7500,
      availability_confirmed: true,
      cancellation_policy: 'flexible',
      message: 'Welcome!',
    });
    assert.equal(o.status, 201, JSON.stringify(o.body));
    s.offerId = o.body.id;
    assert.equal(o.body.total_price, 7500 * 3 + Math.round(7500 * 3 * 0.05 * 100) / 100);
    assert.equal((await call('GET', `/v1/requests/${s.requestId}/offers`, s.t.access_token)).body.length, 1);
    assert.equal((await call('GET', `/v1/requests/${s.requestId}/offers/mine`, s.h.access_token)).body.id, s.offerId);
    // V3: host's own offers list, and no phone/email in offer, request or property reads
    const hostOffers = await call('GET', '/v1/host/offers', s.h.access_token);
    assert.equal(hostOffers.status, 200);
    assert.ok(hostOffers.body.some((x: any) => x.id === s.offerId && x.request.id === s.requestId));
    assert.equal((await call('GET', '/v1/host/offers', s.t.access_token)).body.length, 0);
    assert.ok(!hasContactFields((await call('GET', `/v1/requests/${s.requestId}/offers`, s.t.access_token)).body));
    assert.ok(!hasContactFields((await call('GET', `/v1/requests/${s.requestId}`, s.h.access_token)).body));
    assert.ok(!hasContactFields((await call('GET', '/v1/host/matches', s.h.access_token)).body));
    const card = await call('GET', `/v1/properties/${s.propertyId}/card`, s.t.access_token);
    assert.equal(card.status, 200, JSON.stringify(card.body));
    assert.equal(card.body.title, 'Test Guest House');
    assert.equal(card.body.address, undefined, 'the card never includes the address');
    assert.ok(!hasContactFields(card.body));
    assert.ok(card.body.photos.length >= 1);
    assert.equal((await call('GET', `/v1/properties/${s.propertyId}/card`, s.u.access_token)).status, 404, 'stranger cannot browse it');
    // a stranger can't submit an offer on a property they don't own
    assert.equal(
      (await call('POST', '/v1/offers', s.u.access_token, { request_id: s.requestId, property_id: s.propertyId, nightly_price: 1, availability_confirmed: true, cancellation_policy: 'x', message: null })).status,
      403
    );
    assert.equal((await call('POST', `/v1/offers/${s.offerId}/counter`, s.t.access_token, { nightly_price: 7000, message: 'Could you do 7000?' })).body.status, 'countered_by_traveller');
    assert.equal((await call('POST', `/v1/offers/${s.offerId}/counter`, s.u.access_token, { nightly_price: 1, message: null })).status, 403);
    assert.equal((await call('POST', `/v1/offers/${s.offerId}/counter`, s.h.access_token, { nightly_price: 7200, message: 'Meet at 7200' })).body.version, 3);
    assert.equal((await call('GET', `/v1/offers/${s.offerId}/versions`, s.t.access_token)).body.length, 3);
    assert.equal((await call('GET', `/v1/offers/${s.offerId}/versions`, s.u.access_token)).body.length, 0);
  });

  test('chat between traveller and offering host', async () => {
    assert.equal((await call('POST', `/v1/requests/${s.requestId}/messages`, s.t.access_token, { body: 'Is parking free?', offer_id: s.offerId })).status, 201);
    assert.equal((await call('POST', `/v1/requests/${s.requestId}/messages`, s.h.access_token, { body: 'Yes!' })).status, 201);
    assert.equal((await call('GET', `/v1/requests/${s.requestId}/messages`, s.h.access_token)).body.length, 2);
    assert.equal((await call('GET', `/v1/requests/${s.requestId}/messages`, s.u.access_token)).body.length, 0);
  });

  test('trust before transaction: unverified host cannot be booked', async () => {
    const r = await call('POST', `/v1/offers/${s.offerId}/accept`, s.t.access_token);
    assert.equal(r.status, 409);
    assert.equal(r.body.error.code, 'host_or_property_not_verified');
  });

  test('admin endpoints are closed to non-admins', async () => {
    for (const url of ['/admin/overview', '/admin/users', '/admin/requests', '/admin/bookings', '/admin/audit', '/admin/config', '/admin/support']) {
      assert.equal((await call('GET', url, s.t.access_token)).status, 403, url);
    }
    assert.equal((await call('GET', '/admin/overview')).status, 401);
    const cases = (await call('GET', '/admin/verification?status=pending', s.a.access_token)).body;
    const anyCase = cases.find((c: any) => c.user_id === s.h.user.id);
    assert.equal((await call('POST', `/admin/verification/${anyCase.id}/decide`, s.t.access_token, { approve: true, reason: null })).status, 403);
  });

  test('admin reviews documents and approves host + property', async () => {
    const cases = (await call('GET', '/admin/verification?status=pending', s.a.access_token)).body.filter(
      (c: any) => c.user_id === s.h.user.id || c.property_id === s.propertyId
    );
    assert.equal(cases.length, 2);
    const signed = await call('POST', '/files/sign', s.a.access_token, { bucket: 'verification-docs', path: s.doc });
    assert.equal(signed.status, 200);
    const url = new URL(signed.body.signedUrl);
    const file = await app.inject({ method: 'GET', url: url.pathname + url.search });
    assert.equal(file.statusCode, 200);
    for (const c of cases) assert.equal((await call('POST', `/admin/verification/${c.id}/decide`, s.a.access_token, { approve: true, reason: 'Docs OK' })).status, 200);
  });

  test('traveller accepts; host confirms; payment reported, confirmed and paid out', async () => {
    const accepted = await call('POST', `/v1/offers/${s.offerId}/accept`, s.t.access_token);
    assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
    s.bookingId = accepted.body.id;
    assert.equal(accepted.body.status, 'pending_host_confirmation');
    // Contact privacy: accepting an offer is NOT confirmation.
    assert.equal(await contactStatus(s.t.access_token), 403);
    assert.equal(await contactStatus(s.h.access_token), 403);
    assert.equal(await contactStatus(s.u.access_token), 404);
    assert.equal((await call('GET', `/v1/bookings/${s.bookingId}/contact`, s.t.access_token)).body.error.code, 'contact_locked');
    assert.equal((await call('GET', `/v1/bookings/${s.bookingId}/contact`)).status, 401);
    // The property detail route must not reveal the address to the traveller either (only the owner).
    const propForTraveller = await call('GET', `/v1/properties/${s.propertyId}`, s.t.access_token);
    assert.equal(propForTraveller.status, 200);
    assert.equal(propForTraveller.body.address, null, 'address stays hidden until the booking is confirmed');
    assert.equal((await call('GET', `/v1/properties/${s.propertyId}`, s.h.access_token)).body.address, '1 Test Road');
    assert.equal((await call('GET', `/v1/bookings/${s.bookingId}`, s.u.access_token)).status, 404);
    assert.equal((await call('POST', `/v1/bookings/${s.bookingId}/host-confirm`, s.t.access_token)).status, 403);
    assert.equal((await call('POST', `/v1/bookings/${s.bookingId}/host-confirm`, s.h.access_token)).body.status, 'pending_payment');
    assert.equal(await contactStatus(s.t.access_token), 403, 'pending_payment stays locked');
    assert.equal(await contactStatus(s.h.access_token), 403);
    assert.equal((await call('POST', `/v1/bookings/${s.bookingId}/report-payment`, s.h.access_token, { reference: 'x' })).status, 403);
    assert.equal((await call('POST', `/v1/bookings/${s.bookingId}/report-payment`, s.t.access_token, { reference: 'JAZZCASH-123' })).body.status, 'reported');
    assert.equal((await call('GET', `/v1/bookings/${s.bookingId}/payment`, s.h.access_token)).body.provider_reference, 'JAZZCASH-123');
    assert.equal((await call('POST', `/admin/bookings/${s.bookingId}/confirm-payment`, s.t.access_token)).status, 403);
    assert.equal((await call('POST', `/admin/bookings/${s.bookingId}/confirm-payment`, s.a.access_token)).body.status, 'confirmed');
    // Confirmed: each party sees only the other party's details.
    assert.equal((await call('PATCH', '/me/profile', s.h.access_token, { phone: '03001234567' })).status, 400, 'phone must be E.164');
    assert.equal((await call('PATCH', '/me/profile', s.h.access_token, { phone: '+923001234567' })).body.phone, '+923001234567');
    const forTraveller = await call('GET', `/v1/bookings/${s.bookingId}/contact`, s.t.access_token);
    assert.equal(forTraveller.status, 200, JSON.stringify(forTraveller.body));
    assert.equal(forTraveller.body.counterpart_role, 'host');
    assert.equal(forTraveller.body.email, emails.host);
    assert.equal(forTraveller.body.phone, '+923001234567');
    assert.equal(forTraveller.body.property_address, '1 Test Road');
    const forHost = await call('GET', `/v1/bookings/${s.bookingId}/contact`, s.h.access_token);
    assert.equal(forHost.status, 200);
    assert.equal(forHost.body.counterpart_role, 'traveller');
    assert.equal(forHost.body.email, emails.traveller);
    assert.equal(await contactStatus(s.u.access_token), 404, 'strangers never see contact details');
    assert.equal(await contactStatus(s.a.access_token), 404, 'admins use the admin console, not this endpoint');
    assert.equal((await call('POST', `/admin/bookings/${s.bookingId}/payout-paid`, s.a.access_token, { reference: 'BANK-9' })).body.status, 'paid');
    assert.equal((await call('GET', '/v1/host/payouts', s.h.access_token)).body[0].status, 'paid');
    assert.equal((await call('GET', '/v1/host/payouts', s.t.access_token)).body.length, 0);
    const adminBookings = (await call('GET', '/admin/bookings', s.a.access_token)).body;
    const ab = adminBookings.find((b: any) => b.id === s.bookingId);
    assert.equal(ab.payout.status, 'paid');
    // read-only names for the V3 admin console
    assert.ok(ab.property_title && 'host_name' in ab && 'traveller_name' in ab);
  });

  test('V3 admin console read-only fields', async () => {
    const o = (await call('GET', '/admin/overview', s.a.access_token)).body;
    for (const k of ['activeRequests', 'confirmedBookings', 'offersToday', 'offersTodayHosts', 'bookingsThisWeek', 'paymentsToConfirm', 'bookingsAwaitingHost',
      'newUsersThisWeek', 'pendingReels', 'unassignedSupportCases', 'requestsNoOffers24h']) {
      assert.equal(typeof o[k], 'number', k);
    }
    assert.ok(Array.isArray(o.requestsNoOffersCities));
    const users = (await call('GET', '/admin/users', s.a.access_token)).body;
    const host = users.find((u: any) => u.id === s.h.user.id);
    assert.equal(host.host_verification_status, 'verified');
    assert.equal(typeof host.host_booking_count, 'number');
    assert.ok(host.host_booking_count >= 1);
    const reqs = (await call('GET', '/admin/requests', s.a.access_token)).body;
    assert.ok(reqs.every((r: any) => 'traveller_name' in r));
    const verified = (await call('GET', '/admin/verification?status=verified', s.a.access_token)).body;
    assert.ok(verified.some((v: any) => v.property && !('phone' in v.property)));
    const support = (await call('GET', '/admin/support', s.a.access_token)).body;
    assert.ok(support.every((c: any) => 'opened_by_name' in c && !('opened_by_email' in c)));
    const audit = (await call('GET', '/admin/audit', s.a.access_token)).body;
    assert.ok(audit.length > 0 && 'actor_name' in audit[0]);
    for (const url of ['/admin/overview', '/admin/users', '/admin/verification?status=verified', '/admin/support', '/admin/audit']) {
      assert.equal((await call('GET', url, s.h.access_token)).status, 403, url);
    }
  });

  test('reviews after a completed stay', async () => {
    assert.equal((await call('POST', `/v1/bookings/${s.bookingId}/reviews`, s.t.access_token, { rating: 5, body: 'Great' })).status, 409);
    // simulate the stay being over (README step 9)
    await owner.query(`update public.bookings set check_in = current_date - 4, check_out = current_date - 1 where id = $1`, [s.bookingId]);
    const list = (await call('GET', '/v1/bookings?as=traveller', s.t.access_token)).body;
    assert.equal(list.find((b: any) => b.id === s.bookingId).status, 'completed');
    assert.equal(await contactStatus(s.t.access_token), 403, 'only confirmed bookings unlock contact details');
    assert.equal((await call('POST', `/v1/bookings/${s.bookingId}/reviews`, s.t.access_token, { rating: 5, body: 'Great stay' })).status, 201);
    assert.equal((await call('POST', `/v1/bookings/${s.bookingId}/reviews`, s.t.access_token, { rating: 1, body: 'dup' })).status, 409);
    assert.equal((await call('POST', `/v1/bookings/${s.bookingId}/reviews`, s.u.access_token, { rating: 1, body: 'x' })).status, 403);
    assert.equal((await call('GET', `/v1/bookings/${s.bookingId}/reviews/mine`, s.t.access_token)).body.rating, 5);
    // A cancelled booking never unlocks contact details (status set directly on this test booking).
    await owner.query(`update public.bookings set status = 'cancelled' where id = $1`, [s.bookingId]);
    assert.equal(await contactStatus(s.t.access_token), 403);
    assert.equal(await contactStatus(s.h.access_token), 403);
    await owner.query(`update public.bookings set status = 'completed' where id = $1`, [s.bookingId]);
  });
});

describe('V3 support endpoints', () => {
  test('public config lists cities and Reels limits, signed-in only', async () => {
    const c = await call('GET', '/v1/config/public', s.t.access_token);
    assert.equal(c.status, 200);
    assert.ok(Array.isArray(c.body.cities) && c.body.cities.length > 0);
    assert.ok(c.body.reels.max_duration_seconds > c.body.reels.min_duration_seconds);
    assert.equal((await call('GET', '/v1/config/public')).status, 401);
  });
});

describe('notifications, support, admin operations', () => {
  test('host notifications', async () => {
    const list = (await call('GET', '/v1/notifications', s.h.access_token)).body;
    const n = list.find((x: any) => x.data.request_id === s.requestId);
    assert.ok(n);
    assert.equal((await call('POST', `/v1/notifications/${n.id}/read`, s.u.access_token)).status, 404);
    assert.equal((await call('POST', `/v1/notifications/${n.id}/read`, s.h.access_token)).status, 204);
    assert.equal(typeof (await call('GET', '/v1/notifications/unread-count', s.h.access_token)).body.count, 'number');
  });

  test('support case flow', async () => {
    const c = await call('POST', '/v1/support-cases', s.t.access_token, { type: 'payment_issue', description: 'Test case', booking_id: s.bookingId });
    assert.equal(c.status, 201);
    const patched = await call('PATCH', `/admin/support/${c.body.id}`, s.a.access_token, { assign_to_me: true, status: 'in_progress' });
    assert.equal(patched.body.assigned_admin_id, s.a.user.id);
    assert.equal((await call('PATCH', `/admin/support/${c.body.id}`, s.a.access_token, { status: 'resolved', resolution_notes: 'Done' })).body.status, 'resolved');
  });

  test('admin lists users/requests (admin read policies, migration 0011)', async () => {
    const users = (await call('GET', '/admin/users', s.a.access_token)).body;
    assert.ok(users.some((u: any) => u.id === s.t.user.id && u.roles.some((r: any) => r.role === 'traveller')));
    const reqs = (await call('GET', '/admin/requests', s.a.access_token)).body;
    assert.equal(reqs.find((r: any) => r.id === s.requestId).offers.length, 1);
    const ov = (await call('GET', '/admin/overview', s.a.access_token)).body;
    assert.ok(ov.activeHosts >= 1);
  });

  test('suspension blocks publishing', async () => {
    assert.equal((await call('POST', `/admin/users/${s.u.user.id}/status`, s.a.access_token, { status: 'suspended' })).status, 204);
    const r = await call('POST', '/v1/requests', s.u.access_token, {
      destination_city: CITY, destination_country_code: 'PK', check_in: '2030-01-01', check_out: '2030-01-03', guests: 1, property_type: null, amenities: [], budget_amount: 1, budget_currency: 'PKR',
    });
    assert.equal(r.status, 403);
    assert.equal(r.body.error.code, 'account_suspended');
  });

  test('config, analytics and audit log', async () => {
    const cfg = await call('PUT', '/admin/config/platform_fee', s.a.access_token, { value: { percent: 10 } });
    assert.equal(cfg.status, 200);
    assert.equal((await call('PUT', '/admin/config/platform_fee', s.t.access_token, { value: { percent: 0 } })).status, 403);
    const m = await call('GET', `/admin/analytics?since=${encodeURIComponent(new Date(Date.now() - 86400e3).toISOString())}`, s.a.access_token);
    assert.equal(m.status, 200);
    assert.ok(m.body.published_requests >= 1);
    const audit = (await call('GET', '/admin/audit', s.a.access_token)).body;
    assert.ok(audit.some((l: any) => l.action === 'confirm_payment' && l.target_id === s.bookingId));
  });

  test('login lockout after repeated failures', async () => {
    for (let i = 0; i < 5; i++) await call('POST', '/auth/login', null, { email: emails.host, password: 'wrong password' });
    const r = await call('POST', '/auth/login', null, { email: emails.host, password: PASSWORD });
    assert.equal(r.status, 429);
    assert.equal(r.body.error.code, 'account_locked');
  });

  test('the API login cannot read application tables directly (RLS cannot be bypassed)', async () => {
    const c = await pool.connect();
    try {
      await assert.rejects(c.query('select * from public.bookings limit 1'), /permission denied/);
      await assert.rejects(c.query('set role stayhail_owner'), /permission denied/);
    } finally {
      c.release();
    }
  });
});
