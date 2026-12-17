/**
 * Hand-written types mirroring backend/db/migrations/*.sql — copied from
 * mobile/types/database.ts so both apps share one source of truth in spirit
 * (there's no shared package set up between them, so this is a manual sync
 * point; re-copy if the schema changes).
 *
 * NOTE: these domain shapes are declared with `type`, not `interface`. An
 * `interface`-sourced Row/Insert/Update breaks postgrest-js's deep conditional
 * type resolution (every query ends up typed `never`) — confirmed by isolated
 * repro while building the mobile app. Keep these as `type` aliases.
 */

export type AppRole = 'traveller' | 'host' | 'admin';
export type RoleStatus = 'active' | 'suspended';
export type HostType = 'individual' | 'property_manager' | 'hotel_company';
export type VerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected';
export type PropertyType =
  | 'apartment'
  | 'hotel'
  | 'guest_house'
  | 'villa'
  | 'resort'
  | 'holiday_home'
  | 'hostel'
  | 'other';
export type PropertyStatus = 'draft' | 'active' | 'inactive';
export type ModerationStatus = 'pending' | 'approved' | 'rejected';
export type AvailabilityStatus = 'available' | 'unavailable' | 'tentative';
export type RequestStatus = 'matching' | 'offers_received' | 'offer_selected' | 'expired' | 'cancelled';
export type MatchStatus = 'notified' | 'viewed' | 'responded' | 'expired';
export type OfferStatus =
  | 'sent'
  | 'countered_by_traveller'
  | 'countered_by_host'
  | 'accepted'
  | 'declined'
  | 'withdrawn'
  | 'expired';
export type OfferActor = 'host' | 'traveller';
export type BookingStatus = 'pending_host_confirmation' | 'pending_payment' | 'confirmed' | 'cancelled' | 'completed';
export type PaymentStatus = 'pending' | 'reported' | 'confirmed' | 'rejected' | 'refunded';
export type PayoutStatus = 'pending' | 'paid';
export type VerificationSubject = 'host' | 'property';
export type SupportCaseType = 'dispute' | 'safety_report' | 'payment_issue' | 'other';
export type SupportCaseStatus = 'open' | 'in_progress' | 'resolved' | 'closed';
export type ReviewStatus = 'published' | 'flagged' | 'removed';

export type Profile = {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  preferred_language: 'en' | 'ur' | 'ur-roman';
  created_at: string;
};

export type UserRole = {
  user_id: string;
  role: AppRole;
  status: RoleStatus;
  created_at: string;
};

export type TravellerRequest = {
  id: string;
  traveller_id: string;
  destination_city: string;
  destination_country_code: string;
  neighbourhood: string | null;
  check_in: string;
  check_out: string;
  guests: number;
  property_type: PropertyType | null;
  preferences: { amenities?: string[] };
  budget_amount: number;
  budget_currency: string;
  status: RequestStatus;
  expires_at: string;
  created_at: string;
};

export type NotificationRow = {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
};

export type MatchRow = {
  id: string;
  request_id: string;
  host_id: string;
  property_id: string;
  match_reason: string;
  notified_at: string;
  status: MatchStatus;
};

export type HostProfile = {
  user_id: string;
  host_type: HostType;
  business_name: string | null;
  operating_cities: string[];
  verification_status: VerificationStatus;
  created_at: string;
};

export type Property = {
  id: string;
  host_id: string;
  type: PropertyType;
  title: string;
  address: string | null;
  city: string;
  country_code: string;
  capacity: number;
  status: PropertyStatus;
  verification_status: VerificationStatus;
  created_at: string;
};

export type PropertyMedia = {
  id: string;
  property_id: string;
  media_url: string;
  sort_order: number;
  moderation_status: ModerationStatus;
};

export type PropertyAmenity = {
  property_id: string;
  amenity: string;
};

export type Availability = {
  id: string;
  property_id: string;
  date: string;
  status: AvailabilityStatus;
  source: string;
  last_confirmed_at: string | null;
};

