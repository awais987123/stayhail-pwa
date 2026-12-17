/**
 * Admin API adapter: calls the existing StayHail admin routes (backend/src/routes/admin.ts)
 * through the shared session client in ./client and maps the rows into ./types.
 * Every admin route is protected on the server (is_admin() check + RLS + the
 * SECURITY DEFINER functions re-check admin), so nothing here grants access.
 */
import { api as http, auth, type Session } from './client';
import type {
  AdminBooking, AdminConfig, AdminReel, AdminRequest, AdminUser, Analytics, AnalyticsRange, AuditEntry, BookingStatus,
  ConfigPatch, Overview, Page, PlaceKind, ReelStatus, ReelStorage, Role, SupportCase, SupportStatus, User, Verification,
  VerificationStatus,
} from './types';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const num = (v: unknown) => (v === null || v === undefined || v === '' ? 0 : Number(v));
const numOrNull = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
const page = <T,>(items: T[]): Page<T> => ({ items, total: items.length, nextCursor: null });
const has = (q: string | undefined, ...fields: (string | null | undefined)[]) =>
  !q || fields.some((f) => (f ?? '').toLowerCase().includes(q.toLowerCase()));
const nightsBetween = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86400000));
const verification = (v: unknown): VerificationStatus =>
  v === 'verified' || v === 'pending' || v === 'rejected' ? v : 'not_submitted';

/* ---------- mappers ---------- */

function fromUser(u: Row): AdminUser {
  const roles = (u.roles ?? []) as Row[];
  return {
    id: u.id,
    name: u.name ?? null,
    email: u.email ?? null,
    phone: u.phone ?? null,
    roles: roles.map((r) => r.role as Role),
    verificationStatus: roles.some((r) => r.role === 'host') ? verification(u.host_verification_status) : null,
    propertyName: u.property_title ?? null,
    propertyCount: num(u.property_count),
    requestCount: num(u.request_count),
    bookingCount: num(u.booking_count),
    hostBookingCount: num(u.host_booking_count),
    status: roles.some((r) => r.status === 'suspended') ? 'suspended' : 'active',
    createdAt: u.created_at,
  };
}

function fromVerification(v: Row): Verification {
  const p = v.property as Row | null;
  return {
    id: v.id,
    subject: v.subject_type === 'property' ? 'property' : 'host',
    documentType: v.document_type ?? 'document',
    documentPath: v.document_path ?? null,
    status: verification(v.status),
    submittedAt: v.created_at,
    decidedAt: v.decided_at ?? null,
    decisionReason: v.decision_reason ?? null,
    host: v.user_id ? { id: v.user_id, name: v.user_name ?? null, email: v.user_email ?? null, joinedAt: v.user_joined_at ?? null } : null,
    property: p
      ? {
          id: p.id, name: p.title, address: p.address ?? null, city: p.city, kind: p.type as PlaceKind,
          sleeps: numOrNull(p.capacity), verificationStatus: verification(p.verification_status), photoPath: p.photo_path ?? null,
        }
      : null,
  };
}

const REEL_STATUS: Record<string, ReelStatus> = {
  pending_review: 'pending', approved: 'approved', rejected: 'rejected', processing: 'processing', failed: 'failed', archived: 'archived',
};

function fromReel(r: Row): AdminReel {
  return {
    id: r.id,
    videoUrl: r.preview?.video_url ?? null,
    posterUrl: r.preview?.thumbnail_url ?? null,
    durationSeconds: num(r.duration_seconds),
    caption: r.caption ?? '',
    status: REEL_STATUS[r.status] ?? 'processing',
    processingError: r.processing_error ?? null,
    rejectionReason: r.rejection_reason ?? null,
    likeCount: num(r.stats?.likes),
    saveCount: num(r.stats?.saves),
    viewCount: num(r.stats?.views),
    createdAt: r.created_at,
    publishedAt: r.published_at ?? null,
    property: { id: r.property_id, name: r.property_title ?? 'Property', city: r.property_city ?? '' },
    host: { id: r.host_user_id, name: r.host_name ?? r.host_email ?? 'Host' },
  };
}

