import { API_MODE, call } from './client';
import { demoApi } from './demo/demoApi';
import type {
  Booking, City, HostOffer, HostProfile, HostRequest, ID, NewOffer, NewProperty, NewStayRequest, Offer, Page,
  Property, PublicConfig, Reel, ReelUpload, SavedStay, StayRequest, User, ViewedStay,
} from './types';

export * from './types';
export { API_MODE, API_URL, tokenStore } from './client';

function fileField(form: FormData, field: string, file: { uri: string; name: string; mimeType: string }) {
  // React Native's FormData accepts { uri, name, type }; on web the uri is a blob URL.
  form.append(field, { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
}

export const liveApi = {
  // auth
  requestCode: (phone: string) => call<void>('requestCode', { body: { phone } }),
  verifyCode: (phone: string, code: string) => call<{ token: string; user: User }>('verifyCode', { body: { phone, code } }),
  me: () => call<User>('me'),
  updateMe: (patch: Partial<Pick<User, 'name' | 'language'>>) => call<User>('updateMe', { body: patch }),
  logout: () => call<void>('logout'),

  // shared
  publicConfig: () => call<PublicConfig>('publicConfig'),
  property: (id: ID) => call<Property>('property', { params: { id } }),
  recordView: (id: ID) => call<void>('recordView', { params: { id } }),

  // traveller
  createRequest: (r: NewStayRequest) => call<StayRequest>('createRequest', { body: r }),
  myRequests: () => call<StayRequest[]>('myRequests'),
  request: (id: ID) => call<StayRequest>('request', { params: { id } }),
  closeRequest: (id: ID) => call<StayRequest>('closeRequest', { params: { id } }),
  requestOffers: (id: ID) => call<Offer[]>('requestOffers', { params: { id } }),
  offer: (id: ID) => call<Offer>('offer', { params: { id } }),
  acceptOffer: (id: ID) => call<Booking>('acceptOffer', { params: { id } }),
  myBookings: () => call<Booking[]>('myBookings'),
  booking: (id: ID) => call<Booking>('booking', { params: { id } }),
  recentlyViewed: () => call<ViewedStay[]>('recentlyViewed'),
  saved: () => call<SavedStay[]>('saved'),

  // reels
  reels: (q: { cursor?: string | null; city?: string | null }) => call<Page<Reel>>('reels', { query: q }),
  likeReel: (id: ID, on: boolean) => call<void>(on ? 'likeReel' : 'unlikeReel', { params: { id } }),
  saveReel: (id: ID, on: boolean) => call<void>(on ? 'saveReel' : 'unsaveReel', { params: { id } }),

  // host
  becomeHost: (p: { name: string }) => call<HostProfile>('becomeHost', { body: p }),
  hostProfile: () => call<HostProfile>('hostProfile'),
  updateHostProfile: (p: Partial<HostProfile>) => call<HostProfile>('updateHostProfile', { body: p }),
  submitVerification: (front: ReelUpload['file'], back: ReelUpload['file']) => {
    const form = new FormData();
    fileField(form, 'front', front);
    fileField(form, 'back', back);
    return call<HostProfile>('submitVerification', { form });
  },
  hostRequests: () => call<HostRequest[]>('hostRequests'),
  hostRequest: (id: ID) => call<HostRequest>('hostRequest', { params: { id } }),
  sendOffer: (requestId: ID, o: NewOffer) => call<HostOffer>('sendOffer', { params: { id: requestId }, body: o }),
  declineRequest: (requestId: ID) => call<void>('declineRequest', { params: { id: requestId } }),
  hostOffers: () => call<HostOffer[]>('hostOffers'),
  updateOffer: (id: ID, patch: Partial<NewOffer>) => call<HostOffer>('updateOffer', { params: { id }, body: patch }),
  hostBookings: () => call<Booking[]>('hostBookings'),
  hostBooking: (id: ID) => call<Booking>('hostBooking', { params: { id } }),
  hostProperties: () => call<Property[]>('hostProperties'),
  createProperty: (p: NewProperty) => call<Property>('createProperty', { body: p }),
  updateProperty: (id: ID, patch: Partial<NewProperty> & { startingPricePerNight?: number | null; listed?: boolean; houseRules?: string | null }) =>
    call<Property>('updateProperty', { params: { id }, body: patch }),
  uploadPropertyPhoto: (id: ID, file: ReelUpload['file']) => {
    const form = new FormData();
    fileField(form, 'photo', file);
    return call<Property>('uploadPropertyPhoto', { params: { id }, form });
  },
  hostReels: () => call<Reel[]>('hostReels'),
  uploadReel: (u: ReelUpload) => {
    const form = new FormData();
    form.append('propertyId', u.propertyId);
    form.append('caption', u.caption);
    fileField(form, 'video', u.file);
    return call<Reel>('uploadReel', { form });
  },
  deleteReel: (id: ID) => call<void>('deleteReel', { params: { id } }),
};

export type StayHailApi = typeof liveApi;

export const api: StayHailApi = API_MODE === 'demo' ? demoApi : liveApi;

export type { City };
