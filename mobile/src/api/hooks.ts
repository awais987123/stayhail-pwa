import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './index';
import { fallbackInterval } from './live';
import type { AppNotification, ID, NewOffer, NewStayRequest, Reel } from './types';

export const qk = {
  config: ['config'] as const,
  me: ['me'] as const,
  property: (id: ID) => ['property', id] as const,
  myRequests: ['requests'] as const,
  request: (id: ID) => ['request', id] as const,
  offers: (id: ID) => ['offers', id] as const,
  offer: (id: ID) => ['offer', id] as const,
  bookings: ['bookings'] as const,
  booking: (id: ID) => ['booking', id] as const,
  recent: ['recent'] as const,
  saved: ['saved'] as const,
  reels: (city: string | null) => ['reels', city] as const,
  hostProfile: ['host', 'profile'] as const,
  hostRequests: ['host', 'requests'] as const,
  hostRequest: (id: ID) => ['host', 'request', id] as const,
  hostOffers: ['host', 'offers'] as const,
  hostBookings: ['host', 'bookings'] as const,
  hostBooking: (id: ID) => ['host', 'booking', id] as const,
  hostProperties: ['host', 'properties'] as const,
  hostReels: ['host', 'reels'] as const,
  notifications: ['notifications'] as const,
  unread: ['notifications', 'unread'] as const,
};

/* ---------- shared ---------- */
export const usePublicConfig = () => useQuery({ queryKey: qk.config, queryFn: api.publicConfig, staleTime: 10 * 60_000 });
export const useProperty = (id: ID) => useQuery({ queryKey: qk.property(id), queryFn: () => api.property(id), enabled: !!id });

/* ---------- traveller ---------- */
export const useMyRequests = () => useQuery({ queryKey: qk.myRequests, queryFn: api.myRequests });
export const useRequest = (id: ID) =>
  useQuery({ queryKey: qk.request(id), queryFn: () => api.request(id), enabled: !!id, refetchInterval: () => fallbackInterval(20_000) });
export const useRequestOffers = (id: ID) =>
  useQuery({ queryKey: qk.offers(id), queryFn: () => api.requestOffers(id), enabled: !!id, refetchInterval: () => fallbackInterval(20_000) });
// While an offer can still change (the host may send a new price), keep it fresh.
export const useOffer = (id: ID) =>
  useQuery({ queryKey: qk.offer(id), queryFn: () => api.offer(id), enabled: !!id, refetchInterval: (q) => (q.state.data?.status === 'pending' ? fallbackInterval(20_000) : false) });
export const useMyBookings = () => useQuery({ queryKey: qk.bookings, queryFn: api.myBookings });
// While a booking waits on the other side (host confirmation, payment check) the screen shows a live
// status, so keep it fresh like the request screen does; settled bookings are not polled.
export const useBooking = (id: ID) =>
  useQuery({
    queryKey: qk.booking(id),
    queryFn: () => api.booking(id),
    enabled: !!id,
    refetchInterval: (q) => (q.state.data?.status === 'awaiting_host' || q.state.data?.status === 'awaiting_payment' ? fallbackInterval(20_000) : false),
  });
export const useRecentlyViewed = () => useQuery({ queryKey: qk.recent, queryFn: api.recentlyViewed, retry: false });
export const useSaved = () => useQuery({ queryKey: qk.saved, queryFn: api.saved });

export function useCreateRequest() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (r: NewStayRequest) => api.createRequest(r), onSuccess: () => qc.invalidateQueries({ queryKey: qk.myRequests }) });
}
export function useCloseRequest() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: ID) => api.closeRequest(id), onSuccess: (r) => { qc.invalidateQueries({ queryKey: qk.myRequests }); qc.setQueryData(qk.request(r.id), r); } });
}
export function useAcceptOffer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, expectedTotal }: { id: ID; expectedTotal?: number }) => api.acceptOffer(id, expectedTotal),
    onSuccess: () => { qc.invalidateQueries({ queryKey: qk.bookings }); qc.invalidateQueries({ queryKey: qk.myRequests }); },
    // The host changed the price meanwhile: load the new one so the screen shows it.
    onError: (e: any, v) => { if (e?.code === 'offer_changed') qc.invalidateQueries({ queryKey: qk.offer(v.id) }); },
  });
}

/* ---------- reels ---------- */
export const useReels = (city: string | null) =>
  useInfiniteQuery({
    queryKey: qk.reels(city),
    queryFn: ({ pageParam }) => api.reels({ cursor: pageParam, city }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });

/** Optimistic like/save that keeps every cached feed in step. */
export function useReelToggle(kind: 'like' | 'save') {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ reel, on }: { reel: Reel; on: boolean }) => (kind === 'like' ? api.likeReel(reel.id, on) : api.saveReel(reel.id, on)),
    onMutate: ({ reel, on }) => {
      qc.setQueriesData({ queryKey: ['reels'] }, (data: any) => {
        if (!data?.pages) return data;
        return {
          ...data,
          pages: data.pages.map((pg: any) => ({
            ...pg,
            items: pg.items.map((r: Reel) =>
              r.id !== reel.id ? r : kind === 'like' ? { ...r, liked: on, likeCount: r.likeCount + (on ? 1 : -1) } : { ...r, saved: on },
            ),
          })),
        };
      });
    },
    onError: () => qc.invalidateQueries({ queryKey: ['reels'] }),
    onSettled: () => kind === 'save' && qc.invalidateQueries({ queryKey: qk.saved }),
  });
}

