/**
 * Shapes this app expects from the StayHail API.
 *
 * These mirror the fields the V3 screens show. If a field in your Fastify
 * responses has another name, map it in `src/api/client.ts` (see `adapt`) or
 * rename it here — screens only ever read these types.
 */

export type ID = string;
export type ISODate = string; // e.g. 2026-12-20 or a full ISO timestamp

export type Role = 'traveller' | 'host' | 'admin';
export type VerificationStatus = 'verified' | 'pending' | 'not_submitted' | 'rejected';
export type PlaceKind = 'guest_house' | 'hotel' | 'cottage' | 'apartment';

export interface User {
  id: ID;
  phone: string; // E.164, e.g. +923005550142
  name: string | null;
  roles: Role[]; // a user can be traveller and host
  language?: 'en' | 'ur' | 'roman_ur';
  createdAt: ISODate;
}

export interface Photo {
  id: ID;
  url: string;
}

export interface HostSummary {
  id: ID;
  name: string;
  verificationStatus: VerificationStatus;
  joinedAt: ISODate;
  languages?: string[];
}

export interface Property {
  id: ID;
  name: string;
  area: string; // e.g. "Pindi Point"
  city: string; // e.g. "Murree"
  kind: PlaceKind;
  bedrooms: number | null;
  sleeps: number | null;
  familiesOnly: boolean;
  amenities: string[];
  houseRules: string | null;
  description: string | null;
  photos: Photo[]; // empty when the host hasn't uploaded any yet
  startingPricePerNight: number | null; // only when the host set one
  listed: boolean;
  host: HostSummary;
}

export interface City {
  id: ID;
  name: string;
  region: string;
}

export interface PublicConfig {
  cities: City[];
  /** Minutes a request stays open. null = no limit is enforced, so no countdown is shown. */
  requestTimeLimitMinutes: number | null;
  video: { minSeconds: number; maxSeconds: number };
}

export type RequestStatus = 'open' | 'booked' | 'closed';

export interface StayRequest {
  id: ID;
  city: string;
  area: string | null;
  checkIn: ISODate;
  checkOut: ISODate;
  nights: number;
  adults: number;
  children: number;
  infants: number;
  family: boolean;
  kinds: PlaceKind[];
  budgetPerNight: number;
  preferences: string[];
  note: string | null;
  status: RequestStatus;
  offerCount: number;
  createdAt: ISODate;
  closesAt: ISODate | null; // only when the backend enforces a time limit
}

export interface NewStayRequest {
  city: string;
  area: string | null;
  checkIn: ISODate;
  checkOut: ISODate;
  adults: number;
  children: number;
  infants: number;
  family: boolean;
  kinds: PlaceKind[];
  budgetPerNight: number;
  preferences: string[];
  note: string | null;
}

export type OfferStatus = 'pending' | 'accepted' | 'declined' | 'withdrawn' | 'closed';

export interface Offer {
  id: ID;
  requestId: ID;
  property: Property;
  pricePerNight: number;
  nights: number;
  total: number; // pricePerNight × nights. StayHail adds nothing.
  cancellationPolicy: string | null; // only when the host set one
  message: string | null;
  status: OfferStatus;
  createdAt: ISODate;
}

export type BookingStatus = 'upcoming' | 'completed' | 'cancelled';

export interface Contact {
  name: string;
  phone: string;
}

export interface Booking {
  id: ID;
  reference: string;
  property: Property;
  checkIn: ISODate;
  checkOut: ISODate;
  nights: number;
  guests: number;
  total: number;
  cancellationPolicy: string | null;
  status: BookingStatus;
  cancelledBy?: 'guest' | 'host' | null;
  address: string | null; // shared after booking
  host: Contact; // shared after booking
  traveller: Contact;
  createdAt: ISODate;
}

export type ReelStatus = 'processing' | 'pending' | 'approved' | 'rejected' | 'hidden';

export interface Reel {
  id: ID;
  videoUrl: string;
  posterUrl: string | null;
  durationSeconds: number;
  caption: string;
  property: Pick<Property, 'id' | 'name' | 'area' | 'city' | 'startingPricePerNight'>;
  host: Pick<HostSummary, 'id' | 'name' | 'verificationStatus'>;
  likeCount: number;
  liked: boolean;
  saved: boolean;
  status: ReelStatus;
  rejectionReason: string | null;
  createdAt: ISODate;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface SavedStay {
  property: Property;
  savedAt: ISODate;
  fromReel: boolean;
}

export interface ViewedStay {
  property: Property;
  viewedAt: ISODate;
}

/* ---------- host ---------- */

export interface HostRequest extends StayRequest {
  travellerFirstName: string | null;
  myOfferId: ID | null; // set once this host has sent an offer
}

export interface NewOffer {
  propertyId: ID;
  pricePerNight: number;
  cancellationPolicy: string | null;
  message: string | null;
  photoIds: ID[];
}

export interface HostOffer extends Offer {
  request: StayRequest;
}

export interface HostProfile {
  name: string;
  verificationStatus: VerificationStatus;
  verificationNote: string | null;
  notifyNewRequests: boolean;
  pauseRequests: boolean;
}

export interface NewProperty {
  name: string;
  area: string;
  city: string;
  kind: PlaceKind;
  bedrooms: number | null;
  sleeps: number | null;
  familiesOnly: boolean;
  amenities: string[];
}

export interface ReelUpload {
  propertyId: ID;
  caption: string;
  file: { uri: string; name: string; mimeType: string };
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
