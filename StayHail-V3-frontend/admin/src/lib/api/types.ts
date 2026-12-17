/**
 * Shapes the admin dashboard expects from the StayHail API (admin routes).
 *
 * They mirror what the V3 admin screens show. If your Fastify responses use
 * other field names, map them in `client.ts` (`adapt`) or rename them here.
 * Pages only ever read these types.
 */

export type ID = string;
export type ISODate = string;

export type Role = 'traveller' | 'host' | 'admin';
export type VerificationStatus = 'verified' | 'pending' | 'not_submitted' | 'rejected';
export type PlaceKind = 'guest_house' | 'hotel' | 'cottage' | 'apartment';

export interface User {
  id: ID;
  phone: string;
  name: string | null;
  roles: Role[];
  createdAt: ISODate;
}

export interface Page<T> {
  items: T[];
  total?: number;
  nextCursor: string | null;
}

/* ---------- overview ---------- */

export interface Overview {
  openRequests: number;
  openRequestsWithoutOffers: number;
  offersToday: number;
  offersTodayHosts: number;
  bookingsThisWeek: number;
  bookingsStartingToday: number;
  newUsersThisWeek: number;
  newTravellersThisWeek: number;
  newHostsThisWeek: number;
  pendingVerifications: number;
  oldestPendingVerificationAt: ISODate | null;
  pendingReels: number;
  oldestPendingReelAt: ISODate | null;
  openSupport: number;
  unrepliedSupport: number;
  requestsNoOffers24h: number;
  requestsNoOffersCities: string[];
}

/* ---------- property / host verification ---------- */

export interface PropertySummary {
  id: ID;
  name: string;
  area: string;
  city: string;
  kind: PlaceKind;
  bedrooms: number | null;
  sleeps: number | null;
  photoUrl: string | null;
}

export interface Verification {
  id: ID;
  status: VerificationStatus;
  submittedAt: ISODate;
  host: { id: ID; name: string; phone: string; joinedAt: ISODate };
  property: PropertySummary | null;
  /** Short-lived URLs the API signs for admins. Never shown outside the admin dashboard. */
  cnicFrontUrl: string | null;
  cnicBackUrl: string | null;
}

/* ---------- reels ---------- */

export type ReelStatus = 'processing' | 'pending' | 'approved' | 'rejected' | 'hidden';

export interface AdminReel {
  id: ID;
  videoUrl: string | null;
  posterUrl: string | null;
  durationSeconds: number;
  caption: string;
  status: ReelStatus;
  rejectionReason: string | null;
  likeCount: number;
  saveCount: number;
  createdAt: ISODate;
  publishedAt: ISODate | null;
  property: { id: ID; name: string; area: string; city: string };
  host: { id: ID; name: string; verificationStatus: VerificationStatus };
}

/* ---------- people & marketplace ---------- */

export type AccountStatus = 'active' | 'suspended';

export interface AdminUser {
  id: ID;
  name: string | null;
  phone: string;
  roles: Role[];
  verificationStatus: VerificationStatus | null; // hosts only
  propertyName: string | null; // hosts only
  requestCount: number;
  bookingCount: number;
  status: AccountStatus;
  createdAt: ISODate;
}

export type RequestStatus = 'open' | 'booked' | 'closed';

export interface AdminRequest {
  id: ID;
  city: string;
  area: string | null;
  checkIn: ISODate;
  checkOut: ISODate;
  nights: number;
  guests: number;
  family: boolean;
  kinds: PlaceKind[];
  budgetPerNight: number;
  offerCount: number;
  status: RequestStatus;
  closedReason: 'no_choice' | 'no_offers' | 'by_traveller' | 'expired' | null;
  traveller: { id: ID; name: string | null };
  createdAt: ISODate;
}

export type BookingStatus = 'upcoming' | 'completed' | 'cancelled';

export interface AdminBooking {
  id: ID;
  reference: string;
  property: { id: ID; name: string };
  host: { id: ID; name: string };
  traveller: { id: ID; name: string | null };
  guests: number;
  checkIn: ISODate;
  checkOut: ISODate;
  nights: number;
  total: number; // the price agreed between guest and host; StayHail adds nothing
  status: BookingStatus;
  cancelledBy: 'guest' | 'host' | null;
  createdAt: ISODate;
}

/* ---------- support ---------- */

export type SupportStatus = 'open' | 'waiting' | 'solved';

export interface SupportConversation {
  id: ID;
  subject: string;
  topic: string | null;
  status: SupportStatus;
  user: { id: ID; name: string | null; role: Role };
  assignee: { id: ID; name: string } | null;
  lastMessageAt: ISODate;
  unreplied: boolean;
}

export interface SupportMessage {
  id: ID;
  from: 'user' | 'admin';
  authorName: string | null;
  body: string;
  createdAt: ISODate;
}

/* ---------- analytics ---------- */

export type AnalyticsRange = '6w' | '3m' | 'all';

export interface Analytics {
  range: AnalyticsRange;
  requestsSent: number;
  requestsSentPrevious: number | null;
  requestsWithOffer: number;
  offersPerRequestAvg: number;
  offersPerRequestMedian: number;
  requestsBooked: number;
  weekly: { weekStart: ISODate; requests: number; withOffer: number }[];
  byCity: { city: string; requests: number; offersPerRequest: number }[];
  reels: { live: number; approvedFirstTimeRate: number | null; requestsFromReelRate: number | null };
}

/* ---------- configuration ---------- */

export interface CityConfig {
  id: ID;
  name: string;
  region: string;
  open: boolean;
}

export interface AdminConfig {
  cities: CityConfig[];
  /** Minutes a request stays open for hosts. null = no time limit. */
  requestTimeLimitMinutes: number | null;
  /** Most offers one request can collect. null = no cap. */
  maxOffersPerRequest: number | null;
  video: { minSeconds: number; maxSeconds: number; reviewRequired: true };
  signIn: { codeLength: number; resendSeconds: number };
}

export type ConfigPatch = Partial<Pick<AdminConfig, 'requestTimeLimitMinutes' | 'maxOffersPerRequest'>> & {
  video?: { minSeconds: number; maxSeconds: number };
  cities?: { id?: ID; name: string; region: string; open: boolean }[];
};

/* ---------- audit ---------- */

export interface AuditEntry {
  id: ID;
  at: ISODate;
  actor: { kind: 'admin' | 'system'; id: ID | null; name: string | null };
  action: string; // e.g. "Approved video"
  details: string; // e.g. "Altit Orchard Guest House · …"
  targetType: string | null;
  targetId: ID | null;
}

export class ApiError extends Error {
  status: number;
  code: string | null;
  constructor(message: string, status: number, code: string | null = null) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
