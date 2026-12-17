import { API_URL, http, sessionStore, type Session } from './client';
import {
  ApiError,
  type AppNotification, type Booking, type BookingStatus, type City, type Contact, type HostOffer, type HostProfile, type HostRequest, type ID,
  type NewOffer, type NewProperty, type NewStayRequest, type Offer, type OfferStatus, type Page, type Payment, type PlaceKind,
  type Property, type PublicConfig, type Reel, type ReelStatus, type ReelUpload, type RequestStatus, type SavedStay,
  type StayRequest, type User, type VerificationStatus, type ViewedStay,
} from './types';

export * from './types';
export { API_MODE, API_URL, tokenStore } from './client';

/*
 * Adapters between the V3 screens (types.ts) and the existing StayHail API
 * (backend/src/routes/*.ts, backend/src/reels/routes.ts). Screens only ever see
 * the V3 shapes; every field-name difference is translated here. Money values
 * (fees, totals, commission) are always the backend's own numbers: nothing is
 * calculated here except pricePerNight × nights for display.
 */

type Row = Record<string, any>;
const num = (v: unknown) => (v == null ? 0 : Number(v));
const numOrNull = (v: unknown) => (v == null ? null : Number(v));
const COUNTRY = 'PK';

const propertyPhotoUrl = (path: string) => `${API_URL}/files/property-media/${path.split('/').map(encodeURIComponent).join('/')}`;

const verification = (v: string | null | undefined): VerificationStatus =>
  v === 'verified' ? 'verified' : v === 'pending' ? 'pending' : v === 'rejected' ? 'rejected' : 'not_submitted';

const nightsBetween = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86400000));

/* ------------------------------------------------------------------ cache */
// Short-lived per-property card cache so lists of offers/bookings don't refetch the same place.
const cardCache = new Map<string, { at: number; p: Promise<Property> }>();
function propertyCard(id: ID): Promise<Property> {
  const hit = cardCache.get(id);
  if (hit && Date.now() - hit.at < 60_000) return hit.p;
  const p = http<Row>('GET', `/v1/properties/${id}/card`).then(fromCard);
  p.catch(() => cardCache.delete(id));
  cardCache.set(id, { at: Date.now(), p });
  return p;
}

/* --------------------------------------------------------------- mappers */
function fromCard(c: Row): Property {
  return {
    id: c.id,
    name: c.title,
    area: '', // the backend has no public "area"; the exact address is only shared after confirmation
    city: c.city,
    kind: c.type as PlaceKind,
    bedrooms: null,
    sleeps: c.capacity ?? null,
    familiesOnly: false,
    amenities: c.amenities ?? [],
    houseRules: null,
    description: null,
    photos: (c.photos ?? []).map((ph: Row) => ({ id: ph.id, url: propertyPhotoUrl(ph.path) })),
    startingPricePerNight: null,
    listed: c.status === 'active',
    host: {
      id: c.host?.id ?? '',
      name: c.host?.first_name ?? 'Host',
      verificationStatus: verification(c.host?.verification_status),
      joinedAt: c.host?.joined_at ?? c.created_at,
    },
  };
}

async function fromOwnProperty(p: Row, hostName: string, hostVerification: VerificationStatus): Promise<Property> {
  const [media, amenities] = await Promise.all([
    http<Row[]>('GET', `/v1/properties/${p.id}/media`),
    http<string[]>('GET', `/v1/properties/${p.id}/amenities`),
  ]);
  return {
    id: p.id,
    name: p.title,
    area: p.address ?? '',
    city: p.city,
    kind: p.type,
    bedrooms: null,
    sleeps: p.capacity ?? null,
    familiesOnly: false,
    amenities,
    houseRules: null,
    description: null,
    photos: media.filter((m) => m.moderation_status !== 'rejected').map((m) => ({ id: m.id, url: propertyPhotoUrl(m.media_url) })),
    startingPricePerNight: null,
    listed: p.status === 'active',
    host: { id: p.host_id, name: hostName, verificationStatus: hostVerification, joinedAt: p.created_at },
  };
}

