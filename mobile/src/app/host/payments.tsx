import { View } from 'react-native';
import { router } from 'expo-router';
import { useHostBookings } from '@/api/hooks';
import { statusLabel } from '@/features/BookingParts';
import { money, range } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Card, CardSkeleton, ErrorState, Icon, ListRow, Row, Screen, Surface, Tag, TopBar, Txt } from '@/ui';

/**
 * H13 · Fees and payments, as the backend actually works:
 * travellers pay StayHail (total includes a service fee), StayHail confirms the
 * payment and pays the host out after deducting its commission. All amounts
 * shown are the backend's own figures for each booking.
 */
export default function Payments() {
  const bookings = useHostBookings();
  const list = (bookings.data ?? []).filter((b) => b.status !== 'cancelled');
  return (
    <Screen top={<TopBar />} refreshing={bookings.isRefetching} onRefresh={bookings.refetch}>
      <Txt v="title" accessibilityRole="header">Fees and payments</Txt>
      <Surface style={{ marginTop: 20, padding: 22, gap: 14 }}>
        <Txt v="head">How StayHail payments work</Txt>
        {[
          'Free to join, list your places, upload videos and send offers.',
          'The traveller pays StayHail. Their total includes a StayHail service fee on top of your price.',
          'After StayHail confirms the payment, your payout is your price minus StayHail’s commission.',
          'There is no wallet, balance or top-up.',
        ].map((t) => (
          <Row key={t} gap={12} align="flex-start">
            <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={16} color={colors.forest} strokeWidth={2.2} /></View>
            <Txt color={colors.forest} style={{ flex: 1 }}>{t}</Txt>
          </Row>
        ))}
        <Txt v="caption" color={colors.forest}>Each booking shows the exact commission and payout calculated by StayHail.</Txt>
      </Surface>
      <Txt v="head" style={{ marginTop: 28 }}>Your bookings</Txt>
      {bookings.isLoading ? <View style={{ marginTop: 12 }}><CardSkeleton /></View> : null}
      {bookings.error ? <ErrorState error={bookings.error} onRetry={bookings.refetch} /> : null}
      {bookings.data && !list.length ? <Txt v="small" color={colors.muted} style={{ marginTop: 6 }}>No bookings yet.</Txt> : null}
      {list.length ? (
        <Card style={{ marginTop: 12, paddingHorizontal: 16 }}>
          {list.map((b, i) => (
            <ListRow
              key={b.id}
              title={`${b.property.name} · ${range(b.checkIn, b.checkOut)}`}
              sub={statusLabel[b.status]}
              right={<View style={{ alignItems: 'flex-end' }}><Txt weight="semibold">{money(b.hostPayable ?? b.subtotal, b.currency)}</Txt><Tag label="payout" tone="line" /></View>}
              chevron={false}
              onPress={() => router.push(`/host/booking/${b.id}`)}
              last={i === list.length - 1}
            />
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}
