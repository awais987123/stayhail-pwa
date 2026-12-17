import type {
  BookingStatus,
  OfferStatus,
  PaymentStatus,
  PayoutStatus,
  RequestStatus,
  SupportCaseStatus,
  VerificationStatus,
} from '@/types/database';

type Tone = 'neutral' | 'progress' | 'success' | 'error' | 'premium';

export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });
}

export function formatMoney(amount: number, currency: string) {
  return `${currency} ${Number(amount).toLocaleString()}`;
}

export function requestStatusTone(status: RequestStatus): Tone {
  switch (status) {
    case 'matching':
      return 'progress';
    case 'offers_received':
    case 'offer_selected':
      return 'success';
    case 'expired':
      return 'error';
    case 'cancelled':
      return 'neutral';
  }
}

export function offerStatusTone(status: OfferStatus): Tone {
  switch (status) {
    case 'sent':
    case 'countered_by_traveller':
    case 'countered_by_host':
      return 'progress';
    case 'accepted':
      return 'success';
    default:
      return 'error';
  }
}

export function bookingStatusTone(status: BookingStatus): Tone {
  switch (status) {
    case 'pending_host_confirmation':
    case 'pending_payment':
      return 'progress';
    case 'confirmed':
    case 'completed':
      return 'success';
    case 'cancelled':
      return 'error';
  }
}

export function paymentStatusTone(status: PaymentStatus): Tone {
  switch (status) {
    case 'pending':
      return 'neutral';
    case 'reported':
      return 'progress';
    case 'confirmed':
      return 'success';
    case 'rejected':
    case 'refunded':
      return 'error';
  }
}

export function payoutStatusTone(status: PayoutStatus): Tone {
  return status === 'paid' ? 'success' : 'progress';
}

export function verificationStatusTone(status: VerificationStatus): Tone {
  switch (status) {
    case 'unverified':
      return 'neutral';
    case 'pending':
      return 'progress';
    case 'verified':
      return 'success';
    case 'rejected':
      return 'error';
  }
}

export function supportStatusTone(status: SupportCaseStatus): Tone {
  switch (status) {
    case 'open':
      return 'progress';
    case 'in_progress':
      return 'premium';
    case 'resolved':
    case 'closed':
      return 'success';
  }
}