const requestStatus = (s: string): RequestStatus =>
  s === 'offer_selected' ? 'booked' : s === 'matching' || s === 'offers_received' ? 'open' : 'closed';

function fromRequest(r: Row, offerCount = 0): StayRequest {
  const prefs = r.preferences ?? {};
  return {
    id: r.id,
    city: r.destination_city,
    area: r.neighbourhood ?? null,
    checkIn: String(r.check_in).slice(0, 10),
    checkOut: String(r.check_out).slice(0, 10),
    nights: nightsBetween(String(r.check_in), String(r.check_out)),
    adults: r.guests,
    children: 0,
    infants: 0,
    family: false,
    kinds: r.property_type ? [r.property_type] : [],
    budgetPerNight: num(r.budget_amount),
    preferences: Array.isArray(prefs.amenities) ? prefs.amenities : [],
    note: null,
    status: requestStatus(r.status),
    offerCount,
    createdAt: r.created_at,
    closesAt: r.expires_at ?? null,
  };
}

const offerStatus = (s: string): OfferStatus =>
  s === 'accepted' ? 'accepted' : s === 'declined' ? 'declined' : s === 'withdrawn' ? 'withdrawn' : s === 'expired' ? 'closed' : 'pending';

/** API row (list or live stream) -> app shape. */
export const fromNotification = (n: Row): AppNotification => ({
  id: n.id,
  type: n.type,
  title: n.title,
  body: n.body,
  data: n.data ?? {},
  readAt: n.read_at ?? null,
  createdAt: n.created_at,
});

async function fromOffer(o: Row, property?: Property): Promise<Offer> {
  const price = num(o.nightly_price);
  return {
    id: o.id,
    requestId: o.request_id,
    property: property ?? (await propertyCard(o.property_id)),
    pricePerNight: price,
    nights: o.nights,
    subtotal: price * o.nights,
    fees: num(o.fees_amount),
    total: num(o.total_price),
    currency: o.currency ?? 'PKR',
    cancellationPolicy: o.cancellation_policy ?? null,
    message: o.message ?? null,
    status: offerStatus(o.status),
    lastPriceBy: o.status === 'countered_by_traveller' ? 'traveller' : 'host',
    version: o.version ?? 1,
    createdAt: o.created_at,
  };
}

const bookingStatus = (s: string): BookingStatus =>
  s === 'pending_host_confirmation' ? 'awaiting_host' : s === 'pending_payment' ? 'awaiting_payment' : s === 'confirmed' ? 'upcoming' : s === 'completed' ? 'completed' : 'cancelled';

async function fromBooking(b: Row, side: 'traveller' | 'host', withDetails = false): Promise<Booking> {
  const property = await propertyCard(b.property_id);
  let contact: Row | null = null;
  let payment: Payment | null = null;
  if (withDetails) {
    // The API itself refuses contact details unless the booking is confirmed; we only ask when it is.
    if (b.status === 'confirmed') contact = await http<Row>('GET', `/v1/bookings/${b.id}/contact`).catch(() => null);
    const pay = await http<Row | null>('GET', `/v1/bookings/${b.id}/payment`).catch(() => null);
    if (pay) payment = { status: pay.status, reference: pay.provider_reference ?? null, amount: num(pay.amount) };
  }
  const other: Contact | null = contact ? { name: contact.name ?? '', phone: contact.phone ?? null, email: contact.email ?? null } : null;
  const price = num(b.nightly_price);
  return {
    id: b.id,
    reference: b.confirmation_code ?? b.id.slice(0, 8).toUpperCase(),
    property,
    checkIn: String(b.check_in).slice(0, 10),
    checkOut: String(b.check_out).slice(0, 10),
    nights: b.nights,
    guests: b.guests,
    pricePerNight: price,
    subtotal: numOrNull(b.subtotal_amount) ?? price * b.nights,
    fees: num(b.fees_amount),
    total: num(b.total_price),
    platformFee: side === 'host' ? numOrNull(b.platform_fee_amount) : null,
    hostPayable: side === 'host' ? numOrNull(b.host_payable_amount) : null,
    currency: b.currency ?? 'PKR',
    cancellationPolicy: b.cancellation_policy ?? null,
    status: bookingStatus(b.status),
    // Anyone other than the two parties is StayHail (an admin cancellation).
    cancelledBy: b.cancelled_by ? (b.cancelled_by === b.host_id ? 'host' : b.cancelled_by === b.traveller_id ? 'guest' : 'stayhail') : null,
    address: contact?.property_address ?? null,
    host: side === 'traveller' ? other : null,
    traveller: side === 'host' ? other : null,
    payment,
    createdAt: b.created_at,
  };
}

