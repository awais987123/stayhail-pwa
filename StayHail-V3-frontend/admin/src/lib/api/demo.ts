/**
 * Demo data for previewing the dashboard without the API (NEXT_PUBLIC_API_MODE=demo).
 * Every page shows a "Demo data" banner in this mode. Nothing here is sent anywhere,
 * and none of it is real: names and numbers are the V3 design's sample data.
 */
import type { AdminApi } from './index';
import {
  ApiError, type AdminBooking, type AdminConfig, type AdminReel, type AdminRequest, type AdminUser, type AuditEntry,
  type Page, type SupportConversation, type SupportMessage, type Verification,
} from './types';

const wait = (ms = 220) => new Promise((r) => setTimeout(r, ms));
const ago = (min: number) => new Date(Date.now() - min * 60000).toISOString();
const page = <T,>(items: T[]): Page<T> => ({ items, total: items.length, nextCursor: null });
const match = (q: string | undefined, ...fields: (string | null | undefined)[]) =>
  !q || fields.some((f) => (f ?? '').toLowerCase().includes(q.toLowerCase()));

export const DEMO_ADMIN = { id: 'adm_sana', phone: '+923001234567', name: 'Sana Riaz', roles: ['admin' as const], createdAt: '2026-08-01' };

const verifications: Verification[] = [
  { id: 'v_uk', status: 'pending', submittedAt: ago(60 * 48), host: { id: 'u_usman', name: 'Usman Khalid', phone: '+923009012276', joinedAt: '2026-12-06' },
    property: { id: 'kp', name: 'Kashmir Point Cottage', area: 'Kashmir Point', city: 'Murree', kind: 'cottage', bedrooms: 3, sleeps: 6, photoUrl: null }, cnicFrontUrl: null, cnicBackUrl: null },
  { id: 'v_mt', status: 'pending', submittedAt: ago(60 * 24), host: { id: 'u_mehwish', name: 'Mehwish Tariq', phone: '+923124410082', joinedAt: '2026-12-09' },
    property: { id: 'pc', name: 'Pines Cabin', area: 'Nathia Gali', city: 'Nathia Gali', kind: 'cottage', bedrooms: 2, sleeps: 4, photoUrl: null }, cnicFrontUrl: null, cnicBackUrl: null },
  { id: 'v_is', status: 'pending', submittedAt: ago(60 * 5), host: { id: 'u_imran', name: 'Imran Shah', phone: '+923455510931', joinedAt: '2026-12-10' },
    property: { id: 'nr', name: 'Naran Riverside Rooms', area: 'Main Bazaar', city: 'Naran', kind: 'guest_house', bedrooms: 6, sleeps: 14, photoUrl: null }, cnicFrontUrl: null, cnicBackUrl: null },
  { id: 'v_zh', status: 'pending', submittedAt: ago(60), host: { id: 'u_zara', name: 'Zara Hussain', phone: '+923336621450', joinedAt: '2026-12-11' },
    property: { id: 'vv', name: 'Valley View Homestay', area: 'Karimabad', city: 'Hunza', kind: 'guest_house', bedrooms: 4, sleeps: 9, photoUrl: null }, cnicFrontUrl: null, cnicBackUrl: null },
];

