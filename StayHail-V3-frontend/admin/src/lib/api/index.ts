import { API_MODE, call } from './client';
import { demoApi } from './demo';
import type {
  AdminBooking, AdminConfig, AdminReel, AdminRequest, AdminUser, Analytics, AnalyticsRange, AuditEntry,
  BookingStatus, ConfigPatch, Overview, Page, RequestStatus, ReelStatus, SupportConversation, SupportMessage,
  SupportStatus, User, Verification,
} from './types';

export const liveApi = {
  // sign-in
  requestCode: (phone: string) => call<void>('requestCode', { body: { phone } }),
  verifyCode: (phone: string, code: string) => call<{ token: string; user: User }>('verifyCode', { body: { phone, code } }),
  me: () => call<User>('me'),
  logout: () => call<void>('logout'),

  overview: () => call<Overview>('overview'),

  verifications: (q: { status?: 'pending' | 'verified' | 'rejected'; city?: string }) => call<Page<Verification>>('verifications', { query: q }),
  approveVerification: (id: string) => call<void>('approveVerification', { params: { id } }),
  rejectVerification: (id: string, reason: string) => call<void>('rejectVerification', { params: { id }, body: { reason } }),

  reels: (q: { status: ReelStatus | 'published'; city?: string; cursor?: string }) => call<Page<AdminReel>>('reels', { query: q }),
  approveReel: (id: string) => call<void>('approveReel', { params: { id } }),
  rejectReel: (id: string, reason: string) => call<void>('rejectReel', { params: { id }, body: { reason } }),
  setReelHidden: (id: string, hidden: boolean) => call<AdminReel>('setReelHidden', { params: { id }, body: { hidden } }),

  users: (q: { q?: string; role?: 'traveller' | 'host'; needsIdCheck?: boolean; cursor?: string }) => call<Page<AdminUser>>('users', { query: q }),
  updateUser: (id: string, patch: { status: 'active' | 'suspended'; reason?: string }) => call<AdminUser>('updateUser', { params: { id }, body: patch }),
  requests: (q: { q?: string; status?: RequestStatus | 'no_offers'; cursor?: string }) => call<Page<AdminRequest>>('requests', { query: q }),
  bookings: (q: { q?: string; status?: BookingStatus; cursor?: string }) => call<Page<AdminBooking>>('bookings', { query: q }),

  support: (q: { q?: string; status?: SupportStatus }) => call<Page<SupportConversation>>('support', { query: q }),
  supportMessages: (id: string) => call<SupportMessage[]>('supportMessages', { params: { id } }),
  replySupport: (id: string, body: string) => call<SupportMessage>('replySupport', { params: { id }, body: { body } }),
  updateSupport: (id: string, patch: { status: SupportStatus }) => call<SupportConversation>('updateSupport', { params: { id }, body: patch }),

  analytics: (range: AnalyticsRange) => call<Analytics>('analytics', { query: { range } }),
  config: () => call<AdminConfig>('config'),
  updateConfig: (patch: ConfigPatch) => call<AdminConfig>('updateConfig', { body: patch }),
  audit: (q: { q?: string; actor?: 'admin' | 'system'; limit?: number; cursor?: string }) => call<Page<AuditEntry>>('audit', { query: q }),
};

export type AdminApi = typeof liveApi;

export const api: AdminApi = API_MODE === 'demo' ? demoApi : liveApi;
export { API_MODE };
export * from './types';
