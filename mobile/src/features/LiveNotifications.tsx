import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, AppState, Platform, Pressable, StyleSheet, View } from 'react-native';
import { usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient, type Query, type QueryClient } from '@tanstack/react-query';
import { fromNotification, type AppNotification } from '@/api';
import { qk } from '@/api/hooks';
import { startLive, type LiveMessage } from '@/api/live';
import { useAuth } from '@/auth/AuthProvider';
import { notificationIcon, useOpenNotification } from '@/lib/notifications';
import { colors, radius, shadow } from '@/theme/tokens';
import { Icon, ListIcon, Txt } from '@/ui';

/** Lists whose contents depend on offers, bookings and requests. */
const LIST_KEYS = [qk.bookings, qk.hostBookings, qk.myRequests, qk.hostRequests, qk.hostOffers];

/** Reload what a notification is about (the booking, offer or request screens showing it) and the lists. */
function refreshRelated(qc: QueryClient, ids: string[]) {
  if (ids.length) qc.invalidateQueries({ predicate: (q: Query) => q.queryKey.some((k) => typeof k === 'string' && ids.includes(k)) });
  for (const queryKey of LIST_KEYS) qc.invalidateQueries({ queryKey });
}

/**
 * Keeps the signed-in user's live notification stream open (src/api/live.ts) and applies what
 * arrives: badge and list update at once, the booking/offer/request screens reload, and a banner
 * appears on screen. Anything missed while disconnected is reloaded when the stream reconnects.
 */
export function LiveNotifications() {
  const { status, user } = useAuth();
  const qc = useQueryClient();
  const pathname = usePathname();
  const onList = useRef(false);
  const [banner, setBanner] = useState<AppNotification | null>(null);
  const hideBanner = useCallback(() => setBanner(null), []);

  useEffect(() => {
    onList.current = pathname === '/notifications';
  }, [pathname]);

  const userId = status === 'signedIn' ? user?.id : undefined;
  useEffect(() => {
    if (!userId) return;
    let first = true;
    const onMessage = (m: LiveMessage) => {
      if (m.event === 'ready') {
        qc.setQueryData(qk.unread, Number(m.data?.unread) || 0);
        qc.invalidateQueries({ queryKey: qk.notifications });
        // After a disconnection, screens may have missed updates: reload the ones on screen.
        if (!first) refreshRelated(qc, []);
        first = false;
      } else if (m.event === 'notification') {
        if (!m.data?.type) {
          qc.invalidateQueries({ queryKey: qk.notifications }); // oversized payload: id only
          return;
        }
        const n = fromNotification(m.data);
        qc.setQueryData<AppNotification[]>(qk.notifications, (list) => (list ? [n, ...list.filter((x) => x.id !== n.id)] : list));
        qc.setQueryData<number>(qk.unread, (c) => (c ?? 0) + 1);
        qc.invalidateQueries({ queryKey: qk.notifications }); // confirm against the server
        refreshRelated(qc, [n.data.booking_id, n.data.offer_id, n.data.request_id].filter((x): x is string => !!x));
        if (!onList.current) setBanner(n);
      } else if (m.event === 'read') {
        qc.invalidateQueries({ queryKey: qk.notifications }); // read on another device
      } else if (m.event === 'resync') {
        qc.invalidateQueries({ queryKey: qk.notifications });
        refreshRelated(qc, []);
      }
    };
    const live = startLive(onMessage);

    // Back online (web) or back in the foreground (phone): reconnect at once instead of waiting.
    const subs: (() => void)[] = [];
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const online = () => live.reconnectNow();
      window.addEventListener('online', online);
      subs.push(() => window.removeEventListener('online', online));
    } else {
      const sub = AppState.addEventListener('change', (s) => (s === 'active' ? live.restart() : s === 'background' ? live.pause() : undefined));
      subs.push(() => sub.remove());
    }
    return () => {
      live.stop();
      subs.forEach((u) => u());
      setBanner(null);
    };
  }, [userId, qc]);

  return banner ? <Banner key={banner.id} n={banner} onDone={hideBanner} /> : null;
}

/** On-screen banner for a notification that just arrived. Tap to open it; it hides after 6 s. */
function Banner({ n, onDone }: { n: AppNotification; onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const open = useOpenNotification();
  const [y] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.spring(y, { toValue: 1, useNativeDriver: true }).start();
    const t = setTimeout(() => Animated.timing(y, { toValue: 0, duration: 200, useNativeDriver: true }).start(onDone), 6000);
    return () => clearTimeout(t);
  }, [y, onDone]);

  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      style={[s.wrap, shadow.sheet, { top: insets.top + 12, opacity: y, transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [-20, 0] }) }] }]}
    >
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`New notification. ${n.title}. ${n.body.replace(/\.$/, '')}.`}
        onPress={() => {
          onDone();
          open(n);
        }}
        style={s.main}
      >
        <ListIcon name={notificationIcon(n.type)} />
        <View style={{ flex: 1, gap: 2 }}>
          <Txt weight="semibold" numberOfLines={1}>{n.title}</Txt>
          <Txt v="small" color={colors.charcoal} numberOfLines={2}>{n.body}</Txt>
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Dismiss notification" onPress={onDone} hitSlop={8} style={s.close}>
        <Icon name="close" size={18} color={colors.muted} />
      </Pressable>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: {
    position: 'absolute', left: 16, right: 16, zIndex: 110, flexDirection: 'row', alignItems: 'center',
    backgroundColor: colors.white, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line,
  },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  close: { padding: 14, alignSelf: 'stretch', justifyContent: 'center' },
});