const P = {
  pv: { id: 'pv', name: 'Pine View Guest House', area: 'Pindi Point', city: 'Murree' },
  altit: { id: 'altit', name: 'Altit Orchard Guest House', area: 'Altit', city: 'Hunza' },
  kachura: { id: 'kachura', name: 'Kachura Lake Cottage', area: 'Kachura', city: 'Skardu' },
  mr: { id: 'mr', name: 'Mall Road Family Suites', area: 'Mall Road', city: 'Murree' },
  kp: { id: 'kp', name: 'Kashmir Point Cottage', area: 'Kashmir Point', city: 'Murree' },
};
const H = {
  bilal: { id: 'u_bilal', name: 'Bilal Ahmed', verificationStatus: 'verified' as const },
  shireen: { id: 'u_shireen', name: 'Shireen Baig', verificationStatus: 'verified' as const },
  abbas: { id: 'u_abbas', name: 'Abbas Ali', verificationStatus: 'verified' as const },
  faisal: { id: 'u_faisal', name: 'Faisal Qureshi', verificationStatus: 'verified' as const },
  usman: { id: 'u_usman', name: 'Usman Khalid', verificationStatus: 'pending' as const },
};
const reel = (r: Partial<AdminReel> & Pick<AdminReel, 'id' | 'caption' | 'property' | 'host' | 'status'>): AdminReel => ({
  videoUrl: null, posterUrl: null, durationSeconds: 7, rejectionReason: null, likeCount: 0, saveCount: 0, createdAt: ago(30), publishedAt: null, ...r,
});
let reels: AdminReel[] = [
  reel({ id: 'rv1', status: 'pending', caption: 'Bedrooms with room for the whole family.', property: P.pv, host: H.bilal, durationSeconds: 6, createdAt: ago(12) }),
  reel({ id: 'rv2', status: 'pending', caption: 'Apricot trees outside every window.', property: P.altit, host: H.shireen, durationSeconds: 9, createdAt: ago(34) }),
  reel({ id: 'rv3', status: 'pending', caption: 'Breakfast by the water.', property: P.kachura, host: H.abbas, durationSeconds: 7, createdAt: ago(62) }),
  reel({ id: 'rv4', status: 'pending', caption: 'Two suites, one big family.', property: P.mr, host: H.faisal, durationSeconds: 10, createdAt: ago(125) }),
  reel({ id: 'rp1', status: 'approved', caption: 'Morning light in the lounge', property: P.pv, host: H.bilal, durationSeconds: 8, likeCount: 312, saveCount: 87, publishedAt: '2026-12-02T10:00:00Z' }),
  reel({ id: 'rp2', status: 'approved', caption: 'Sunset from the balcony', property: P.pv, host: H.bilal, durationSeconds: 9, likeCount: 540, saveCount: 131, publishedAt: '2026-11-28T10:00:00Z' }),
  reel({ id: 'rp3', status: 'approved', caption: 'Valley from the top room', property: P.altit, host: H.shireen, durationSeconds: 10, likeCount: 1204, saveCount: 366, publishedAt: '2026-11-24T10:00:00Z' }),
  reel({ id: 'rp4', status: 'approved', caption: 'Morning by the lake', property: P.kachura, host: H.abbas, durationSeconds: 7, likeCount: 890, saveCount: 245, publishedAt: '2026-11-20T10:00:00Z' }),
  reel({ id: 'rp5', status: 'approved', caption: 'Porch in the first snow', property: P.kp, host: H.usman, durationSeconds: 9, likeCount: 402, saveCount: 96, publishedAt: '2026-11-16T10:00:00Z' }),
  reel({ id: 'rr1', status: 'rejected', caption: 'Walk from the main road to our gate.', property: P.pv, host: H.bilal, durationSeconds: 14, rejectionReason: 'This video is 14 seconds. Please keep it between 5 and 10 seconds.', createdAt: ago(60 * 24 * 11) }),
  reel({ id: 'rr2', status: 'rejected', caption: 'Our family suite at night.', property: P.mr, host: H.faisal, durationSeconds: 8, rejectionReason: 'Too dark to see the rooms.', createdAt: ago(60 * 24 * 4) }),
  reel({ id: 'rr3', status: 'rejected', caption: 'Call us on 0300…', property: P.kp, host: H.usman, durationSeconds: 6, rejectionReason: 'Phone numbers are not allowed in captions.', createdAt: ago(60 * 24 * 2) }),
];

