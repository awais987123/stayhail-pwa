import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useHostRequest } from '@/api/hooks';
import { ago, dayLong, plural, rs, kindsLine } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Button, Card, CardSkeleton, Divider, ErrorState, ListIcon, Notice, Row, Screen, Surface, TopBar, Txt, type IconName } from '@/ui';

/** H06 · An incoming request, read before making an offer. */
export default function HostRequest() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useHostRequest(id);
  if (q.error) return <Screen top={<TopBar />}><ErrorState error={q.error} onRetry={q.refetch} /></Screen>;
  const r = q.data;
  if (!r) return <Screen top={<TopBar />}><CardSkeleton lines={5} /></Screen>;
  const rows: { icon: IconName; label: string; value: string; sub?: string }[] = [
    { icon: 'calendar', label: 'Dates', value: `${dayLong(r.checkIn)} – ${dayLong(r.checkOut)}`, sub: plural(r.nights, 'night') },
    { icon: 'guests', label: 'Guests', value: `${r.adults + r.children + r.infants}${r.family ? ', one family' : ''}`, sub: `${plural(r.adults, 'adult')}${r.children ? `, ${plural(r.children, 'child', 'children')}` : ''}` },
    { icon: 'sliders', label: 'Looking for', value: kindsLine(r.kinds, false), sub: r.preferences.join(', ') || undefined },
  ];
  return (
    <Screen
      top={<TopBar right={<Txt v="small" color={colors.muted}>Received {ago(r.createdAt)}</Txt>} />}
      footer={
        r.myOfferId ? (
          <Button label="You've sent an offer" kind="secondary" block disabled />
        ) : (
          <>
            <Button label="Make an offer" block onPress={() => router.push(`/host/request/${r.id}/offer`)} />
          </>
        )
      }
    >
      <Txt v="eyebrow">New request{r.travellerFirstName ? ` · from ${r.travellerFirstName}` : ''}</Txt>
      <Txt v="title" style={{ marginTop: 6 }} accessibilityRole="header">A traveller is looking for a stay in {r.city}.</Txt>
      <Card style={{ marginTop: 18, paddingHorizontal: 16 }}>
        {rows.map((row, i) => (
          <View key={row.label}>
            <Row gap={14} align="flex-start" style={{ paddingVertical: 14 }}>
              <ListIcon name={row.icon} />
              <View style={{ flex: 1 }}><Txt v="caption">{row.label}</Txt><Txt weight="semibold">{row.value}</Txt>{row.sub ? <Txt v="caption">{row.sub}</Txt> : null}</View>
            </Row>
            {i < rows.length - 1 ? <Divider /> : null}
          </View>
        ))}
      </Card>
      {r.note ? <Card style={{ marginTop: 12, padding: 16 }}><Txt v="caption">Their note</Txt><Txt>“{r.note}”</Txt></Card> : null}
      <Surface style={{ marginTop: 12, padding: 18 }}>
        <Txt v="small" color={colors.forest}>Their budget</Txt>
        <Txt style={{ marginTop: 4 }}><Txt v="price">{rs(r.budgetPerNight)}</Txt><Txt v="small" color={colors.forest}> a night · {rs(r.budgetPerNight * r.nights)} for {plural(r.nights, 'night')}</Txt></Txt>
        <Txt v="small" color={colors.forest} style={{ marginTop: 8 }}>You can offer any price. The traveller sees your price plus StayHail’s service fee.</Txt>
      </Surface>
      <View style={{ marginTop: 12 }}>
        <Notice icon="check"><Txt v="small" weight="semibold" color={colors.forest}>Sending an offer is free</Txt><Txt v="small" color={colors.forest}>If you are booked, StayHail deducts its commission from your payout. The traveller’s total includes a StayHail service fee.</Txt></Notice>
      </View>
    </Screen>
  );
}