export type Offer = {
  id: string;
  request_id: string;
  host_id: string;
  property_id: string;
  nightly_price: number;
  currency: string;
  nights: number;
  fees_amount: number;
  total_price: number;
  availability_confirmed: boolean;
  cancellation_policy: string;
  message: string | null;
  status: OfferStatus;
  version: number;
  expires_at: string;
  created_at: string;
};

export type OfferVersion = {
  id: string;
  offer_id: string;
  version: number;
  nightly_price: number;
  total_price: number;
  cancellation_policy: string;
  message: string | null;
  proposed_by: OfferActor;
  created_at: string;
};

export type MessageRow = {
  id: string;
  request_id: string;
  offer_id: string | null;
  sender_id: string;
  body: string;
  created_at: string;
};

export type Booking = {
  id: string;
  request_id: string;
  offer_id: string;
  traveller_id: string;
  host_id: string;
  property_id: string;
  check_in: string;
  check_out: string;
  guests: number;
  nightly_price: number;
  nights: number;
  fees_amount: number;
  subtotal_amount: number;
  platform_fee_amount: number;
  total_price: number;
  host_payable_amount: number;
  currency: string;
  cancellation_policy: string;
  status: BookingStatus;
  confirmation_code: string;
  cancelled_by: string | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  created_at: string;
};

export type Payment = {
  id: string;
  booking_id: string;
  provider: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  provider_reference: string | null;
  reported_at: string | null;
  confirmed_by: string | null;
  confirmed_at: string | null;
  created_at: string;
};

export type Payout = {
  id: string;
  booking_id: string;
  host_id: string;
  amount: number;
  currency: string;
  status: PayoutStatus;
  payout_reference: string | null;
  created_at: string;
  paid_at: string | null;
};

export type PlatformConfigRow = {
  key: string;
  value: Record<string, unknown>;
  updated_at: string;
  updated_by: string | null;
};

export type VerificationCase = {
  id: string;
  subject_type: VerificationSubject;
  user_id: string | null;
  property_id: string | null;
  document_type: string;
  document_path: string | null;
  status: VerificationStatus;
  reviewer_id: string | null;
  decision_reason: string | null;
  created_at: string;
  decided_at: string | null;
};

export type SupportCase = {
  id: string;
  type: SupportCaseType;
  status: SupportCaseStatus;
  opened_by: string;
  subject_user_id: string | null;
  booking_id: string | null;
  description: string;
  assigned_admin_id: string | null;
  resolution_notes: string | null;
  created_at: string;
  updated_at: string;
};

export type AuditLog = {
  id: string;
  actor_id: string | null;
  action: string;
  target_table: string;
  target_id: string | null;
  detail: Record<string, unknown>;
  created_at: string;
};

export type Review = {
  id: string;
  booking_id: string;
  reviewer_id: string;
  reviewee_id: string;
  rating: number;
  body: string | null;
  status: ReviewStatus;
  created_at: string;
};

export type FunnelMetrics = {
  since: string;
  published_requests: number;
  match_coverage: number | null;
  offer_coverage: number | null;
  multi_offer_rate: number | null;
  avg_minutes_to_first_offer: number | null;
  offer_to_booking_conversion: number | null;
  host_response_rate: number | null;
  repeat_host_count: number;
  cancellation_rate: number | null;
  confirmed_bookings: number;
  cancelled_bookings: number;
};

type Table<Row, Insert, Update = Partial<Insert>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