let users: AdminUser[] = [
  { id: 'u_hamza', name: 'Hamza Tariq', phone: '+923005550142', roles: ['traveller'], verificationStatus: null, propertyName: null, requestCount: 2, bookingCount: 1, status: 'active', createdAt: '2026-10-14' },
  { id: 'u_bilal', name: 'Bilal Ahmed', phone: '+923335127730', roles: ['host'], verificationStatus: 'verified', propertyName: 'Pine View Guest House', requestCount: 0, bookingCount: 0, status: 'active', createdAt: '2026-10-02' },
  { id: 'u_usman', name: 'Usman Khalid', phone: '+923009012276', roles: ['host'], verificationStatus: 'pending', propertyName: 'Kashmir Point Cottage', requestCount: 0, bookingCount: 0, status: 'active', createdAt: '2026-11-29' },
  { id: 'u_abbas', name: 'Abbas Ali', phone: '+923554106621', roles: ['host'], verificationStatus: 'verified', propertyName: 'Kachura Lake Cottage', requestCount: 0, bookingCount: 0, status: 'active', createdAt: '2026-11-09' },
  { id: 'u_ayesha', name: 'Ayesha Malik', phone: '+923218804415', roles: ['traveller'], verificationStatus: null, propertyName: null, requestCount: 1, bookingCount: 1, status: 'active', createdAt: '2026-12-03' },
  { id: 'u_kamran', name: 'Kamran Javed', phone: '+923017745520', roles: ['host'], verificationStatus: 'not_submitted', propertyName: 'Naran Riverside Rooms', requestCount: 0, bookingCount: 0, status: 'active', createdAt: '2026-12-06' },
  { id: 'u_sara', name: 'Sara Khan', phone: '+923126670093', roles: ['traveller'], verificationStatus: null, propertyName: null, requestCount: 3, bookingCount: 0, status: 'suspended', createdAt: '2026-09-21' },
];

const requests: AdminRequest[] = [
  { id: 'r1', city: 'Murree', area: null, checkIn: '2026-12-20', checkOut: '2026-12-23', nights: 3, guests: 6, family: true, kinds: ['guest_house'], budgetPerNight: 8000, offerCount: 3, status: 'open', closedReason: null, traveller: { id: 'u_hamza', name: 'Hamza Tariq' }, createdAt: ago(12) },
  { id: 'r2', city: 'Murree', area: null, checkIn: '2027-01-02', checkOut: '2027-01-04', nights: 2, guests: 8, family: true, kinds: ['guest_house'], budgetPerNight: 12000, offerCount: 0, status: 'open', closedReason: null, traveller: { id: 'u_faisal_r', name: 'Faisal Raza' }, createdAt: ago(2) },
  { id: 'r3', city: 'Hunza', area: null, checkIn: '2026-12-27', checkOut: '2026-12-29', nights: 2, guests: 4, family: false, kinds: [], budgetPerNight: 6000, offerCount: 2, status: 'booked', closedReason: null, traveller: { id: 'u_ayesha', name: 'Ayesha Malik' }, createdAt: ago(60 * 24) },
  { id: 'r4', city: 'Skardu', area: null, checkIn: '2027-01-05', checkOut: '2027-01-08', nights: 3, guests: 2, family: false, kinds: ['cottage'], budgetPerNight: 9000, offerCount: 1, status: 'open', closedReason: null, traveller: { id: 'u_omar', name: 'Omar Sheikh' }, createdAt: ago(180) },
  { id: 'r5', city: 'Naran', area: null, checkIn: '2026-12-13', checkOut: '2026-12-15', nights: 2, guests: 5, family: true, kinds: ['hotel'], budgetPerNight: 7000, offerCount: 4, status: 'closed', closedReason: 'no_choice', traveller: { id: 'u_sara', name: 'Sara Khan' }, createdAt: ago(60 * 24 * 6) },
  { id: 'r6', city: 'Hunza', area: null, checkIn: '2026-11-03', checkOut: '2026-11-06', nights: 3, guests: 2, family: false, kinds: ['guest_house'], budgetPerNight: 5500, offerCount: 0, status: 'closed', closedReason: 'no_offers', traveller: { id: 'u_hamza', name: 'Hamza Tariq' }, createdAt: '2026-11-01T09:00:00Z' },
];

