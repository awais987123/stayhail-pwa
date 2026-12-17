import { Linking, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useHostBooking } from '@/api/hooks';
import { dayLong, plural, rs } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Avatar, Bill, Button, Card, CardSkeleton, Divider, ErrorState, Icon, Row, Screen, Surface, TopBar, Txt } from '@/ui';

/** H10 · Offer accepted / booking details for the host. */
export default function HostBooking() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useHostBooking(id);
  if (q.error) return <Screen top={<TopBar />}><ErrorState error={q.error} onRetry={q.refetch} /></Screen>;
  const b = q.data;
  if (!b) return <Screen top={<TopBar />}><CardSkeleton lines={5} /></Screen>;
  const tel = b.traveller.phone.replace(/\s/g, '');
  const first = b.traveller.name.split(' ')[0];
  return (
    <Screen top={<TopBar />} footer={<Button label="Go to bookings" kind="secondary" block onPress={() => router.replace('/host/bookings')} />}>
      <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center' }}><Icon name="check" color={colors.forest} /></View>
      <Txt v="title" style={{ marginTop: 16 }} accessibilityRole="header">{b.status === 'upcoming' ? `${first} booked your place` : b.status === 'completed' ? 'Completed stay' : 'Cancelled booking'}</Txt>
      <Txt color={colors.muted} style={{ marginTop: 6 }}>{b.property.name} · {dayLong(b.checkIn)} – {dayLong(b.checkOut)}. Booking <Txt weight="semibold" color={colors.forest}>{b.reference}</Txt>.</Txt>
      {b.status !== 'cancelled' ? (
        <Surface style={{ marginTop: 18, padding: 16, gap: 12 }}>
          <Row gap={12}><Avatar name={b.traveller.name} tone="sand" /><View style={{ flex: 1 }}><Txt v="caption">Guest contact</Txt><Txt weight="semibold">{b.traveller.name}</Txt><Txt v="small" color={colors.muted}>{b.traveller.phone}</Txt></View></Row>
          <Row gap={8}>
            <Button label="Call" icon="phone" small style={{ flex: 1 }} onPress={() => Linking.openURL(`tel:${tel}`)} />
            <Button label="WhatsApp" kind="secondary" small style={{ flex: 1 }} onPress={() => Linking.openURL(`https://wa.me/${tel.replace(/^\+/, '')}`)} />
          </Row>
        </Surface>
      ) : null}
      <Card style={{ marginTop: 14, paddingHorizontal: 16 }}>
        <View style={{ paddingVertical: 14 }}><Txt v="caption">Stay</Txt><Txt>{dayLong(b.checkIn)} – {dayLong(b.checkOut)} · {plural(b.nights, 'night')}</Txt></View>
        <Divider />
        <View style={{ paddingVertical: 14 }}><Txt v="caption">Guests</Txt><Txt>{plural(b.guests, 'guest')}</Txt></View>
      </Card>
      <Txt v="section" style={{ marginTop: 20 }}>Price agreed</Txt>
      <View style={{ marginTop: 10 }}><Bill rows={[[`${rs(b.total / b.nights)} × ${plural(b.nights, 'night')}`, rs(b.total)]]} totalLabel={`${first} pays you`} total={rs(b.total)} /></View>
      <Txt v="caption" style={{ marginTop: 10 }}>Agree with {first} how and when they pay. StayHail takes no fee.</Txt>
    </Screen>
  );
}
