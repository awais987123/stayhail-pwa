/**
 * Demo data — ONLY used when EXPO_PUBLIC_API_MODE=demo.
 *
 * Lets you preview every screen before the API is connected. Names, prices and
 * counts are invented samples, the app shows a "Demo data" banner while this
 * is on, and none of it is ever sent anywhere.
 */
import type { StayHailApi } from '../index';
import {
  ApiError, type Booking, type HostOffer, type HostProfile, type HostRequest, type Offer, type Property, type Reel,
  type StayRequest, type User,
} from '../types';

const wait = (ms = 350) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();
let seq = 100;
const nextId = (p: string) => `${p}_${++seq}`;

const host = (id: string, name: string, verified: boolean, joinedAt: string, languages?: string[]) => ({
  id, name, verificationStatus: verified ? ('verified' as const) : ('pending' as const), joinedAt, languages,
});

const P: Record<string, Property> = {
  pv: {
    id: 'pv', name: 'Pine View Guest House', area: 'Pindi Point', city: 'Murree', kind: 'guest_house', bedrooms: 3, sleeps: 6,
    familiesOnly: true, amenities: ['Heating', 'Parking', 'Hot water', 'Wi-Fi'], houseRules: 'Families only · no smoking',
    description: 'Heaters in every room and parking for two cars. Families very welcome.', photos: [], startingPricePerNight: 7500, listed: true,
    host: host('h_bilal', 'Bilal Ahmed', true, '2026-10-02', ['Urdu', 'Punjabi', 'English']),
  },
  kp: {
    id: 'kp', name: 'Kashmir Point Cottage', area: 'Kashmir Point', city: 'Murree', kind: 'cottage', bedrooms: 3, sleeps: 6,
    familiesOnly: false, amenities: ['Heating', 'Parking', 'Kitchen', 'Hot water'], houseRules: null, description: null, photos: [],
    startingPricePerNight: null, listed: true, host: host('h_usman', 'Usman Khalid', false, '2026-12-06'),
  },
  mr: {
    id: 'mr', name: 'Mall Road Family Suites', area: 'Mall Road', city: 'Murree', kind: 'hotel', bedrooms: 2, sleeps: 6,
    familiesOnly: true, amenities: ['Heating', 'Breakfast', 'Hot water', 'Wi-Fi'], houseRules: 'Families only', description: null,
    photos: [], startingPricePerNight: null, listed: true, host: host('h_faisal', 'Faisal Qureshi', true, '2026-11-01'),
  },
  altit: {
    id: 'altit', name: 'Altit Orchard Guest House', area: 'Karimabad', city: 'Hunza', kind: 'guest_house', bedrooms: 4, sleeps: 8,
    familiesOnly: false, amenities: ['Heating', 'Breakfast', 'Hot water'], houseRules: null, description: 'Apricot trees outside every window.',
    photos: [], startingPricePerNight: null, listed: true, host: host('h_shireen', 'Shireen Baig', true, '2026-09-20'),
  },
  kachura: {
    id: 'kachura', name: 'Kachura Lake Cottage', area: 'Kachura', city: 'Skardu', kind: 'cottage', bedrooms: 2, sleeps: 4,
    familiesOnly: false, amenities: ['Heating', 'Parking', 'Kitchen'], houseRules: null, description: 'Breakfast by the water.',
    photos: [], startingPricePerNight: null, listed: true, host: host('h_abbas', 'Abbas Ali', true, '2026-11-09'),
  },
};

const me: User = { id: 'u_hamza', phone: '+923005550142', name: 'Hamza Tariq', roles: ['traveller', 'host'], language: 'en', createdAt: '2026-10-14' };