// Table-level Row/Insert/Update map of the schema (kept from the original
// Supabase-era typing; no longer consumed by a client SDK).
export type Database = {
  public: {
    Tables: {
      profiles: Table<Profile, Partial<Profile> & { id: string }, Partial<Profile>>;
      user_roles: Table<UserRole, Pick<UserRole, 'user_id' | 'role'> & Partial<UserRole>, Partial<UserRole>>;
      host_profiles: Table<HostProfile, Partial<HostProfile> & { user_id: string }, Partial<HostProfile>>;
      properties: Table<
        Property,
        Partial<Property> & { host_id: string; type: PropertyType; title: string; city: string; country_code: string; capacity: number },
        Partial<Property>
      >;
      property_media: Table<PropertyMedia, Partial<PropertyMedia> & { property_id: string; media_url: string }, Partial<PropertyMedia>>;
      property_amenities: Table<PropertyAmenity, PropertyAmenity, Partial<PropertyAmenity>>;
      availability: Table<Availability, Partial<Availability> & { property_id: string; date: string }, Partial<Availability>>;
      traveller_requests: Table<
        TravellerRequest,
        Omit<TravellerRequest, 'id' | 'status' | 'created_at'> & { id?: string },
        Partial<TravellerRequest>
      >;
      notifications: Table<NotificationRow, Partial<NotificationRow>, Partial<NotificationRow>>;
      matches: Table<MatchRow, Partial<MatchRow>, Partial<MatchRow>>;
      offers: Table<Offer, Partial<Offer> & { request_id: string }, Partial<Offer>>;
      offer_versions: Table<OfferVersion, Partial<OfferVersion> & { offer_id: string }, Partial<OfferVersion>>;
      messages: Table<MessageRow, Partial<MessageRow> & { request_id: string; sender_id: string; body: string }, Partial<MessageRow>>;
      bookings: Table<Booking, Partial<Booking> & { id: string }, Partial<Booking>>;
      payments: Table<Payment, Partial<Payment> & { booking_id: string }, Partial<Payment>>;
      payouts: Table<Payout, Partial<Payout> & { booking_id: string }, Partial<Payout>>;
      platform_config: Table<PlatformConfigRow, PlatformConfigRow, Partial<PlatformConfigRow>>;
      verification_cases: Table<VerificationCase, Partial<VerificationCase> & { subject_type: VerificationSubject }, Partial<VerificationCase>>;
      support_cases: Table<SupportCase, Partial<SupportCase> & { type: SupportCaseType; opened_by: string; description: string }, Partial<SupportCase>>;
      audit_logs: Table<AuditLog, Partial<AuditLog>, Partial<AuditLog>>;
      reviews: Table<Review, Partial<Review> & { booking_id: string }, Partial<Review>>;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      cancel_traveller_request: { Args: { p_request_id: string }; Returns: void };
      expire_overdue_requests: { Args: Record<string, never>; Returns: void };
      host_submit_offer: {
        Args: {
          p_request_id: string;
          p_property_id: string;
          p_nightly_price: number;
          p_availability_confirmed: boolean;
          p_cancellation_policy: string;
          p_message: string | null;
        };
        Returns: Offer;
      };
      propose_offer_change: { Args: { p_offer_id: string; p_nightly_price: number; p_message: string | null }; Returns: Offer };
      set_offer_status: { Args: { p_offer_id: string; p_status: OfferStatus }; Returns: Offer };
      accept_offer: { Args: { p_offer_id: string }; Returns: Booking };
      host_confirm_booking: { Args: { p_booking_id: string }; Returns: Booking };
      report_payment: { Args: { p_booking_id: string; p_reference: string }; Returns: Payment };
      confirm_payment: { Args: { p_booking_id: string }; Returns: Booking };
      mark_payout_paid: { Args: { p_booking_id: string; p_reference: string }; Returns: Payout };
      cancel_booking: { Args: { p_booking_id: string; p_reason: string | null }; Returns: Booking };
      complete_past_bookings: { Args: Record<string, never>; Returns: void };
      current_platform_fee_percent: { Args: Record<string, never>; Returns: number };
      update_platform_config: { Args: { p_key: string; p_value: Record<string, unknown> }; Returns: PlatformConfigRow };
      submit_verification_request: {
        Args: { p_subject_type: VerificationSubject; p_property_id: string | null; p_document_type: string; p_document_path: string | null };
        Returns: VerificationCase;
      };
      decide_verification: { Args: { p_case_id: string; p_approve: boolean; p_reason: string | null }; Returns: VerificationCase };
      set_user_role_status: { Args: { p_user_id: string; p_status: RoleStatus }; Returns: void };
      is_admin: { Args: Record<string, never>; Returns: boolean };
      submit_review: { Args: { p_booking_id: string; p_rating: number; p_body: string | null }; Returns: Review };
      get_funnel_metrics: { Args: { p_since: string }; Returns: FunnelMetrics };
    };
  };
};
