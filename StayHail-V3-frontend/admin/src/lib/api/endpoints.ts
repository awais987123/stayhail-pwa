/**
 * Every API route the admin dashboard calls, in one place.
 *
 * Paths are relative to NEXT_PUBLIC_API_URL. If a route in your Fastify API has
 * another path or method, change it here; nothing else needs to move.
 * `:name` segments are filled from `params`.
 */
export const endpoints = {
  // sign-in (shared with the mobile apps)
  requestCode: { method: 'POST', path: '/auth/otp/request' },
  verifyCode: { method: 'POST', path: '/auth/otp/verify' },
  me: { method: 'GET', path: '/me' },
  logout: { method: 'POST', path: '/auth/logout' },

  // overview
  overview: { method: 'GET', path: '/admin/overview' },

  // host ID verification
  verifications: { method: 'GET', path: '/admin/verifications' },
  approveVerification: { method: 'POST', path: '/admin/verifications/:id/approve' },
  rejectVerification: { method: 'POST', path: '/admin/verifications/:id/reject' },

  // reels moderation
  reels: { method: 'GET', path: '/admin/reels' },
  approveReel: { method: 'POST', path: '/admin/reels/:id/approve' },
  rejectReel: { method: 'POST', path: '/admin/reels/:id/reject' },
  setReelHidden: { method: 'PATCH', path: '/admin/reels/:id' },

  // marketplace & people
  users: { method: 'GET', path: '/admin/users' },
  updateUser: { method: 'PATCH', path: '/admin/users/:id' },
  requests: { method: 'GET', path: '/admin/requests' },
  bookings: { method: 'GET', path: '/admin/bookings' },

  // support
  support: { method: 'GET', path: '/admin/support' },
  supportMessages: { method: 'GET', path: '/admin/support/:id/messages' },
  replySupport: { method: 'POST', path: '/admin/support/:id/messages' },
  updateSupport: { method: 'PATCH', path: '/admin/support/:id' },

  // system
  analytics: { method: 'GET', path: '/admin/analytics' },
  config: { method: 'GET', path: '/admin/config' },
  updateConfig: { method: 'PATCH', path: '/admin/config' },
  audit: { method: 'GET', path: '/admin/audit' },
} as const;

export type EndpointName = keyof typeof endpoints;