const reelStatus = (s: string): ReelStatus =>
  s === 'approved' ? 'approved' : s === 'pending_review' ? 'pending' : s === 'processing' ? 'processing' : s === 'archived' ? 'hidden' : 'rejected';

function fromPublicReel(r: Row): Reel {
  return {
    id: r.id,
    videoUrl: r.playback_url,
    posterUrl: r.thumbnail_url ?? null,
    durationSeconds: num(r.duration_seconds),
    caption: r.caption ?? '',
    property: { id: r.property.id, name: r.property.title, area: '', city: r.property.city, startingPricePerNight: null },
    host: { id: '', name: r.property.verified ? 'Verified place' : 'StayHail host', verificationStatus: r.property.verified ? 'verified' : 'not_submitted' },
    likeCount: num(r.stats?.likes),
    liked: !!r.viewer?.liked,
    saved: !!r.viewer?.saved,
    status: 'approved',
    rejectionReason: null,
    createdAt: r.published_at,
  };
}

function fromHostReel(r: Row, places: Map<string, Property>): Reel {
  const p = places.get(r.property_id);
  return {
    id: r.id,
    videoUrl: r.preview?.video_url ?? '',
    posterUrl: r.preview?.thumbnail_url ?? null,
    durationSeconds: num(r.duration_seconds),
    caption: r.caption ?? '',
    property: { id: r.property_id, name: p?.name ?? 'Your place', area: p?.area ?? '', city: p?.city ?? '', startingPricePerNight: null },
    host: { id: '', name: '', verificationStatus: 'verified' },
    likeCount: num(r.stats?.likes),
    liked: false,
    saved: false,
    status: reelStatus(r.status),
    rejectionReason: r.rejection_reason ?? (r.status === 'failed' ? r.processing_message ?? 'We could not process this video.' : null),
    createdAt: r.created_at,
  };
}

