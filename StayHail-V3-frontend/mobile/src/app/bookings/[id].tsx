import { Linking, Platform, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBooking } from '@/api/hooks';
import { dayLong, plural, rs } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Avatar, Bill, Button, Card, CardSkeleton, Divider, ErrorState, Icon, LinkText, Photo, Row, Screen, Status, Surface, TopBar, Txt, demoFor } from '@/ui';

/** T16 · Booking confirmed (with ?new=1) and booking details from Trips. */
export default function BookingScreen() {
  const { id, new: fresh } = useLocalSearchParams<{ id: string; new?: string }>();
  const insets = useSafeAreaInsets();
  const q = useBooking(id);
  const b = q.data;
  if (q.error) return <Screen top={<TopBar />}><ErrorState error={q.error} onRetry={q.refetch} /></Screen>;
  if (!b) return <Screen top={<TopBar />}><CardSkeleton lines={5} /></Screen>;
  const isNew = fresh === '1';
  const tel = b.host.phone.replace(/\s/g, '');
  const wa = `https://wa.me/${tel.replace(/^\+/, '')}`;

  return (
    <Screen
      edgeToEdge
      padded={false}
      footer={<Button label="Go to my trips" kind="secondary" block onPress={() => { router.dismissAll(); router.replace('/trips'); }} />}
    >
      <Photo uri={b.property.photos[0]?.url} demo={demoFor(b.property.id)} alt={b.property.name} rounded={0} tag="tr" tagOffset={insets.top + 12} shade="full" style={{ height: 250 + insets.top, justifyContent: 'flex-end', borderBottomLeftRadius: 28, borderBottomRightRadius: 28 }}>
        {!isNew ? <View style={{ position: 'absolute', top: insets.top + 8, left: 16 }}><Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' }}><Icon name="back" size={22} /></Pressable></View> : null}
        <View style={{ padding: 24 }}>
          {isNew ? <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}><Icon name="check" color={colors.forest} strokeWidth={2.4} /></View> : null}
          <Txt v="title" color="#FFFFFF">{isNew ? "You're booked." : b.property.name}</Txt>
          <Txt v="small" color="rgba(255,255,255,0.92)">{isNew ? `${b.property.name}, ` : ''}{dayLong(b.checkIn)} – {dayLong(b.checkOut)}</Txt>
        </View>
      </Photo>
      <View style={{ paddingHorizontal: 24, paddingTop: 20, gap: 14 }}>
        <Row>
          <View style={{ flex: 1 }}>
            <Txt v="caption">Booking reference</Txt>
            <Txt v="head" style={{ fontSize: 22, letterSpacing: 0.5 }} selectable>{b.reference}</Txt>
          </View>
          <Status label={b.status === 'upcoming' ? 'Confirmed' : b.status === 'completed' ? 'Completed' : 'Cancelled'} tone={b.status === 'cancelled' ? 'muted' : 'ok'} />
        </Row>
        {b.status !== 'cancelled' ? (
          <Surface style={{ padding: 16, gap: 12 }}>
            <Row gap={12}>
              <Avatar name={b.host.name} tone="sand" />
              <View style={{ flex: 1 }}><Txt v="caption">Your host</Txt><Txt weight="semibold">{b.host.name}</Txt><Txt v="small" color={colors.muted}>{b.host.phone}</Txt></View>
            </Row>
            <Row gap={8}>
              <Button label="Call" icon="phone" small style={{ flex: 1 }} onPress={() => Linking.openURL(`tel:${tel}`)} />
              <Button label="WhatsApp" kind="secondary" small style={{ flex: 1 }} onPress={() => Linking.openURL(wa)} />
            </Row>
          </Surface>
        ) : null}
        <Card style={{ paddingHorizontal: 16 }}>
          <View style={{ paddingVertical: 14 }}><Txt v="caption">Check-in</Txt><Txt>{dayLong(b.checkIn)}</Txt></View>
          <Divider />
          <View style={{ paddingVertical: 14 }}><Txt v="caption">Check-out</Txt><Txt>{dayLong(b.checkOut)}</Txt></View>
          <Divider />
          <View style={{ paddingVertical: 14 }}><Txt v="caption">Guests</Txt><Txt>{plural(b.guests, 'guest')}</Txt></View>
          {b.address ? (
            <>
              <Divider />
              <Row style={{ paddingVertical: 10 }}>
                <View style={{ flex: 1 }}><Txt v="caption">Address</Txt><Txt>{b.address}</Txt></View>
                <LinkText label="Map" onPress={() => Linking.openURL(Platform.select({ ios: `maps:0,0?q=${encodeURIComponent(b.address!)}`, default: `https://maps.google.com/?q=${encodeURIComponent(b.address!)}` })!)} />
              </Row>
            </>
          ) : null}
        </Card>
        <Bill rows={[[`${rs(b.total / b.nights)} × ${plural(b.nights, 'night')}`, rs(b.total)]]} totalLabel="Total, paid to your host" total={rs(b.total)} />
        <Txt v="caption">Pay your host directly, as you agree together. StayHail takes no fee.{b.cancellationPolicy ? ` Cancellation: ${b.cancellationPolicy}.` : ''}</Txt>
      </View>
    </Screen>
  );
}