const requests: StayRequest[] = [
  {
    id: 'r1', city: 'Murree', area: null, checkIn: '2026-12-20', checkOut: '2026-12-23', nights: 3, adults: 4, children: 2, infants: 0,
    family: true, kinds: ['guest_house'], budgetPerNight: 8000, preferences: ['Parking', 'Heating'], note: null, status: 'open',
    offerCount: 3, createdAt: '2026-12-12T08:40:00Z', closesAt: null,
  },
  {
    id: 'r0', city: 'Hunza', area: null, checkIn: '2026-11-03', checkOut: '2026-11-06', nights: 3, adults: 2, children: 0, infants: 0,
    family: false, kinds: ['guest_house'], budgetPerNight: 5500, preferences: [], note: null, status: 'closed', offerCount: 0,
    createdAt: '2026-11-01T09:00:00Z', closesAt: null,
  },
];

const offers: Offer[] = [
  { id: 'o_kp', requestId: 'r1', property: P.kp, pricePerNight: 6900, nights: 3, total: 20700, cancellationPolicy: null, message: null, status: 'pending', createdAt: '2026-12-12T09:02:00Z' },
  { id: 'o_pv', requestId: 'r1', property: P.pv, pricePerNight: 7500, nights: 3, total: 22500, cancellationPolicy: 'Free cancellation until 17 Dec', message: 'Heaters in every room and parking for two cars. Families very welcome.', status: 'pending', createdAt: '2026-12-12T08:55:00Z' },
  { id: 'o_mr', requestId: 'r1', property: P.mr, pricePerNight: 8200, nights: 3, total: 24600, cancellationPolicy: null, message: null, status: 'pending', createdAt: '2026-12-12T09:10:00Z' },
];

const bookings: Booking[] = [
  {
    id: 'b_altit', reference: 'SH-HUN-47920', property: P.altit, checkIn: '2026-10-12', checkOut: '2026-10-15', nights: 3, guests: 2, total: 15000,
    cancellationPolicy: null, status: 'completed', address: 'Karimabad, Hunza', host: { name: 'Shireen Baig', phone: '+923551234567' },
    traveller: { name: 'Hamza Tariq', phone: me.phone }, createdAt: '2026-10-01',
  },
];

const reels: Reel[] = [
  ['pv', 'Morning light in the lounge', 8, 312], ['altit', 'Apricot trees outside every window.', 10, 1204], ['kachura', 'Breakfast by the water.', 7, 286],
  ['kp', 'Snow on the porch this morning.', 9, 97], ['mr', 'Two suites, one big family.', 10, 141],
].map(([pid, caption, dur, likes], i) => {
  const p = P[pid as string];
  return {
    id: `reel_${pid}`, videoUrl: '', posterUrl: null, durationSeconds: dur as number, caption: caption as string,
    property: { id: p.id, name: p.name, area: p.area, city: p.city, startingPricePerNight: p.startingPricePerNight },
    host: { id: p.host.id, name: p.host.name, verificationStatus: p.host.verificationStatus },
    likeCount: likes as number, liked: false, saved: i === 2, status: 'approved' as const, rejectionReason: null, createdAt: '2026-12-0' + (i + 1),
  };
});

