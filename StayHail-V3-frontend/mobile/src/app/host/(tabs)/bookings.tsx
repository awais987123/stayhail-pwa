import { Linking, View } from 'react-native';
import { router } from 'expo-router';
import { useHostBookings } from '@/api/hooks';
import type { Booking } from '@/api/types';
import { day, dayLong, plural, range, rs } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Avatar, Button, Card, CardSkeleton, EmptyState, ErrorState, ListRow, Row, Screen, Txt } from '@/ui';

/** H11 · Host bookings: upcoming with guest contact, then past and cancelled. */
export default function HostBookings() {
  const q = useHostBookings();
  const list = q.data ?? [];
  const upcoming = list.filter((b) => b.status === 'upcoming').sort((a, b) => a.checkIn.localeCompare(b.checkIn));
  const past = list.filter((b) => b.status === 'completed');
  const cancelled = list.filter((b) => b.status === 'cancelled');
  return (
    <Screen refreshing={q.isRefetching} onRefresh={q.refetch}>
      <Txt v="title" style={{ marginTop: 16 }} accessibilityRole="header">Bookings</Txt>
      {q.isLoading ? <View style={{ marginTop: 16 }}><CardSkeleton /></View> : null}
      {q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : null}
      {q.data && list.length === 0 ? <EmptyState icon="bookings" title="No bookings yet" body="When a traveller accepts your offer, the booking and their contact details appear here." /> : null}
      {upcoming.length ? (
        <View style={{ gap: 12, marginTop: 20 }}>
          <Txt v="eyebrow">Upcoming</Txt>
          {upcoming.map((b) => <Upcoming key={b.id} b={b} />)}
        </View>
      ) : null}
      {[['Past', past], ['Cancelled', cancelled]].map(([title, l]) =>
        (l as Booking[]).length ? (
          <View key={title as string} style={{ gap: 12, marginTop: 24 }}>
            <Txt v="eyebrow">{title as string}</Txt>
            <Card style={{ paddingHorizontal: 16 }}>
              {(l as Booking[]).map((b, i, arr) => (
                <ListRow key={b.id} left={<Avatar name={b.traveller.name} />} title={`${b.traveller.name} · ${plural(b.guests, 'guest')}`}
                  sub={`${day(b.checkIn)}–${day(b.checkOut)}${b.status === 'cancelled' ? ` · cancelled by the ${b.cancelledBy ?? 'guest'}` : ' · completed'}`}
                  onPress={() => router.push(`/host/booking/${b.id}`)} last={i === arr.length - 1} />
              ))}
            </Card>
          </View>
        ) : null,
      )}
    </Screen>
  );
}

function Upcoming({ b }: { b: Booking }) {
  const tel = b.traveller.phone.replace(/\s/g, '');
  return (
    <Card style={{ padding: 16 }} onPress={() => router.push(`/host/booking/${b.id}`)} accessibilityLabel={`Booking for ${b.traveller.name}`}>
      <Row gap={12}>
        <Avatar name={b.traveller.name} />
        <View style={{ flex: 1 }}>
          <Txt weight="semibold">{b.traveller.name} · {plural(b.guests, 'guest')}</Txt>
          <Txt v="caption">{range(b.checkIn, b.checkOut)} · arrives {dayLong(b.checkIn)}</Txt>
        </View>
      </Row>
      <Row style={{ marginTop: 12 }}>
        <Txt v="small" color={colors.muted} style={{ flex: 1 }}>{rs(b.total / b.nights)} × {plural(b.nights, 'night')}</Txt>
        <Txt v="small" weight="semibold">{rs(b.total)}</Txt>
      </Row>
      <Row gap={8} style={{ marginTop: 12 }}>
        <Button label="WhatsApp" small style={{ flex: 1 }} onPress={() => Linking.openURL(`https://wa.me/${tel.replace(/^\+/, '')}`)} />
        <Button label="Details" kind="secondary" small onPress={() => router.push(`/host/booking/${b.id}`)} />
      </Row>
    </Card>
  );
}
