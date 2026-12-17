/**
 * Every API path the mobile app calls, in one place.
 *
 * Match these to your Fastify routes. Screens never build URLs themselves,
 * so changing a path here changes it everywhere.
 */
export const endpoints = {
  // auth (phone + one-time code)
  requestCode: { method: 'POST', path: '/auth/otp/request' }, // body { phone }
  verifyCode: { method: 'POST', path: '/auth/otp/verify' }, // body { phone, code } → { token, user }
  me: { method: 'GET', path: '/me' },
  updateMe: { method: 'PATCH', path: '/me' }, // body { name?, language? }
  logout: { method: 'POST', path: '/auth/logout' },

  // shared
  publicConfig: { method: 'GET', path: '/config/public' },
  property: { method: 'GET', path: '/properties/:id' },
  recordView: { method: 'POST', path: '/properties/:id/views' },

  // traveller
  createRequest: { method: 'POST', path: '/requests' },
  myRequests: { method: 'GET', path: '/requests' },
  request: { method: 'GET', path: '/requests/:id' },
  closeRequest: { method: 'POST', path: '/requests/:id/close' },
  requestOffers: { method: 'GET', path: '/requests/:id/offers' },
  offer: { method: 'GET', path: '/offers/:id' },
  acceptOffer: { method: 'POST', path: '/offers/:id/accept' },
  myBookings: { method: 'GET', path: '/bookings' },
  booking: { method: 'GET', path: '/bookings/:id' },
  recentlyViewed: { method: 'GET', path: '/me/recently-viewed' },
  saved: { method: 'GET', path: '/me/saved' },

  // reels
  reels: { method: 'GET', path: '/reels' }, // ?cursor=&city=
  likeReel: { method: 'POST', path: '/reels/:id/like' },
  unlikeReel: { method: 'DELETE', path: '/reels/:id/like' },
  saveReel: { method: 'POST', path: '/reels/:id/save' },
  unsaveReel: { method: 'DELETE', path: '/reels/:id/save' },

  // host
  becomeHost: { method: 'POST', path: '/host/profile' },
  hostProfile: { method: 'GET', path: '/host/profile' },
  updateHostProfile: { method: 'PATCH', path: '/host/profile' },
  submitVerification: { method: 'POST', path: '/host/verification' }, // multipart: front, back
  hostRequests: { method: 'GET', path: '/host/requests' },
  hostRequest: { method: 'GET', path: '/host/requests/:id' },
  sendOffer: { method: 'POST', path: '/host/requests/:id/offers' },
  declineRequest: { method: 'POST', path: '/host/requests/:id/decline' },
  hostOffers: { method: 'GET', path: '/host/offers' },
  updateOffer: { method: 'PATCH', path: '/host/offers/:id' },
  hostBookings: { method: 'GET', path: '/host/bookings' },
  hostBooking: { method: 'GET', path: '/host/bookings/:id' },
  hostProperties: { method: 'GET', path: '/host/properties' },
  createProperty: { method: 'POST', path: '/host/properties' },
  updateProperty: { method: 'PATCH', path: '/host/properties/:id' },
  uploadPropertyPhoto: { method: 'POST', path: '/host/properties/:id/photos' }, // multipart: photo
  hostReels: { method: 'GET', path: '/host/reels' },
  uploadReel: { method: 'POST', path: '/host/reels' }, // multipart: video, propertyId, caption
  deleteReel: { method: 'DELETE', path: '/host/reels/:id' },
} as const;

export type EndpointName = keyof typeof endpoints;