/* host side: the signed-in demo user also hosts Pine View */
let hostProfile: HostProfile = { name: 'Bilal Ahmed', verificationStatus: 'verified', verificationNote: null, notifyNewRequests: true, pauseRequests: false };
const hostRequests: HostRequest[] = [
  { ...requests[0], id: 'hr3', checkIn: '2027-01-02', checkOut: '2027-01-04', nights: 2, adults: 6, children: 2, budgetPerNight: 12000, preferences: [], offerCount: 0, createdAt: new Date(Date.now() - 2 * 60000).toISOString(), travellerFirstName: 'Faisal', myOfferId: null },
  { ...requests[0], id: 'hr2', checkIn: '2026-12-27', checkOut: '2026-12-29', nights: 2, adults: 4, children: 0, family: false, budgetPerNight: 6000, preferences: [], offerCount: 1, createdAt: new Date(Date.now() - 18 * 60000).toISOString(), travellerFirstName: 'Ayesha', myOfferId: null },
  { ...requests[0], id: 'hr1', createdAt: new Date(Date.now() - 62 * 60000).toISOString(), travellerFirstName: 'Hamza', myOfferId: null },
];
const hostOffers: HostOffer[] = [];
const hostBookings: Booking[] = [
  { id: 'hb1', reference: 'SH-MUR-48177', property: P.pv, checkIn: '2027-01-09', checkOut: '2027-01-11', nights: 2, guests: 4, total: 12400, cancellationPolicy: null, status: 'upcoming', address: 'Pindi Point Road, Murree', host: { name: 'Bilal Ahmed', phone: '+923015550118' }, traveller: { name: 'Ayesha Malik', phone: '+923218804415' }, createdAt: '2026-12-08' },
  { id: 'hb0', reference: 'SH-MUR-46610', property: P.pv, checkIn: '2026-11-05', checkOut: '2026-11-07', nights: 2, guests: 3, total: 11000, cancellationPolicy: null, status: 'completed', address: 'Pindi Point Road, Murree', host: { name: 'Bilal Ahmed', phone: '+923015550118' }, traveller: { name: 'Usman Raza', phone: '+923001112223' }, createdAt: '2026-10-30' },
];
const myReels: Reel[] = [
  { ...reels[0], id: 'my1', caption: 'Hot water all day, even in December.', status: 'processing', durationSeconds: 7, createdAt: now() },
  { ...reels[0], id: 'my2', caption: 'Bedrooms with room for the whole family.', status: 'pending', durationSeconds: 6 },
  { ...reels[0], id: 'my3', caption: 'Walk from the main road to our gate.', status: 'rejected', durationSeconds: 14, rejectionReason: 'This video is 14 seconds. Please keep it between 5 and 10 seconds.' },
  { ...reels[0], id: 'my4', caption: 'Morning light in the lounge', status: 'approved' },
];
const saved = new Set<string>(['kachura', 'pv', 'mr']);
let session = false;

function find<T extends { id: string }>(list: T[], id: string): T {
  const x = list.find((i) => i.id === id);
  if (!x) throw new ApiError('Not found', 404, 'not_found');
  return x;
}