function fromRequest(r: Row): AdminRequest {
  const status = r.status === 'offer_selected' ? 'booked' : r.status === 'matching' || r.status === 'offers_received' ? 'open' : 'closed';
  return {
    id: r.id,
    city: r.destination_city,
    area: r.neighbourhood ?? null,
    checkIn: r.check_in,
    checkOut: r.check_out,
    nights: nightsBetween(String(r.check_in), String(r.check_out)),
    guests: num(r.guests),
    kinds: r.property_type ? [r.property_type as PlaceKind] : [],
    budgetPerNight: num(r.budget_amount),
    currency: r.budget_currency ?? 'PKR',
    offerCount: (r.offers ?? []).length,
    status,
    closedReason: r.status === 'expired' ? 'expired' : r.status === 'cancelled' ? 'by_traveller' : null,
    traveller: { id: r.traveller_id, name: r.traveller_name ?? null },
    createdAt: r.created_at,
  };
}

function fromBooking(b: Row): AdminBooking {
  const pay = b.payment as Row | null;
  const po = b.payout as Row | null;
  return {
    id: b.id,
    reference: b.confirmation_code ?? b.id.slice(0, 8).toUpperCase(),
    property: { id: b.property_id, name: b.property_title ?? 'Property', city: b.property_city ?? '' },
    host: { id: b.host_id, name: b.host_name ?? null },
    traveller: { id: b.traveller_id, name: b.traveller_name ?? null },
    guests: num(b.guests),
    checkIn: b.check_in,
    checkOut: b.check_out,
    nights: num(b.nights),
    currency: b.currency ?? 'PKR',
    pricePerNight: num(b.nightly_price),
    subtotal: num(b.subtotal_amount),
    fees: num(b.fees_amount),
    total: num(b.total_price),
    platformFee: num(b.platform_fee_amount),
    hostPayable: num(b.host_payable_amount),
    status: b.status as BookingStatus,
    cancelledBy: b.cancelled_by ?? null,
    cancellationReason: b.cancellation_reason ?? null,
    payment: pay
      ? {
          status: pay.status, provider: pay.provider ?? null, reference: pay.provider_reference ?? null, amount: num(pay.amount),
          reportedAt: pay.reported_at ?? null, confirmedAt: pay.confirmed_at ?? null,
        }
      : null,
    payout: po ? { status: po.status, amount: num(po.amount), reference: po.payout_reference ?? null, paidAt: po.paid_at ?? null } : null,
    createdAt: b.created_at,
  };
}

function fromSupport(c: Row): SupportCase {
  return {
    id: c.id,
    type: c.type,
    status: c.status,
    description: c.description ?? '',
    bookingId: c.booking_id ?? null,
    openedBy: { id: c.opened_by, name: c.opened_by_name ?? null, role: (c.opened_by_role as Role | null) ?? null },
    assignee: c.assigned_admin_id ? { id: c.assigned_admin_id, name: c.assigned_admin_name ?? null } : null,
    resolutionNotes: c.resolution_notes ?? null,
    createdAt: c.created_at,
    updatedAt: c.updated_at,
  };
}

const ACTIONS: Record<string, string> = {
  approve_verification: 'Approved a verification document',
  reject_verification: 'Rejected a verification document',
  approve_reel: 'Approved a video',
  reject_reel: 'Rejected a video',
  archive_reel: 'Archived a video',
  reprocess_reel: 'Re-queued a video for processing',
  confirm_payment: 'Confirmed a payment',
  mark_payout_paid: 'Marked a host payout as paid',
  suspend_user: 'Suspended an account',
  restore_user: 'Restored an account',
  update_platform_config: 'Changed a setting',
};

function auditDetails(a: Row) {
  const d = (a.detail ?? {}) as Row;
  const parts: string[] = [];
  if (a.target_table === 'platform_config') parts.push(`${a.target_id}: ${JSON.stringify(d)}`);
  else {
    if (a.target_table) parts.push(`${a.target_table.replace(/_/g, ' ')} ${String(a.target_id ?? '').slice(0, 8)}`);
    if (d.reason) parts.push(`reason: ${d.reason}`);
    if (d.reference) parts.push(`reference: ${d.reference}`);
  }
  return parts.join(' · ');
}

function fromAudit(a: Row): AuditEntry {
  return {
    id: a.id,
    at: a.created_at,
    actor: a.actor_id ? { kind: 'admin', id: a.actor_id, name: a.actor_name ?? 'Admin' } : { kind: 'system', id: null, name: null },
    action: ACTIONS[a.action] ?? String(a.action).replace(/_/g, ' '),
    details: auditDetails(a),
    targetType: a.target_table ?? null,
    targetId: a.target_id ?? null,
  };
}