/* ---------- host ---------- */
export const useHostProfile = () => useQuery({ queryKey: qk.hostProfile, queryFn: api.hostProfile, retry: false });
export const useHostRequests = () => useQuery({ queryKey: qk.hostRequests, queryFn: api.hostRequests, refetchInterval: () => fallbackInterval(30_000) });
export const useHostRequest = (id: ID) => useQuery({ queryKey: qk.hostRequest(id), queryFn: () => api.hostRequest(id), enabled: !!id });
export const useHostOffers = () => useQuery({ queryKey: qk.hostOffers, queryFn: api.hostOffers });
export const useHostBookings = () => useQuery({ queryKey: qk.hostBookings, queryFn: api.hostBookings });
// Like useBooking: the host waits on the traveller's payment and StayHail's check, so keep waiting states fresh.
export const useHostBooking = (id: ID) =>
  useQuery({
    queryKey: qk.hostBooking(id),
    queryFn: () => api.hostBooking(id),
    enabled: !!id,
    refetchInterval: (q) => (q.state.data?.status === 'awaiting_host' || q.state.data?.status === 'awaiting_payment' ? fallbackInterval(20_000) : false),
  });
export const useHostProperties = () => useQuery({ queryKey: qk.hostProperties, queryFn: api.hostProperties });
export const useHostReels = () => useQuery({ queryKey: qk.hostReels, queryFn: api.hostReels, refetchInterval: 30_000 });

export function useSendOffer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, offer }: { requestId: ID; offer: NewOffer }) => api.sendOffer(requestId, offer),
    onSuccess: () => { qc.invalidateQueries({ queryKey: qk.hostRequests }); qc.invalidateQueries({ queryKey: qk.hostOffers }); },
  });
}
export function useDeclineRequest() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: ID) => api.declineRequest(id), onSuccess: () => qc.invalidateQueries({ queryKey: qk.hostRequests }) });
}

/* ---------- booking lifecycle (backend workflow: host confirms → traveller pays → StayHail confirms) ---------- */
function useBookingAction<V>(fn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['booking'] });
      qc.invalidateQueries({ queryKey: qk.bookings });
      qc.invalidateQueries({ queryKey: ['host'] });
    },
  });
}
export const useHostConfirmBooking = () => useBookingAction((id: ID) => api.hostConfirmBooking(id));
export const useReportPayment = () => useBookingAction(({ id, reference }: { id: ID; reference: string }) => api.reportPayment(id, reference));
export const useCancelBooking = () => useBookingAction(({ id, reason }: { id: ID; reason: string | null }) => api.cancelBooking(id, reason));

export function useCounterOffer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, price, message }: { id: ID; price: number; message: string | null }) => api.counterOffer(id, price, message),
    onSuccess: (o) => {
      qc.setQueryData(qk.offer(o.id), o);
      qc.invalidateQueries({ queryKey: qk.offers(o.requestId) });
      qc.invalidateQueries({ queryKey: ['host'] });
    },
  });
}

/* ---------- notifications ----------
 * Kept fresh by the live stream (src/api/live.ts). Polling every 30 s takes over whenever the
 * stream is down; while it is up, polling drops to a 2-minute safety net. */
/** Unread badge on the Home bells. Polled, so new offers and booking changes show up without a reload. */
export const useUnreadNotifications = (enabled = true) =>
  useQuery({ queryKey: qk.unread, queryFn: api.unreadNotifications, enabled, refetchInterval: () => fallbackInterval(30_000) });

export const useNotifications = () => useQuery({ queryKey: qk.notifications, queryFn: api.notifications, refetchInterval: () => fallbackInterval(30_000) });

export function useMarkNotificationRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: ID) => api.markNotificationRead(id),
    onMutate: (id) => {
      // Show it as read straight away; the server is the source of truth on the next refetch.
      const wasUnread = qc.getQueryData<AppNotification[]>(qk.notifications)?.some((n) => n.id === id && !n.readAt);
      qc.setQueryData<AppNotification[]>(qk.notifications, (list) => list?.map((n) => (n.id === id && !n.readAt ? { ...n, readAt: new Date().toISOString() } : n)));
      if (wasUnread) qc.setQueryData<number>(qk.unread, (c) => (typeof c === 'number' ? Math.max(0, c - 1) : c));
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.notifications }),
  });
}

export function useMarkAllNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: api.markAllNotificationsRead, onSettled: () => qc.invalidateQueries({ queryKey: qk.notifications }) });
}