export const demoApi: StayHailApi = {
  async requestCode(phone) { await wait(600); if (phone.replace(/\D/g, '').length < 12) throw new ApiError('Enter a 10-digit mobile number starting with 3.', 422); },
  async verifyCode(_phone, code) { await wait(700); if (code !== '482159') throw new ApiError("That code doesn't match. Please check it and try again.", 401, 'bad_code'); session = true; return { token: 'demo-token', user: me }; },
  async me() { await wait(150); session = true; return me; },
  async updateMe(patch) { Object.assign(me, patch); return me; },
  async logout() { session = false; },

  async publicConfig() {
    return {
      cities: [
        { id: 'murree', name: 'Murree', region: 'Punjab' }, { id: 'hunza', name: 'Hunza', region: 'Gilgit-Baltistan' },
        { id: 'skardu', name: 'Skardu', region: 'Gilgit-Baltistan' }, { id: 'naran', name: 'Naran', region: 'Khyber Pakhtunkhwa' },
        { id: 'nathia', name: 'Nathia Gali', region: 'Khyber Pakhtunkhwa' },
      ],
      requestTimeLimitMinutes: null,
      video: { minSeconds: 5, maxSeconds: 10 },
    };
  },
  async property(id) { await wait(); const p = P[id]; if (!p) throw new ApiError('Not found', 404); return p; },
  async recordView() {},

  async createRequest(r) {
    await wait(800);
    const nights = Math.max(1, Math.round((+new Date(r.checkOut) - +new Date(r.checkIn)) / 86400000));
    const req: StayRequest = { ...r, id: nextId('r'), nights, status: 'open', offerCount: 0, createdAt: now(), closesAt: null };
    requests.unshift(req);
    return req;
  },
  async myRequests() { await wait(); return requests; },
  async request(id) { await wait(); return find(requests, id); },
  async closeRequest(id) { const r = find(requests, id); r.status = 'closed'; return r; },
  async requestOffers(id) { await wait(); return offers.filter((o) => o.requestId === id); },
  async offer(id) { await wait(); return find(offers, id); },
  async acceptOffer(id) {
    await wait(900);
    const o = find(offers, id);
    o.status = 'accepted';
    const r = find(requests, o.requestId); r.status = 'booked';
    const b: Booking = {
      id: nextId('b'), reference: 'SH-MUR-48213', property: o.property, checkIn: r.checkIn, checkOut: r.checkOut, nights: o.nights,
      guests: r.adults + r.children + r.infants, total: o.total, cancellationPolicy: o.cancellationPolicy, status: 'upcoming',
      address: 'Pindi Point Road, Murree', host: { name: o.property.host.name, phone: '+923015550118' }, traveller: { name: me.name ?? '', phone: me.phone }, createdAt: now(),
    };
    bookings.unshift(b);
    return b;
  },
  async myBookings() { await wait(); return bookings; },
  async booking(id) { await wait(); return find(bookings, id); },
  async recentlyViewed() { await wait(); return [{ property: P.pv, viewedAt: '2026-12-11' }, { property: P.altit, viewedAt: '2026-12-03' }]; },
  async saved() { await wait(); return [...saved].map((id) => ({ property: P[id], savedAt: '2026-12-02', fromReel: id === 'kachura' })); },

  async reels() { await wait(); return { items: reels, nextCursor: null }; },
  async likeReel(id, on) { const r = find(reels, id); r.liked = on; r.likeCount += on ? 1 : -1; },
  async saveReel(id, on) { const r = find(reels, id); r.saved = on; on ? saved.add(r.property.id) : saved.delete(r.property.id); },

  async becomeHost(p) { hostProfile = { ...hostProfile, name: p.name, verificationStatus: 'not_submitted' }; return hostProfile; },
  async hostProfile() { await wait(); return hostProfile; },
  async updateHostProfile(p) { hostProfile = { ...hostProfile, ...p }; return hostProfile; },
  async submitVerification() { await wait(900); hostProfile = { ...hostProfile, verificationStatus: 'pending' }; return hostProfile; },
  async hostRequests() { await wait(); return hostRequests; },
  async hostRequest(id) { await wait(); return find(hostRequests, id); },
  async sendOffer(requestId, o) {
    await wait(900);
    const r = find(hostRequests, requestId);
    const offer: HostOffer = {
      id: nextId('ho'), requestId, property: P.pv, pricePerNight: o.pricePerNight, nights: r.nights, total: o.pricePerNight * r.nights,
      cancellationPolicy: o.cancellationPolicy, message: o.message, status: 'pending', createdAt: now(), request: r,
    };
    r.myOfferId = offer.id;
    hostOffers.unshift(offer);
    return offer;
  },
  async declineRequest(id) { const i = hostRequests.findIndex((r) => r.id === id); if (i >= 0) hostRequests.splice(i, 1); },
  async hostOffers() { await wait(); return hostOffers; },
  async updateOffer(id, patch) { const o = find(hostOffers, id); if (patch.pricePerNight) { o.pricePerNight = patch.pricePerNight; o.total = o.pricePerNight * o.nights; } if (patch.cancellationPolicy !== undefined) o.cancellationPolicy = patch.cancellationPolicy; return o; },
  async hostBookings() { await wait(); return hostBookings; },
  async hostBooking(id) { await wait(); return find(hostBookings, id); },
  async hostProperties() { await wait(); return [P.pv]; },
  async createProperty(p) { const id = nextId('p'); P[id] = { ...P.pv, ...p, id, photos: [], startingPricePerNight: null, houseRules: null, description: null }; return P[id]; },
  async updateProperty(id, patch) { P[id] = { ...P[id], ...patch } as Property; return P[id]; },
  async uploadPropertyPhoto(id) { return P[id]; },
  async hostReels() { await wait(); return myReels; },
  async uploadReel(u) { await wait(1200); const r: Reel = { ...myReels[0], id: nextId('my'), caption: u.caption, status: 'processing', createdAt: now() }; myReels.unshift(r); return r; },
  async deleteReel(id) { const i = myReels.findIndex((r) => r.id === id); if (i >= 0) myReels.splice(i, 1); },
};
