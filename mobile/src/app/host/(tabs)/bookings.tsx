import { View } from 'react-native';
import { router } from 'expo-router';
import { useHostBookings } from '@/api/hooks';
import type { Booking } from '@/api/types';
import { cancelledByText, statusLabel } from '@/features/BookingParts';
import { day, dayLong, money, plural, range } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { ActionPill, Avatar, Card, CardSkeleton, EmptyState, ErrorState, ListRow, Row, Screen, Status, Txt } from '@/ui';

/**
 * H11 · Host bookings: needing confirmation first, then in progress, past and cancelled.
 * Guest names and contact details are not part of the list; they appear on the
 * booking once it is confirmed.
 */
export default function HostBookings() {
  const q = useHostBookings();
  const list = q.data ?? [];
  const byDate = (a: Booking, b: Booking) => a.checkIn.localeCompare(b.checkIn);
  const toConfirm = list.filter((b) => b.status === 'awaiting_host').sort(byDate);
  const inProgress = list.filter((b) => b.status === 'awaiting_payment' || b.status === 'upcoming').sort(byDate);
  const past = list.filter((b) => b.status === 'completed');
  const cancelled = list.filter((b) => b.status === 'cancelled');
  return (
    <Screen refreshing={q.isRefetching} onRefresh={q.refetch}>
      <Txt v="title" style={{ marginTop: 16 }} accessibilityRole="header">Bookings</Txt>
      {q.isLoading ? <View style={{ marginTop: 16 }}><CardSkeleton /></View> : null}
      {q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : null}
      {q.data && list.length === 0 ? <EmptyState icon="bookings" title="No bookings yet" body="When a traveller accepts your offer, you confirm the booking here." /> : null}
      {[['Needs your confirmation', toConfirm], ['Upcoming', inProgress]].map(([title, l]) =>
        (l as Booking[]).length ? (
          <View key={title as string} style={{ gap: 12, marginTop: 20 }}>
            <Txt v="eyebrow">{title as string}</Txt>
            {(l as Booking[]).map((b) => <Active key={b.id} b={b} />)}
          </View>
        ) : null,
      )}
      {[['Past', past], ['Cancelled', cancelled]].map(([title, l]) =>
        (l as Booking[]).length ? (
          <View key={title as string} style={{ gap: 12, marginTop: 24 }}>
            <Txt v="eyebrow">{title as string}</Txt>
            <Card style={{ paddingHorizontal: 16 }}>
              {(l as Booking[]).map((b, i, arr) => (
                <ListRow key={b.id} left={<Avatar name={b.property.name} />} title={`${b.property.name} · ${plural(b.guests, 'guest')}`}
                  sub={`${day(b.checkIn)}–${day(b.checkOut)}${b.status === 'cancelled' ? ` · cancelled${b.cancelledBy ? ` by ${cancelledByText(b.cancelledBy, 'host')}` : ''}` : ' · completed'}`}
                  onPress={() => router.push(`/host/booking/${b.id}`)} last={i === arr.length - 1} />
              ))}
            </Card>
          </View>
        ) : null,
      )}
    </Screen>
  );
}

function Active({ b }: { b: Booking }) {
  return (
    <Card style={{ padding: 16 }} onPress={() => router.push(`/host/booking/${b.id}`)} accessibilityLabel={`Booking ${b.reference}`}>
      <Row gap={12}>
        <Avatar name={b.property.name} />
        <View style={{ flex: 1 }}>
          <Txt weight="semibold">{b.property.name} · {plural(b.guests, 'guest')}</Txt>
          <Txt v="caption">{range(b.checkIn, b.checkOut)} · arrives {dayLong(b.checkIn)}</Txt>
        </View>
      </Row>
      <Row style={{ marginTop: 12 }}>
        <View style={{ flex: 1 }}><Status label={statusLabel[b.status]} tone={b.status === 'upcoming' ? 'ok' : 'warn'} live={b.status === 'awaiting_host'} /></View>
        <Txt v="small" weight="semibold">{money(b.hostPayable ?? b.subtotal, b.currency)}</Txt>
      </Row>
      <Txt v="caption" color={colors.muted} style={{ marginTop: 4 }}>Your payout after StayHail’s commission</Txt>
      <Row style={{ marginTop: 12, justifyContent: 'flex-end' }}>
        <ActionPill label={b.status === 'awaiting_host' ? 'Review and confirm' : 'Details'} dark={b.status === 'awaiting_host'} />
      </Row>
    </Card>
  );
}
