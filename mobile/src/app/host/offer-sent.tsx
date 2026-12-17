import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useHostRequest } from '@/api/hooks';
import { guestsLine, plural, range, rs } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Bill, Button, Card, Icon, Row, Screen, Txt } from '@/ui';

/** H08 · Your offer is on its way. */
export default function OfferSent() {
  const { requestId, total, fees, price, nights, policy } = useLocalSearchParams<{ id: string; requestId: string; total: string; fees?: string; price: string; nights: string; policy?: string }>();
  const req = useHostRequest(requestId);
  const r = req.data;
  const n = Number(nights);
  const steps = [
    { title: 'Offer sent', sub: 'Just now', state: 'done' },
    { title: 'Waiting for the traveller', sub: 'They can see your offer now.', state: 'now' },
    { title: "Traveller's decision", sub: "They may pick another place. If they accept, you confirm the booking; their contact details are shared once StayHail confirms their payment.", state: 'next' },
  ] as const;
  return (
    <Screen footer={<><Button label="Done" block onPress={() => router.replace('/host')} /><Button label="See my offers" kind="ghost" block onPress={() => router.replace('/host/requests')} /></>}>
      <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center', marginTop: 24 }}>
        <Icon name="send" color={colors.forest} />
      </View>
      <Txt v="title" style={{ marginTop: 16 }} accessibilityRole="header">Your offer is on its way</Txt>
      <Txt color={colors.muted} style={{ marginTop: 8 }}>Its status updates in My offers when the traveller decides.</Txt>
      <Card style={{ marginTop: 20, padding: 18 }}>
        {r ? <Txt weight="semibold">{r.city} · {range(r.checkIn, r.checkOut)}</Txt> : null}
        {r ? <Txt v="small" color={colors.muted}>{guestsLine(r)}{policy ? ` · ${policy.toLowerCase()} (your policy)` : ''}</Txt> : null}
        {Number.isFinite(Number(total)) && Number.isFinite(n) && n > 0 ? <View style={{ marginTop: 12 }}><Bill rows={[[`${rs(Number(price))} × ${plural(n, 'night')}`, rs(Number(price) * n)], ...(Number(fees) ? [['StayHail service fee (paid by traveller)', rs(Number(fees))] as [string, string]] : [])]} totalLabel="Traveller's total" total={rs(Number(total))} /></View> : <Txt v="small" color={colors.muted}>Your offer is in My offers.</Txt>}
      </Card>
      <Txt v="section" style={{ marginTop: 24 }}>What happens now</Txt>
      <View style={{ marginTop: 12 }}>
        {steps.map((s, i) => (
          <Row key={s.title} gap={14} align="flex-start">
            <View style={{ alignItems: 'center' }}>
              <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: s.state === 'next' ? colors.lineStrong : colors.sage, backgroundColor: s.state === 'done' ? colors.sage : colors.white, alignItems: 'center', justifyContent: 'center' }}>
                {s.state === 'done' ? <Icon name="check" size={13} color="#FFFFFF" strokeWidth={2.6} /> : s.state === 'now' ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.sage }} /> : null}
              </View>
              {i < steps.length - 1 ? <View style={{ width: 2, height: 36, backgroundColor: colors.line }} /> : null}
            </View>
            <View style={{ flex: 1, paddingBottom: 12 }}><Txt weight="semibold">{s.title}</Txt><Txt v="small" color={colors.muted}>{s.sub}</Txt></View>
          </Row>
        ))}
      </View>
    </Screen>
  );
}