function fromConfig(rows: Row[]): AdminConfig {
  const by = Object.fromEntries(rows.map((r) => [r.key, r.value ?? {}])) as Record<string, Row>;
  return {
    cities: (by.supported_cities?.cities ?? []) as string[],
    currencies: (by.supported_currencies?.currencies ?? []) as string[],
    requestExpiryHours: num(by.request_expiry_hours?.hours),
    defaultCancellationPolicy: String(by.default_cancellation_policy?.text ?? ''),
    platformFeePercent: num(by.platform_fee?.percent),
    reels: { maxUploadsPerDay: num(by.reels?.max_uploads_per_day), maxActiveReelsPerProperty: num(by.reels?.max_active_reels_per_property) },
    updatedAt: Object.fromEntries(rows.map((r) => [r.key, r.updated_at])),
  };
}

/* ---------- API ---------- */

const SINCE: Record<AnalyticsRange, number | null> = { '30d': 30, '6w': 42, '3m': 91, all: null };

async function me(): Promise<User> {
  const s = auth.getSession();
  const { is_admin } = await http<{ is_admin: boolean }>('GET', '/admin/me');
  const profile = await http<Row>('GET', '/me/profile').catch(() => null);
  return { id: s?.user.id ?? '', email: s?.user.email ?? null, name: profile?.name ?? null, roles: is_admin ? ['admin'] : [] };
}