const bookings: AdminBooking[] = [
  { id: 'b1', reference: 'SH-MUR-48213', property: { id: 'pv', name: 'Pine View Guest House' }, host: { id: 'u_bilal', name: 'Bilal Ahmed' }, traveller: { id: 'u_hamza', name: 'Hamza Tariq' }, guests: 6, checkIn: '2026-12-20', checkOut: '2026-12-23', nights: 3, total: 22500, status: 'upcoming', cancelledBy: null, createdAt: ago(10) },
  { id: 'b2', reference: 'SH-MUR-48177', property: { id: 'pv', name: 'Pine View Guest House' }, host: { id: 'u_bilal', name: 'Bilal Ahmed' }, traveller: { id: 'u_ayesha', name: 'Ayesha Malik' }, guests: 4, checkIn: '2027-01-09', checkOut: '2027-01-11', nights: 2, total: 12400, status: 'upcoming', cancelledBy: null, createdAt: '2026-12-08' },
  { id: 'b3', reference: 'SH-HUN-47920', property: { id: 'altit', name: 'Altit Orchard Guest House' }, host: { id: 'u_shireen', name: 'Shireen Baig' }, traveller: { id: 'u_hamza', name: 'Hamza Tariq' }, guests: 2, checkIn: '2026-10-12', checkOut: '2026-10-15', nights: 3, total: 15000, status: 'completed', cancelledBy: null, createdAt: '2026-10-01' },
  { id: 'b4', reference: 'SH-SKD-47810', property: { id: 'kachura', name: 'Kachura Lake Cottage' }, host: { id: 'u_abbas', name: 'Abbas Ali' }, traveller: { id: 'u_omar', name: 'Omar Sheikh' }, guests: 2, checkIn: '2026-11-01', checkOut: '2026-11-03', nights: 2, total: 18000, status: 'completed', cancelledBy: null, createdAt: '2026-10-20' },
  { id: 'b5', reference: 'SH-NTH-47402', property: { id: 'pl', name: 'Pines Family Lodge' }, host: { id: 'u_rehana', name: 'Rehana Shah' }, traveller: { id: 'u_sara', name: 'Sara Khan' }, guests: 5, checkIn: '2026-09-05', checkOut: '2026-09-07', nights: 2, total: 16000, status: 'cancelled', cancelledBy: 'guest', createdAt: '2026-08-28' },
];

let support: SupportConversation[] = [
  { id: 's1', subject: "Host can't upload a video", topic: 'Videos', status: 'open', user: { id: 'u_usman', name: 'Usman Khalid', role: 'host' }, assignee: null, lastMessageAt: ago(25), unreplied: true },
  { id: 's2', subject: 'Guest asks to change dates', topic: 'Booking', status: 'open', user: { id: 'u_ayesha', name: 'Ayesha Malik', role: 'traveller' }, assignee: { id: 'adm_sana', name: 'Sana Riaz' }, lastMessageAt: ago(120), unreplied: false },
  { id: 's3', subject: "Didn't get sign-in code", topic: 'Sign-in', status: 'waiting', user: { id: 'u_omar', name: 'Omar Sheikh', role: 'traveller' }, assignee: { id: 'adm_sana', name: 'Sana Riaz' }, lastMessageAt: ago(60 * 22), unreplied: false },
  { id: 's4', subject: 'How do I get the verified badge?', topic: 'Verification', status: 'solved', user: { id: 'u_usman', name: 'Usman Khalid', role: 'host' }, assignee: { id: 'adm_ali', name: 'Ali Hassan' }, lastMessageAt: '2026-12-04T11:00:00Z', unreplied: false },
];
const messages: Record<string, SupportMessage[]> = {
  s1: [{ id: 'm1', from: 'user', authorName: 'Usman Khalid', body: 'The upload stops at 80% every time. The video is 9 seconds.', createdAt: ago(25) }],
  s2: [
    { id: 'm2', from: 'user', authorName: 'Ayesha Malik', body: 'Can I move my stay at Pine View one day later?', createdAt: ago(180) },
    { id: 'm3', from: 'admin', authorName: 'Sana Riaz', body: 'Dates are agreed directly with the host. You can call Bilal from your booking page; if he agrees, he can update the booking.', createdAt: ago(120) },
  ],
  s3: [
    { id: 'm4', from: 'user', authorName: 'Omar Sheikh', body: 'No code arrived on my phone.', createdAt: ago(60 * 23) },
    { id: 'm5', from: 'admin', authorName: 'Sana Riaz', body: 'Could you check the number starts with 3 and try "Send a new code" after 60 seconds?', createdAt: ago(60 * 22) },
  ],
  s4: [
    { id: 'm6', from: 'user', authorName: 'Usman Khalid', body: 'How do I get the verified badge?', createdAt: '2026-12-04T10:00:00Z' },
    { id: 'm7', from: 'admin', authorName: 'Ali Hassan', body: 'Upload both sides of your CNIC from Profile → ID verification. A person on our team checks it.', createdAt: '2026-12-04T11:00:00Z' },
  ],
};

