import { Pressable, View } from 'react-native';
import { useMarkAllNotificationsRead, useNotifications } from '@/api/hooks';
import { ago } from '@/lib/format';
import { notificationIcon, notificationTarget, useOpenNotification } from '@/lib/notifications';
import { colors, radius } from '@/theme/tokens';
import { Card, CardSkeleton, EmptyState, ErrorState, LinkText, ListIcon, Row, Screen, TopBar, Txt, useToast } from '@/ui';

/**
 * Notifications for both roles, newest first. Written by the backend when offers and bookings
 * change; tapping one marks it read and opens the booking, offer or request it is about.
 */
export default function Notifications() {
  const list = useNotifications();
  const markAll = useMarkAllNotificationsRead();
  const toast = useToast();
  const items = list.data ?? [];
  const unread = items.filter((n) => !n.readAt).length;

  const open = useOpenNotification();

  return (
    <Screen
      top={
        <TopBar
          title="Notifications"
          right={unread ? (
            <LinkText
              label="Mark all read"
              onPress={() => markAll.mutate(undefined, { onError: (e) => toast(e instanceof Error ? e.message : 'That did not work. Please try again.', 'alert') })}
            />
          ) : null}
        />
      }
      refreshing={list.isRefetching}
      onRefresh={list.refetch}
    >
      <Txt v="title" accessibilityRole="header">Notifications</Txt>
      {list.data ? (
        <Txt v="small" color={colors.muted} style={{ marginTop: 6 }}>
          {unread ? `${unread} unread` : 'You are all caught up.'}
        </Txt>
      ) : null}

      {list.isLoading ? <View style={{ marginTop: 20, gap: 12 }}><CardSkeleton lines={2} /><CardSkeleton lines={2} /><CardSkeleton lines={2} /></View> : null}
      {list.error && !list.data ? <ErrorState error={list.error} onRetry={list.refetch} /> : null}
      {list.data && !items.length ? (
        <EmptyState
          icon="bell"
          title="No notifications yet"
          body="New offers, price changes and booking updates will appear here."
        />
      ) : null}

      {items.length ? (
        <View style={{ marginTop: 20, gap: 10 }}>
          {items.map((n) => {
            const target = notificationTarget(n);
            return (
              <Pressable
                key={n.id}
                accessibilityRole={target ? 'link' : 'text'}
                accessibilityLabel={`${n.readAt ? '' : 'Unread. '}${n.title}. ${n.body.replace(/\.$/, '')}. ${ago(n.createdAt)}`}
                onPress={() => open(n)}
                style={({ pressed }) => [pressed ? { opacity: 0.85 } : null]}
              >
                <Card style={{ padding: 16, backgroundColor: n.readAt ? colors.white : colors.pale, borderRadius: radius.lg }}>
                  <Row gap={12} align="flex-start">
                    <ListIcon name={notificationIcon(n.type)} tone={n.readAt ? 'pale' : 'white'} />
                    <View style={{ flex: 1, gap: 4 }}>
                      <Row gap={8}>
                        <Txt weight={n.readAt ? 'medium' : 'semibold'} style={{ flex: 1 }}>{n.title}</Txt>
                        {n.readAt ? null : <View accessibilityElementsHidden importantForAccessibility="no" style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: colors.sage }} />}
                      </Row>
                      <Txt v="small" color={colors.charcoal}>{n.body}</Txt>
                      <Txt v="caption" color={colors.muted}>{ago(n.createdAt)}</Txt>
                    </View>
                  </Row>
                </Card>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </Screen>
  );
}
