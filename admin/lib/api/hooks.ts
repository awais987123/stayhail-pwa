'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './index';
import type { AdminRequest, AnalyticsRange, BookingStatus, ConfigPatch, SupportStatus } from './types';

export type ReelTab = 'pending_review' | 'processing' | 'failed' | 'approved' | 'rejected' | 'archived';

export const qk = {
  overview: ['overview'] as const,
  verifications: (status: string, city?: string) => ['verifications', status, city ?? ''] as const,
  reels: (status: string, city?: string) => ['reels', status, city ?? ''] as const,
  users: (q: string, filter: string) => ['users', q, filter] as const,
  requests: (q: string, status: string) => ['requests', q, status] as const,
  bookings: (q: string, status: string) => ['bookings', q, status] as const,
  support: (q: string, status: string) => ['support', q, status] as const,
  analytics: (range: string) => ['analytics', range] as const,
  config: ['config'] as const,
  audit: (q: string, actor: string, limit?: number) => ['audit', q, actor, limit ?? 0] as const,
};

export const useOverview = (enabled = true) => useQuery({ queryKey: qk.overview, queryFn: api.overview, refetchInterval: 60_000, enabled });

export const useVerifications = (status: 'pending' | 'verified' | 'rejected', city?: string) =>
  useQuery({ queryKey: qk.verifications(status, city), queryFn: () => api.verifications({ status, city }) });

export const useDocumentUrl = (path: string | null) =>
  useQuery({ queryKey: ['doc-url', path ?? ''], queryFn: () => api.documentUrl(path!), enabled: !!path, staleTime: 5 * 60_000 });

export const useReels = (status: ReelTab, city?: string) =>
  useQuery({ queryKey: qk.reels(status, city), queryFn: () => api.reels({ status, city }), refetchInterval: status === 'pending_review' || status === 'processing' ? 30_000 : false });

export const useReelStorage = () => useQuery({ queryKey: ['reel-storage'], queryFn: api.reelStorage });

export const useUsers = (q: string, filter: 'all' | 'traveller' | 'host' | 'idcheck') =>
  useQuery({
    queryKey: qk.users(q, filter),
    queryFn: () => api.users({ q: q || undefined, role: filter === 'traveller' || filter === 'host' ? filter : undefined, needsIdCheck: filter === 'idcheck' || undefined }),
  });

export const useRequests = (q: string, status: AdminRequest['status'] | 'no_offers' | '') =>
  useQuery({ queryKey: qk.requests(q, status), queryFn: () => api.requests({ q: q || undefined, status: status || undefined }) });

export const useBookings = (q: string, status: BookingStatus | 'payment_reported' | '') =>
  useQuery({ queryKey: qk.bookings(q, status), queryFn: () => api.bookings({ q: q || undefined, status: status || undefined }) });

export const useSupport = (q: string, status: SupportStatus | '') =>
  useQuery({ queryKey: qk.support(q, status), queryFn: () => api.support({ q: q || undefined, status: status || undefined }) });

export const useAnalytics = (range: AnalyticsRange) => useQuery({ queryKey: qk.analytics(range), queryFn: () => api.analytics(range) });

export const useConfig = () => useQuery({ queryKey: qk.config, queryFn: api.config });

export const useAudit = (q: string, actor: 'admin' | 'system' | '', limit?: number) =>
  useQuery({ queryKey: qk.audit(q, actor, limit), queryFn: () => api.audit({ q: q || undefined, actor: actor || undefined, limit }) });

/** Runs an admin action, then refreshes the lists it can change. */
export function useAdminAction<A extends unknown[], R>(fn: (...args: A) => Promise<R>, refresh: string[]) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: A) => fn(...args),
    onSuccess: () => {
      for (const key of [...refresh, 'overview', 'audit']) qc.invalidateQueries({ queryKey: [key] });
    },
  });
}

export const useSaveConfig = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: ConfigPatch) => api.updateConfig(patch),
    onSuccess: (data) => {
      qc.setQueryData(qk.config, data);
      qc.invalidateQueries({ queryKey: ['audit'] });
    },
  });
};