let config: AdminConfig = {
  cities: [
    { id: 'c_murree', name: 'Murree', region: 'Punjab', open: true },
    { id: 'c_nathia', name: 'Nathia Gali', region: 'Khyber Pakhtunkhwa', open: true },
    { id: 'c_hunza', name: 'Hunza', region: 'Gilgit-Baltistan', open: true },
    { id: 'c_skardu', name: 'Skardu', region: 'Gilgit-Baltistan', open: true },
    { id: 'c_naran', name: 'Naran', region: 'Khyber Pakhtunkhwa', open: true },
  ],
  requestTimeLimitMinutes: null,
  maxOffersPerRequest: 10,
  video: { minSeconds: 5, maxSeconds: 10, reviewRequired: true },
  signIn: { codeLength: 6, resendSeconds: 60 },
};

const today = new Date();
const hm = (h: number, m: number) => { const d = new Date(today); d.setHours(h, m, 0, 0); return d.toISOString(); };
let audit: AuditEntry[] = [
  { id: 'a1', at: hm(10, 42), actor: { kind: 'admin', id: 'adm_sana', name: 'Sana Riaz' }, action: 'Approved video', details: 'Altit Orchard Guest House · "Apricot trees outside every window."', targetType: 'reel', targetId: 'rp3' },
  { id: 'a2', at: hm(10, 31), actor: { kind: 'admin', id: 'adm_sana', name: 'Sana Riaz' }, action: 'Rejected video', details: 'Mall Road Family Suites · reason: too dark to see the rooms', targetType: 'reel', targetId: 'rr2' },
  { id: 'a3', at: hm(9, 58), actor: { kind: 'admin', id: 'adm_ali', name: 'Ali Hassan' }, action: 'Verified host ID', details: 'Abbas Ali · Kachura Lake Cottage', targetType: 'user', targetId: 'u_abbas' },
  { id: 'a4', at: hm(9, 15), actor: { kind: 'admin', id: 'adm_ali', name: 'Ali Hassan' }, action: 'Changed setting', details: 'Video length: 5–10 seconds (was 5–15)', targetType: 'config', targetId: null },
  { id: 'a5', at: ago(60 * 17), actor: { kind: 'admin', id: 'adm_sana', name: 'Sana Riaz' }, action: 'Suspended account', details: 'Sara Khan · reason: repeated no-shows reported by hosts', targetType: 'user', targetId: 'u_sara' },
  { id: 'a6', at: ago(60 * 19), actor: { kind: 'system', id: null, name: null }, action: 'Request closed', details: 'Naran · 13–15 Dec · traveller closed without choosing', targetType: 'request', targetId: 'r5' },
];
let seq = 100;
const log = (action: string, details: string, targetType: string, targetId: string | null) => {
  audit = [{ id: `a${++seq}`, at: new Date().toISOString(), actor: { kind: 'admin', id: DEMO_ADMIN.id, name: DEMO_ADMIN.name }, action, details, targetType, targetId }, ...audit];
};