/* ------------------------------------------------------------- uploads */
type FileRef = ReelUpload['file'];
function appendFile(form: FormData, field: string, file: FileRef) {
  // React Native's FormData accepts { uri, name, type }; on web we send a real Blob.
  form.append(field, { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
}
async function webBlobForm(form: FormData, field: string, file: FileRef) {
  if (typeof document !== 'undefined' && (file.uri.startsWith('blob:') || file.uri.startsWith('data:'))) {
    const blob = await (await fetch(file.uri)).blob();
    form.append(field, blob, file.name);
  } else appendFile(form, field, file);
}
async function uploadFile(bucket: 'property-media' | 'verification-docs', file: FileRef): Promise<string> {
  const form = new FormData();
  await webBlobForm(form, 'file', file);
  const res = await http<{ path: string }>('POST', `/files/${bucket}`, { form });
  return res.path;
}

/* ---------------------------------------------------------- config cache */
let configP: Promise<PublicConfig> | null = null;
function publicConfig(): Promise<PublicConfig> {
  configP ??= http<Row>('GET', '/v1/config/public')
    .then((c) => ({
      cities: (c.cities as string[]).map((name): City => ({ id: name, name, region: 'Pakistan' })),
      requestTimeLimitMinutes: c.request_expiry_hours ? Number(c.request_expiry_hours) * 60 : null,
      video: { minSeconds: num(c.reels?.min_duration_seconds), maxSeconds: num(c.reels?.max_duration_seconds) },
      currency: (c.currencies as string[])?.[0] ?? 'PKR',
      defaultCancellationPolicy: c.default_cancellation_policy ?? null,
    }))
    .catch((e) => { configP = null; throw e; });
  return configP;
}

/* ------------------------------------------------------------------ auth */
const LANG_TO_API = { en: 'en', ur: 'ur', roman_ur: 'ur-roman' } as const;
const LANG_FROM_API: Record<string, User['language']> = { en: 'en', ur: 'ur', 'ur-roman': 'roman_ur' };

async function me(): Promise<User> {
  const [{ user }, profile, roles] = await Promise.all([
    http<{ user: Row }>('GET', '/auth/user'),
    http<Row | null>('GET', '/me/profile'),
    http<Row[]>('GET', '/me/roles'),
  ]);
  return {
    id: user.id,
    email: user.email ?? null,
    phone: profile?.phone ?? null,
    name: profile?.name ?? null,
    roles: roles.map((r) => r.role).filter((r) => r === 'traveller' || r === 'host' || r === 'admin'),
    language: LANG_FROM_API[profile?.preferred_language ?? 'en'] ?? 'en',
    createdAt: user.created_at,
  };
}

/* -------------------------------------------------------------- host bits */
async function hostProfileRow() {
  const row = await http<Row | null>('GET', '/v1/host/profile');
  if (!row) throw new ApiError('Set up hosting first.', 404, 'host_profile_not_found');
  return row;
}
async function ownProperties(): Promise<Property[]> {
  const [list, profile, user] = await Promise.all([
    http<Row[]>('GET', '/v1/host/properties'),
    http<Row | null>('GET', '/v1/host/profile'),
    http<Row | null>('GET', '/me/profile'),
  ]);
  const name = user?.name ?? 'You';
  const ver = verification(profile?.verification_status);
  return Promise.all(list.map((p) => fromOwnProperty(p, name, ver)));
}

/* ================================================================= api */
export const liveApi = {
  // auth: email + 6-digit code (the backend's passwordless sign-in; phone OTP needs an SMS provider)
  requestCode: (email: string) => http<void>('POST', '/auth/otp', { body: { email }, auth: false }),
  verifyCode: async (email: string, code: string): Promise<{ token: string; user: User }> => {
    const { session } = await http<{ session: Session }>('POST', '/auth/otp/verify', { body: { email, code }, auth: false });
    await sessionStore.set(session);
    return { token: session.access_token, user: await me() };
  },
  me,
  updateMe: async (patch: Partial<Pick<User, 'name' | 'language' | 'phone'>>) => {
    const body: Row = {};
    if ('name' in patch) body.name = patch.name;
    if (patch.language) body.preferred_language = LANG_TO_API[patch.language];
    if ('phone' in patch) body.phone = patch.phone || null;
    await http('PATCH', '/me/profile', { body });
    return me();
  },
  logout: async () => {
    const s = await sessionStore.get();
    if (s) await http<void>('POST', '/auth/logout', { body: { refresh_token: s.refresh_token }, auth: false }).catch(() => {});
    await sessionStore.set(null);
  },

  // shared
  publicConfig,
  property: (id: ID) => propertyCard(id),
  /** No property-view tracking endpoint exists; Reels views are recorded via recordReelView. */
  recordView: async (_id: ID) => {},
  recordReelView: (id: ID) => http<void>('POST', `/v1/reels/${id}/view`).catch(() => {}),

  // traveller
  createRequest: async (r: NewStayRequest) => {
    const cfg = await publicConfig();
    const row = await http<Row>('POST', '/v1/requests', {
      body: {
        destination_city: r.city,
        destination_country_code: COUNTRY,
        neighbourhood: r.area || null,
        check_in: r.checkIn,
        check_out: r.checkOut,
        guests: r.adults + r.children + r.infants,
        // The backend matches on one property type (or any); several picks mean "any".
        property_type: r.kinds.length === 1 ? r.kinds[0] : null,
        amenities: r.preferences,
        budget_amount: r.budgetPerNight,
        budget_currency: cfg.currency,
      },
    });
    return fromRequest(row);
  },
  myRequests: async () => {
    const list = await http<Row[]>('GET', '/v1/requests');
    return Promise.all(
      list.map(async (r) => fromRequest(r, (await http<Row[]>('GET', `/v1/requests/${r.id}/offers`).catch(() => [])).length)),
    );
  },
  request: async (id: ID) => {
    const [r, offers] = await Promise.all([http<Row>('GET', `/v1/requests/${id}`), http<Row[]>('GET', `/v1/requests/${id}/offers`).catch(() => [])]);
    return fromRequest(r, offers.length);
  },
  closeRequest: async (id: ID) => {
    await http('POST', `/v1/requests/${id}/cancel`);
    return liveApi.request(id);
  },
  requestOffers: async (id: ID) => Promise.all((await http<Row[]>('GET', `/v1/requests/${id}/offers`)).map((o) => fromOffer(o))),
  offer: async (id: ID) => fromOffer(await http<Row>('GET', `/v1/offers/${id}`)),
  /** Negotiation: propose a different nightly price (backend caps the number of rounds). */
  counterOffer: async (id: ID, pricePerNight: number, message: string | null) =>
    fromOffer(await http<Row>('POST', `/v1/offers/${id}/counter`, { body: { nightly_price: pricePerNight, message } })),
  acceptOffer: async (id: ID, expectedTotal?: number) =>
    fromBooking(await http<Row>('POST', `/v1/offers/${id}/accept`, { body: expectedTotal ? { expected_total: expectedTotal } : {} }), 'traveller'),
  myBookings: async () => Promise.all((await http<Row[]>('GET', '/v1/bookings', { query: { as: 'traveller' } })).map((b) => fromBooking(b, 'traveller'))),
  booking: async (id: ID) => fromBooking(await http<Row>('GET', `/v1/bookings/${id}`), 'traveller', true),
  reportPayment: async (id: ID, reference: string) => {
    await http('POST', `/v1/bookings/${id}/report-payment`, { body: { reference } });
  },
  cancelBooking: async (id: ID, reason: string | null) => {
    await http('POST', `/v1/bookings/${id}/cancel`, { body: { reason } });
  },
  /** Not tracked by the backend: returns an empty list rather than invented data. */
  recentlyViewed: async (): Promise<ViewedStay[]> => [],
  saved: async (): Promise<SavedStay[]> => {
    // The API pages at most 20 items; read up to 3 pages (60 saved reels).
    const items: Row[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 3; i++) {
      const page: { items: Row[]; next_cursor: string | null } = await http('GET', '/v1/me/saved-reels', { query: { limit: 20, cursor } });
      items.push(...page.items);
      cursor = page.next_cursor;
      if (!cursor) break;
    }
    const seen = new Set<string>();
    const out: SavedStay[] = [];
    for (const r of items) {
      if (seen.has(r.property.id)) continue;
      seen.add(r.property.id);
      const property = await propertyCard(r.property.id).catch(() => null);
      if (property) out.push({ property, savedAt: r.published_at, fromReel: true });
    }
    return out;
  },

  // reels
  reels: async (q: { cursor?: string | null; city?: string | null }): Promise<Page<Reel>> => {
    const res = await http<{ items: Row[]; next_cursor: string | null }>('GET', '/v1/reels', { query: { cursor: q.cursor, city: q.city, limit: 10 } });
    return { items: res.items.map(fromPublicReel), nextCursor: res.next_cursor };
  },
  likeReel: (id: ID, on: boolean) => http<void>(on ? 'POST' : 'DELETE', `/v1/reels/${id}/like`),
  saveReel: (id: ID, on: boolean) => http<void>(on ? 'POST' : 'DELETE', `/v1/reels/${id}/save`),

  // host
  becomeHost: async (p: { name: string }): Promise<HostProfile> => {
    await http('PATCH', '/me/profile', { body: { name: p.name } });
    await http('POST', '/me/roles', { body: { role: 'host' } });
    const existing = await http<Row | null>('GET', '/v1/host/profile');
    if (!existing) await http('PUT', '/v1/host/profile', { body: { host_type: 'individual', business_name: null, operating_cities: [] } });
    return liveApi.hostProfile();
  },
  hostProfile: async (): Promise<HostProfile> => {
    const [row, profile] = await Promise.all([hostProfileRow(), http<Row | null>('GET', '/me/profile')]);
    return { name: profile?.name ?? '', verificationStatus: verification(row.verification_status), verificationNote: null };
  },
  updateHostProfile: async (_p: Partial<HostProfile>): Promise<HostProfile> => {
    throw new ApiError('These host settings are not available yet.', 501, 'not_supported');
  },
  submitVerification: async (front: FileRef, back: FileRef) => {
    for (const [file, documentType] of [[front, 'cnic_front'], [back, 'cnic_back']] as const) {
      const path = await uploadFile('verification-docs', file);
      await http('POST', '/v1/verification-requests', { body: { subject_type: 'host', property_id: null, document_type: documentType, document_path: path } });
    }
    return liveApi.hostProfile();
  },
  hostRequests: async (): Promise<HostRequest[]> => {
    const [matches, offers] = await Promise.all([http<Row[]>('GET', '/v1/host/matches'), http<Row[]>('GET', '/v1/host/offers')]);
    const mine = new Map(offers.map((o) => [o.request_id as string, o.id as string]));
    const seen = new Set<string>();
    return matches
      .filter((m) => !seen.has(m.request_id) && seen.add(m.request_id))
      .map((m) => ({ ...fromRequest(m.request), travellerFirstName: null, myOfferId: mine.get(m.request_id) ?? null }));
  },
  hostRequest: async (id: ID): Promise<HostRequest> => {
    const [r, mine] = await Promise.all([http<Row>('GET', `/v1/requests/${id}`), http<Row | null>('GET', `/v1/requests/${id}/offers/mine`)]);
    return { ...fromRequest(r), travellerFirstName: null, myOfferId: mine?.id ?? null };
  },
  sendOffer: async (requestId: ID, o: NewOffer): Promise<HostOffer> => {
    const cfg = await publicConfig();
    const policy = o.cancellationPolicy ?? cfg.defaultCancellationPolicy;
    if (!policy) throw new ApiError('Choose a cancellation policy.', 400, 'invalid_input');
    const row = await http<Row>('POST', '/v1/offers', {
      body: {
        request_id: requestId,
        property_id: o.propertyId,
        nightly_price: o.pricePerNight,
        availability_confirmed: true,
        cancellation_policy: policy,
        message: o.message,
      },
    });
    const req = await http<Row>('GET', `/v1/requests/${requestId}`);
    return { ...(await fromOffer(row)), request: fromRequest(req) };
  },
  /** The backend has no "decline a request" action; hosts simply don't send an offer. */
  declineRequest: async (_requestId: ID) => {
    throw new ApiError('Declining is not available. Requests you do not answer close on their own.', 501, 'not_supported');
  },
  hostOffers: async (): Promise<HostOffer[]> => {
    const rows = await http<Row[]>('GET', '/v1/host/offers');
    return Promise.all(rows.map(async (o) => ({ ...(await fromOffer(o)), request: fromRequest(o.request) })));
  },
  /** Changing the price is a counter-offer (capped negotiation in the backend). */
  updateOffer: async (id: ID, patch: Partial<NewOffer>): Promise<HostOffer> => {
    if (patch.pricePerNight == null) throw new ApiError('Only the price can be changed.', 400, 'invalid_input');
    const row = await http<Row>('POST', `/v1/offers/${id}/counter`, { body: { nightly_price: patch.pricePerNight, message: patch.message ?? null } });
    const req = await http<Row>('GET', `/v1/requests/${row.request_id}`);
    return { ...(await fromOffer(row)), request: fromRequest(req) };
  },
  hostBookings: async () => Promise.all((await http<Row[]>('GET', '/v1/bookings', { query: { as: 'host' } })).map((b) => fromBooking(b, 'host'))),
  hostBooking: async (id: ID) => fromBooking(await http<Row>('GET', `/v1/bookings/${id}`), 'host', true),
  hostConfirmBooking: async (id: ID) => {
    await http('POST', `/v1/bookings/${id}/host-confirm`);
  },
  hostProperties: ownProperties,
  createProperty: async (p: NewProperty) => {
    const row = await http<Row>('POST', '/v1/properties', {
      body: {
        type: p.kind,
        title: p.name,
        address: p.area, // the host's area/address; shown to travellers only after a confirmed booking
        city: p.city,
        country_code: COUNTRY,
        capacity: p.sleeps ?? 1,
        amenities: p.amenities,
      },
    });
    cardCache.delete(row.id);
    const props = await ownProperties();
    return props.find((x) => x.id === row.id)!;
  },
  updateProperty: async (_id: ID, _patch: Partial<NewProperty> & { startingPricePerNight?: number | null; listed?: boolean; houseRules?: string | null }): Promise<Property> => {
    throw new ApiError('Editing a place is not available yet.', 501, 'not_supported');
  },
  uploadPropertyPhoto: async (id: ID, file: FileRef) => {
    const existing = await http<Row[]>('GET', `/v1/properties/${id}/media`);
    const path = await uploadFile('property-media', file);
    await http('POST', `/v1/properties/${id}/media`, { body: { media_path: path, sort_order: existing.length } });
    cardCache.delete(id);
    return (await ownProperties()).find((x) => x.id === id)!;
  },
  hostReels: async () => {
    const [rows, props] = await Promise.all([http<Row[]>('GET', '/v1/host/reels'), ownProperties()]);
    const places = new Map(props.map((p) => [p.id, p]));
    return rows.filter((r) => r.status !== 'archived').map((r) => fromHostReel(r, places));
  },
  uploadReel: async (u: ReelUpload) => {
    // Fields must come before the file (the API streams the upload).
    const form = new FormData();
    form.append('property_id', u.propertyId);
    form.append('caption', u.caption);
    await webBlobForm(form, 'file', u.file);
    const row = await http<Row>('POST', '/v1/host/reels', { form });
    return fromHostReel(row, new Map());
  },
  deleteReel: async (id: ID) => {
    await http('DELETE', `/v1/host/reels/${id}`);
  },

  /* ---------- notifications (both roles) ---------- */
  notifications: async (): Promise<AppNotification[]> => (await http<Row[]>('GET', '/v1/notifications')).map(fromNotification),
  unreadNotifications: async () => Number((await http<{ count: number | string }>('GET', '/v1/notifications/unread-count')).count) || 0,
  markNotificationRead: async (id: ID) => {
    await http('POST', `/v1/notifications/${id}/read`);
  },
  markAllNotificationsRead: async () => {
    await http('POST', '/v1/notifications/read-all');
  },
};

export type StayHailApi = typeof liveApi;
export const api: StayHailApi = liveApi;