export const api = {
  // sign-in (same email + 6-digit code as the apps)
  requestCode: (email: string) => auth.sendEmailOtp(email),
  verifyCode: async (email: string, code: string) => {
    await auth.verifyEmailOtp(email, code);
    return me();
  },
  me,
  logout: () => auth.signOut(),

  overview: async (): Promise<Overview> => {
    const o = await http<Row>('GET', '/admin/overview');
    return {
      openRequests: num(o.activeRequests),
      openRequestsWithoutOffers: num(o.activeRequestsWithoutOffers),
      openOffers: num(o.openOffers),
      offersToday: num(o.offersToday),
      offersTodayHosts: num(o.offersTodayHosts),
      bookingsThisWeek: num(o.bookingsThisWeek),
      bookingsStartingToday: num(o.bookingsStartingToday),
      bookingsAwaitingHost: num(o.bookingsAwaitingHost),
      confirmedBookings: num(o.confirmedBookings),
      paymentsToConfirm: num(o.paymentsToConfirm),
      newUsersThisWeek: num(o.newUsersThisWeek),
      newTravellersThisWeek: num(o.newTravellersThisWeek),
      newHostsThisWeek: num(o.newHostsThisWeek),
      activeHosts: num(o.activeHosts),
      pendingVerifications: num(o.pendingVerification),
      oldestPendingVerificationAt: o.oldestPendingVerificationAt ?? null,
      pendingReels: num(o.pendingReels),
      oldestPendingReelAt: o.oldestPendingReelAt ?? null,
      openSupport: num(o.openSupportCases),
      unassignedSupport: num(o.unassignedSupportCases),
      requestsNoOffers24h: num(o.requestsNoOffers24h),
      requestsNoOffersCities: (o.requestsNoOffersCities ?? []) as string[],
    };
  },

  verifications: async (q: { status: 'pending' | 'verified' | 'rejected'; city?: string }) =>
    page(
      (await http<Row[]>('GET', `/admin/verification?status=${q.status}`))
        .map(fromVerification)
        .filter((v) => !q.city || v.property?.city === q.city)
    ),
  decideVerification: (id: string, approve: boolean, reason: string | null) =>
    http('POST', `/admin/verification/${id}/decide`, { approve, reason }),
  /** Short-lived signed URL for a private verification document (admins only). */
  documentUrl: async (path: string) =>
    (await http<{ signedUrl: string }>('POST', '/files/sign', { bucket: 'verification-docs', path })).signedUrl,

  reels: async (q: { status: 'pending_review' | 'processing' | 'failed' | 'approved' | 'rejected' | 'archived'; city?: string }) =>
    page((await http<Row[]>('GET', `/admin/reels?status=${q.status}`)).map(fromReel).filter((r) => !q.city || r.property.city === q.city)),
  approveReel: async (id: string) => fromReel(await http<Row>('POST', `/admin/reels/${id}/approve`)),
  rejectReel: async (id: string, reason: string) => fromReel(await http<Row>('POST', `/admin/reels/${id}/reject`, { reason })),
  archiveReel: async (id: string) => fromReel(await http<Row>('POST', `/admin/reels/${id}/archive`)),
  reprocessReel: async (id: string) => fromReel(await http<Row>('POST', `/admin/reels/${id}/reprocess`)),
  reelStorage: async (): Promise<ReelStorage> => {
    const s = await http<Row>('GET', '/admin/reels/storage');
    return {
      totalBytes: num(s.total_bytes),
      quotaBytes: num(s.quota_bytes),
      freeDiskBytes: numOrNull(s.free_disk_bytes),
      limits: {
        maxFileSizeMb: num(s.limits?.max_file_size_mb),
        minDurationSeconds: num(s.limits?.min_duration_seconds),
        maxDurationSeconds: num(s.limits?.max_duration_seconds),
      },
    };
  },

  users: async (q: { q?: string; role?: 'traveller' | 'host'; needsIdCheck?: boolean }) =>
    page(
      (await http<Row[]>('GET', '/admin/users'))
        .map(fromUser)
        .filter((u) => (!q.role || u.roles.includes(q.role)) && (!q.needsIdCheck || u.verificationStatus === 'pending') && has(q.q, u.name, u.email, u.phone))
    ),
  setUserStatus: (id: string, status: 'active' | 'suspended') => http('POST', `/admin/users/${id}/status`, { status }),

  requests: async (q: { q?: string; status?: AdminRequest['status'] | 'no_offers' }) =>
    page(
      (await http<Row[]>('GET', '/admin/requests'))
        .map(fromRequest)
        .filter((r) => (!q.status || (q.status === 'no_offers' ? r.status === 'open' && r.offerCount === 0 : r.status === q.status)) && has(q.q, r.city, r.area, r.traveller.name))
    ),

  bookings: async (q: { q?: string; status?: BookingStatus | 'payment_reported' }) =>
    page(
      (await http<Row[]>('GET', '/admin/bookings'))
        .map(fromBooking)
        .filter((b) => (!q.status || (q.status === 'payment_reported' ? b.payment?.status === 'reported' : b.status === q.status)) && has(q.q, b.reference, b.property.name, b.host.name, b.traveller.name))
    ),
  confirmPayment: (id: string) => http('POST', `/admin/bookings/${id}/confirm-payment`),
  markPayoutPaid: (id: string, reference: string) => http('POST', `/admin/bookings/${id}/payout-paid`, { reference }),

  support: async (q: { q?: string; status?: SupportStatus }) =>
    page((await http<Row[]>('GET', `/admin/support?status=${q.status ?? 'all'}`)).map(fromSupport).filter((c) => has(q.q, c.description, c.openedBy.name, c.type))),
  updateSupport: async (id: string, patch: { assign_to_me?: boolean; status?: SupportStatus; resolution_notes?: string | null }) =>
    fromSupport(await http<Row>('PATCH', `/admin/support/${id}`, patch)),

  analytics: async (range: AnalyticsRange): Promise<Analytics> => {
    const days = SINCE[range];
    const since = new Date(days === null ? Date.UTC(2000, 0, 1) : Date.now() - days * 86400000).toISOString();
    const m = await http<Row>('GET', `/admin/analytics?since=${encodeURIComponent(since)}`);
    return {
      since,
      requests: num(m.published_requests),
      matchCoverage: numOrNull(m.match_coverage),
      offerCoverage: numOrNull(m.offer_coverage),
      multiOfferRate: numOrNull(m.multi_offer_rate),
      avgMinutesToFirstOffer: numOrNull(m.avg_minutes_to_first_offer),
      offerToBooking: numOrNull(m.offer_to_booking_conversion),
      hostResponseRate: numOrNull(m.host_response_rate),
      repeatHosts: num(m.repeat_host_count),
      confirmedBookings: num(m.confirmed_bookings),
      cancelledBookings: num(m.cancelled_bookings),
      cancellationRate: numOrNull(m.cancellation_rate),
    };
  },

  config: async () => fromConfig(await http<Row[]>('GET', '/admin/config')),
  updateConfig: async (patch: ConfigPatch) => {
    await http('PUT', `/admin/config/${patch.key}`, { value: patch.value });
    return fromConfig(await http<Row[]>('GET', '/admin/config'));
  },

  audit: async (q: { q?: string; actor?: 'admin' | 'system'; limit?: number }) => {
    const items = (await http<Row[]>('GET', '/admin/audit'))
      .map(fromAudit)
      .filter((a) => (!q.actor || a.actor.kind === q.actor) && has(q.q, a.action, a.details, a.actor.name));
    return page(q.limit ? items.slice(0, q.limit) : items);
  },
};

export type AdminApi = typeof api;
export type { Session };
export * from './types';