export const demoApi: AdminApi = {
  async requestCode(phone) { await wait(400); if (!/^\+923\d{9}$/.test(phone)) throw new ApiError('Enter a Pakistani mobile number, e.g. 300 1234567.', 422); },
  async verifyCode(_phone, code) { await wait(400); if (code !== '482159') throw new ApiError("That code didn't match. In demo mode the code is 482159.", 422); return { token: 'demo-admin-token', user: DEMO_ADMIN }; },
  async me() { await wait(80); return DEMO_ADMIN; },
  async logout() { await wait(80); },

  async overview() {
    await wait();
    const pendingV = verifications.filter((v) => v.status === 'pending');
    const pendingR = reels.filter((r) => r.status === 'pending');
    return {
      openRequests: 38, openRequestsWithoutOffers: 6, offersToday: 31, offersTodayHosts: 19, bookingsThisWeek: 9, bookingsStartingToday: 2,
      newUsersThisWeek: 47, newTravellersThisWeek: 39, newHostsThisWeek: 8,
      pendingVerifications: pendingV.length, oldestPendingVerificationAt: pendingV.map((v) => v.submittedAt).sort()[0] ?? null,
      pendingReels: pendingR.length, oldestPendingReelAt: pendingR.map((r) => r.createdAt).sort()[0] ?? null,
      openSupport: support.filter((s) => s.status === 'open').length, unrepliedSupport: support.filter((s) => s.unreplied).length,
      requestsNoOffers24h: 6, requestsNoOffersCities: ['Skardu', 'Naran'],
    };
  },

  async verifications({ status = 'pending', city }) { await wait(); return page(verifications.filter((v) => v.status === status && (!city || v.property?.city === city))); },
  async approveVerification(id) {
    await wait(350); const v = verifications.find((x) => x.id === id); if (!v) throw new ApiError('Not found', 404);
    v.status = 'verified'; users = users.map((u) => (u.id === v.host.id ? { ...u, verificationStatus: 'verified' } : u));
    log('Verified host ID', `${v.host.name}${v.property ? ` · ${v.property.name}` : ''}`, 'user', v.host.id);
  },
  async rejectVerification(id, reason) {
    await wait(350); const v = verifications.find((x) => x.id === id); if (!v) throw new ApiError('Not found', 404);
    v.status = 'rejected'; log("Couldn't verify host ID", `${v.host.name} · reason: ${reason}`, 'user', v.host.id);
  },

  async reels({ status, city }) {
    await wait();
    const want = status === 'published' ? ['approved', 'hidden'] : [status];
    const items = reels.filter((r) => want.includes(r.status) && (!city || r.property.city === city));
    items.sort((a, b) => (status === 'pending' ? a.createdAt.localeCompare(b.createdAt) : (b.publishedAt ?? b.createdAt).localeCompare(a.publishedAt ?? a.createdAt)));
    return page(items);
  },
  async approveReel(id) {
    await wait(350); const r = reels.find((x) => x.id === id); if (!r) throw new ApiError('Not found', 404);
    reels = reels.map((x) => (x.id === id ? { ...x, status: 'approved', publishedAt: new Date().toISOString() } : x));
    log('Approved video', `${r.property.name} · "${r.caption}"`, 'reel', id);
  },
  async rejectReel(id, reason) {
    await wait(350); const r = reels.find((x) => x.id === id); if (!r) throw new ApiError('Not found', 404);
    reels = reels.map((x) => (x.id === id ? { ...x, status: 'rejected', rejectionReason: reason } : x));
    log('Rejected video', `${r.property.name} · reason: ${reason}`, 'reel', id);
  },
  async setReelHidden(id, hidden) {
    await wait(250); const r = reels.find((x) => x.id === id); if (!r) throw new ApiError('Not found', 404);
    const next: AdminReel = { ...r, status: hidden ? 'hidden' : 'approved' };
    reels = reels.map((x) => (x.id === id ? next : x));
    log(hidden ? 'Hid video from Explore' : 'Showed video on Explore', `${r.property.name} · "${r.caption}"`, 'reel', id);
    return next;
  },

  async users({ q, role, needsIdCheck }) {
    await wait();
    return page(users.filter((u) => match(q, u.name, u.phone) && (!role || u.roles.includes(role)) && (!needsIdCheck || u.verificationStatus === 'pending')));
  },
  async updateUser(id, patch) {
    await wait(300); const u = users.find((x) => x.id === id); if (!u) throw new ApiError('Not found', 404);
    const next = { ...u, status: patch.status }; users = users.map((x) => (x.id === id ? next : x));
    log(patch.status === 'suspended' ? 'Suspended account' : 'Restored account', `${u.name ?? u.phone}${patch.reason ? ` · reason: ${patch.reason}` : ''}`, 'user', id);
    return next;
  },
  async requests({ q, status }) {
    await wait();
    return page(requests.filter((r) => match(q, r.city, r.traveller.name) && (!status || (status === 'no_offers' ? r.status === 'open' && r.offerCount === 0 : r.status === status))));
  },
  async bookings({ q, status }) {
    await wait();
    return page(bookings.filter((b) => match(q, b.reference, b.traveller.name, b.host.name, b.property.name) && (!status || b.status === status)));
  },

  async support({ q, status }) { await wait(); return page(support.filter((s) => match(q, s.subject, s.user.name) && (!status || s.status === status))); },
  async supportMessages(id) { await wait(150); return messages[id] ?? []; },
  async replySupport(id, body) {
    await wait(300);
    const m: SupportMessage = { id: `m${++seq}`, from: 'admin', authorName: DEMO_ADMIN.name, body, createdAt: new Date().toISOString() };
    messages[id] = [...(messages[id] ?? []), m];
    support = support.map((s) => (s.id === id ? { ...s, unreplied: false, status: s.status === 'solved' ? 'solved' : 'waiting', lastMessageAt: m.createdAt, assignee: s.assignee ?? { id: DEMO_ADMIN.id, name: DEMO_ADMIN.name } } : s));
    return m;
  },
  async updateSupport(id, patch) {
    await wait(200); const s = support.find((x) => x.id === id); if (!s) throw new ApiError('Not found', 404);
    const next = { ...s, ...patch }; support = support.map((x) => (x.id === id ? next : x)); return next;
  },

  async analytics(range) {
    await wait();
    const weeks = ['3 Nov', '10 Nov', '17 Nov', '24 Nov', '1 Dec', '8 Dec'];
    const base = { range, requestsSent: 199, requestsSentPrevious: 169, requestsWithOffer: 167, offersPerRequestAvg: 2.6, offersPerRequestMedian: 2, requestsBooked: 62 };
    const scale = range === '6w' ? 1 : range === '3m' ? 2.1 : 3.4;
    return {
      ...base,
      requestsSent: Math.round(base.requestsSent * scale), requestsWithOffer: Math.round(base.requestsWithOffer * scale), requestsBooked: Math.round(base.requestsBooked * scale),
      requestsSentPrevious: range === 'all' ? null : base.requestsSentPrevious,
      weekly: weeks.map((w, i) => ({ weekStart: `2026-${i < 4 ? '11' : '12'}-${['03', '10', '17', '24', '01', '08'][i]}`, requests: [24, 30, 32, 38, 37, 38][i], withOffer: [17, 21, 24, 30, 33, 30][i] })),
      byCity: [
        { city: 'Murree', requests: 96, offersPerRequest: 2.9 }, { city: 'Hunza', requests: 48, offersPerRequest: 2.1 },
        { city: 'Skardu', requests: 31, offersPerRequest: 1.8 }, { city: 'Naran', requests: 24, offersPerRequest: 2.4 },
      ],
      reels: { live: reels.filter((r) => r.status === 'approved').length, approvedFirstTimeRate: 0.71, requestsFromReelRate: 0.23 },
    };
  },
  async config() { await wait(); return structuredClone(config); },
  async updateConfig(patch) {
    await wait(400);
    const changes: string[] = [];
    if (patch.video && (patch.video.minSeconds !== config.video.minSeconds || patch.video.maxSeconds !== config.video.maxSeconds)) changes.push(`Video length: ${patch.video.minSeconds}–${patch.video.maxSeconds} seconds (was ${config.video.minSeconds}–${config.video.maxSeconds})`);
    if ('requestTimeLimitMinutes' in patch && patch.requestTimeLimitMinutes !== config.requestTimeLimitMinutes) changes.push(`Reply time limit: ${patch.requestTimeLimitMinutes ? `${patch.requestTimeLimitMinutes} min` : 'off'}`);
    if ('maxOffersPerRequest' in patch && patch.maxOffersPerRequest !== config.maxOffersPerRequest) changes.push(`Most offers per request: ${patch.maxOffersPerRequest ?? 'no limit'}`);
    if (patch.cities) changes.push(`Cities open: ${patch.cities.filter((c) => c.open).map((c) => c.name).join(', ')}`);
    config = {
      ...config,
      ...('requestTimeLimitMinutes' in patch ? { requestTimeLimitMinutes: patch.requestTimeLimitMinutes ?? null } : {}),
      ...('maxOffersPerRequest' in patch ? { maxOffersPerRequest: patch.maxOffersPerRequest ?? null } : {}),
      video: patch.video ? { ...patch.video, reviewRequired: true } : config.video,
      cities: patch.cities ? patch.cities.map((c, i) => ({ ...c, id: c.id || `c_new_${i}_${Date.now()}` })) : config.cities,
    };
    changes.forEach((c) => log('Changed setting', c, 'config', null));
    return structuredClone(config);
  },
  async audit({ q, actor, limit }) {
    await wait();
    const items = audit.filter((a) => match(q, a.action, a.details, a.actor.name) && (!actor || a.actor.kind === actor));
    return page(limit ? items.slice(0, limit) : items);
  },
};
