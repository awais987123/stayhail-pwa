import { router } from 'expo-router';
import type { AppNotification } from '@/api';
import { useMarkNotificationRead } from '@/api/hooks';
import { useAuth } from '@/auth/AuthProvider';

export type NotificationTarget = { href: string; mode: 'traveller' | 'host' } | null;

const HOST_TYPES = new Set(['request_matched', 'offer_countered_by_traveller', 'offer_accepted', 'payment_confirmed', 'offer_declined', 'offer_not_chosen']);

/**
 * Where a notification leads, and which side of the app it belongs to. The backend puts the
 * record ids and the audience in `data`; older rows without an audience are inferred from the type.
 */
export function notificationTarget(n: AppNotification): NotificationTarget {
  const d = n.data ?? {};
  const mode = d.audience ?? (HOST_TYPES.has(n.type) ? 'host' : 'traveller');
  if (mode === 'host') {
    if (d.booking_id) return { href: `/host/booking/${d.booking_id}`, mode };
    if (d.request_id) return { href: `/host/request/${d.request_id}`, mode };
    return null;
  }
  if (d.booking_id) return { href: `/bookings/${d.booking_id}`, mode };
  if (d.offer_id) return { href: `/offers/${d.offer_id}`, mode };
  if (d.request_id) return { href: `/requests/${d.request_id}`, mode };
  return null;
}

/** Icon for the list row. */
export function notificationIcon(type: string) {
  if (type.startsWith('payment')) return 'shield' as const;
  if (type === 'booking_cancelled' || type === 'offer_withdrawn' || type.startsWith('offer_declined') || type === 'offer_not_chosen') return 'close' as const;
  if (type.startsWith('booking') || type === 'offer_accepted') return 'calendar' as const;
  if (type === 'request_matched') return 'pin' as const;
  return 'message' as const;
}

/** Opening a notification (list row or on-screen banner): mark it read, switch side if needed, go to it. */
export function useOpenNotification() {
  const markRead = useMarkNotificationRead();
  const { mode, setMode } = useAuth();
  return (n: AppNotification) => {
    if (!n.readAt) markRead.mutate(n.id);
    const target = notificationTarget(n);
    if (!target) return;
    if (target.mode !== mode) setMode(target.mode);
    router.push(target.href as never);
  };
}
