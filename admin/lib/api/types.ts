/**
 * Shapes the admin pages read. They are mapped from the StayHail API's admin
 * routes in `index.ts`; pages never see raw database rows.
 */

export type ID = string;
export type ISODate = string;

export type Role = 'traveller' | 'host' | 'admin';
export type VerificationStatus = 'verified' | 'pending' | 'not_submitted' | 'rejected';
export type PlaceKind = 'guest_house' | 'hotel' | 'holiday_home' | 'apartment' | 'villa' | 'resort' | 'hostel' | 'other';

/** The signed-in admin. */
export interface User {
  id: ID;
  email: string | null;
  name: string | null;
  roles: Role[];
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
  openOffers: number;
  offersToday: number;
  offersTodayHosts: number;
  bookingsThisWeek: number;
  bookingsStartingToday: number;
  bookingsAwaitingHost: number;
  confirmedBookings: number;
  paymentsToConfirm: number;
  newUsersThisWeek: number;
  newTravellersThisWeek: number;
  newHostsThisWeek: number;
  activeHosts: number;
  pendingVerifications: number;
  oldestPendingVerificationAt: ISODate | null;
  pendingReels: number;
  oldestPendingReelAt: ISODate | null;
  openSupport: number;
  unassignedSupport: number;
  requestsNoOffers24h: number;
  requestsNoOffersCities: string[];
}

/* ---------- host / property verification ---------- */

export interface PropertySummary {
  id: ID;
  name: string;
  address: string | null;
  city: string;
  kind: PlaceKind;
  sleeps: number | null;
  verificationStatus: VerificationStatus;
  photoPath: string | null;
}

/** One document a host sent. Host documents and property documents are separate cases. */
export interface Verification {
  id: ID;
  subject: 'host' | 'property';
  documentType: string;
  /** Path in the private verification-docs bucket; the page asks the API for a short-lived signed URL. */
  documentPath: string | null;
  status: VerificationStatus;
  submittedAt: ISODate;
  decidedAt: ISODate | null;
  decisionReason: string | null;
  host: { id: ID; name: string | null; email: string | null; joinedAt: ISODate | null } | null;
  property: PropertySummary | null;
}

/* ---------- reels ---------- */

export type ReelStatus = 'processing' | 'failed' | 'pending' | 'approved' | 'rejected' | 'archived';

export interface AdminReel {
  id: ID;
  videoUrl: string | null;
  posterUrl: string | null;
  durationSeconds: number;
  caption: string;
  status: ReelStatus;
  processingError: string | null;
  rejectionReason: string | null;
  likeCount: number;
  saveCount: number;
  viewCount: number;
  createdAt: ISODate;
  publishedAt: ISODate | null;
  property: { id: ID; name: string; city: string };
  host: { id: ID; name: string };
}

export interface ReelStorage {
  totalBytes: number;
  quotaBytes: number;
  freeDiskBytes: number | null;
  limits: { maxFileSizeMb: number; minDurationSeconds: number; maxDurationSeconds: number };
}

/* ---------- people & marketplace ---------- */

export type AccountStatus = 'active' | 'suspended';

export interface AdminUser {
  id: ID;
  name: string | null;
  email: string | null;
  phone: string | null;
  roles: Role[];
  verificationStatus: VerificationStatus | null; // hosts only
  propertyName: string | null; // hosts only
  propertyCount: number;
  requestCount: number;
  bookingCount: number;
  hostBookingCount: number;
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
  kinds: PlaceKind[];
  budgetPerNight: number;
  currency: string;
  offerCount: number;
  status: RequestStatus;
  closedReason: 'by_traveller' | 'expired' | null;
  traveller: { id: ID; name: string | null };
  createdAt: ISODate;
}

/** Backend booking statuses, in the order a booking moves through them. */
export type BookingStatus = 'pending_host_confirmation' | 'pending_payment' | 'confirmed' | 'completed' | 'cancelled';
export type PaymentStatus = 'pending' | 'reported' | 'confirmed' | 'rejected' | 'refunded';

export interface AdminBooking {
  id: ID;
  reference: string;
  property: { id: ID; name: string; city: string };
  host: { id: ID; name: string | null };
  traveller: { id: ID; name: string | null };
  guests: number;
  checkIn: ISODate;
  checkOut: ISODate;
  nights: number;
  currency: string;
  pricePerNight: number;
  subtotal: number;
  /** Traveller service fee, as stored on the booking. */
  fees: number;
  /** What the traveller pays: subtotal + service fee. */
  total: number;
  /** StayHail commission deducted from the host. */
  platformFee: number;
  hostPayable: number;
  status: BookingStatus;
  cancelledBy: string | null;
  cancellationReason: string | null;
  payment: { status: PaymentStatus; provider: string | null; reference: string | null; amount: number; reportedAt: ISODate | null; confirmedAt: ISODate | null } | null;
  payout: { status: 'pending' | 'paid'; amount: number; reference: string | null; paidAt: ISODate | null } | null;
  createdAt: ISODate;
}

/* ---------- support ---------- */

export type SupportStatus = 'open' | 'in_progress' | 'resolved' | 'closed';
export type SupportType = 'dispute' | 'safety_report' | 'payment_issue' | 'other';

export interface SupportCase {
  id: ID;
  type: SupportType;
  status: SupportStatus;
  description: string;
  bookingId: ID | null;
  openedBy: { id: ID; name: string | null; role: Role | null };
  assignee: { id: ID; name: string | null } | null;
  resolutionNotes: string | null;
  createdAt: ISODate;
  updatedAt: ISODate;
}

/* ---------- analytics ---------- */

export type AnalyticsRange = '30d' | '6w' | '3m' | 'all';

/** Funnel metrics from the database function get_funnel_metrics. Rates are 0–1 or null when there is nothing to divide by. */
export interface Analytics {
  since: ISODate;
  requests: number;
  matchCoverage: number | null;
  offerCoverage: number | null;
  multiOfferRate: number | null;
  avgMinutesToFirstOffer: number | null;
  offerToBooking: number | null;
  hostResponseRate: number | null;
  repeatHosts: number;
  confirmedBookings: number;
  cancelledBookings: number;
  cancellationRate: number | null;
}

/* ---------- configuration ---------- */

export interface AdminConfig {
  cities: string[];
  currencies: string[];
  requestExpiryHours: number;
  defaultCancellationPolicy: string;
  platformFeePercent: number;
  reels: { maxUploadsPerDay: number; maxActiveReelsPerProperty: number };
  updatedAt: Record<string, ISODate>;
}

export type ConfigPatch =
  | { key: 'supported_cities'; value: { cities: string[] } }
  | { key: 'request_expiry_hours'; value: { hours: number } }
  | { key: 'default_cancellation_policy'; value: { text: string } }
  | { key: 'platform_fee'; value: { percent: number } }
  | { key: 'reels'; value: { max_uploads_per_day: number; max_active_reels_per_property: number } };

/* ---------- audit ---------- */

export interface AuditEntry {
  id: ID;
  at: ISODate;
  actor: { kind: 'admin' | 'system'; id: ID | null; name: string | null };
  action: string;
  details: string;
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
