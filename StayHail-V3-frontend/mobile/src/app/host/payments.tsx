import { View } from 'react-native';
import { router } from 'expo-router';
import { useHostBookings } from '@/api/hooks';
import { range, rs } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Card, Icon, ListRow, Row, Screen, Surface, Tag, TopBar, Txt } from '@/ui';

/** H13 · Fees and payments: StayHail is free. No wallet, no balance, no top-up. */
export default function Payments() {
  const bookings = useHostBookings();
  const agreed = (bookings.data ?? []).filter((b) => b.status === 'upcoming');
  return (
    <Screen top={<TopBar />}>
      <Txt v="title" accessibilityRole="header">Fees and payments</Txt>
      <Surface style={{ marginTop: 20, padding: 22, gap: 14 }}>
        <Txt v="head">StayHail is free for hosts</Txt>
        {['No fee to send offers', 'No fee when a traveller books you', 'No subscription and nothing to top up'].map((t) => (
          <Row key={t} gap={12}>
            <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={16} color={colors.forest} strokeWidth={2.2} /></View>
            <Txt color={colors.forest}>{t}</Txt>
          </Row>
        ))}
      </Surface>
      <Card style={{ marginTop: 14, padding: 18 }}>
        <Txt v="section">How guests pay you</Txt>
        <Txt style={{ marginTop: 8 }}>Guests pay you directly, in the way you agree together: cash at check-in, bank transfer or a mobile wallet. StayHail never holds or moves your money.</Txt>
      </Card>
      <Card style={{ marginTop: 14, padding: 18 }}>
        <Row><Txt v="section" style={{ flex: 1 }}>Payments in the app</Txt><Tag label="Not available yet" tone="line" /></Row>
        <Txt v="small" color={colors.muted} style={{ marginTop: 8 }}>There's no in-app payment, wallet or payout today. If that changes, you'll see it here first.</Txt>
      </Card>
      {agreed.length ? (
        <>
          <Txt v="head" style={{ marginTop: 28 }}>Agreed with guests</Txt>
          <Txt v="small" color={colors.muted} style={{ marginTop: 4 }}>From your confirmed bookings. For your records only.</Txt>
          <Card style={{ marginTop: 12, paddingHorizontal: 16 }}>
            {agreed.map((b, i) => (
              <ListRow key={b.id} title={`${b.traveller.name} · ${range(b.checkIn, b.checkOut)}`} sub={`${b.nights} nights · upcoming`} right={<Txt weight="semibold">{rs(b.total)}</Txt>} chevron={false} onPress={() => router.push(`/host/booking/${b.id}`)} last={i === agreed.length - 1} />
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
