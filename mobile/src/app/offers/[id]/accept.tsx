import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useAcceptOffer, useOffer, useRequest } from '@/api/hooks';
import { dayLong, guestsLine, plural, rs, where } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Bill, Button, Card, CardSkeleton, Divider, ListIcon, Notice, Photo, Row, Screen, TopBar, Txt, demoFor, type IconName } from '@/ui';

/** T15 · Accept this offer? */
export default function Accept() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const offer = useOffer(id);
  const req = useRequest(offer.data?.requestId ?? '');
  const accept = useAcceptOffer();
  const o = offer.data;
  const r = req.data;
  if (!o || !r) return <Screen top={<TopBar />}><CardSkeleton lines={5} /></Screen>;
  const first = o.property.host.name.split(' ')[0];

  const go = async () => {
    try {
      const b = await accept.mutateAsync({ id: o.id, expectedTotal: o.total });
      router.dismissAll();
      router.replace({ pathname: '/bookings/[id]', params: { id: b.id, new: '1' } });
    } catch { /* shown below */ }
  };

  const after: { icon: IconName; text: string }[] = [
    { icon: 'clock', text: `${first} confirms the booking. Until then nothing is final.` },
    { icon: 'info', text: `After ${first} confirms, you pay StayHail and report your payment reference. StayHail then confirms it.` },
    { icon: 'phone', text: `${first}'s phone number and the address are shared only once the booking is confirmed.` },
    { icon: 'close', text: 'Your other offers close, and those hosts are told.' },
  ];

  return (
    <Screen
      top={<TopBar />}
      footer={
        <>
          <Button label={`Accept for ${rs(o.total)}`} block loading={accept.isPending} loadingLabel="Accepting offer" onPress={go} />
          <Button label="Back to all offers" kind="ghost" block onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        </>
      }
    >
      <Txt v="title" accessibilityRole="header">Accept this offer?</Txt>
      <Card style={{ marginTop: 18, padding: 18 }}>
        <Row gap={14}>
          <Photo uri={o.property.photos[0]?.url} demo={demoFor(o.property.id)} alt={o.property.name} tag="none" rounded={12} style={{ width: 64, height: 64 }} />
          <View style={{ flex: 1 }}>
            <Txt weight="semibold">{o.property.name}</Txt>
            <Txt v="small" color={colors.muted}>{where(o.property)} · {o.property.host.name}</Txt>
          </View>
        </Row>
        <Divider style={{ marginVertical: 14 }} />
        <Txt v="caption">Dates</Txt>
        <Txt>{dayLong(r.checkIn)} – {dayLong(r.checkOut)} · {plural(o.nights, 'night')}</Txt>
        <Divider style={{ marginVertical: 14 }} />
        <Txt v="caption">Guests</Txt>
        <Txt>{guestsLine(r)}</Txt>
        {o.cancellationPolicy ? (
          <>
            <Divider style={{ marginVertical: 14 }} />
            <Txt v="caption">Cancellation (host’s policy)</Txt>
            <Txt>{o.cancellationPolicy}</Txt>
          </>
        ) : null}
      </Card>
      <View style={{ marginTop: 14 }}>
        <Bill rows={[[`${rs(o.pricePerNight)} × ${plural(o.nights, 'night')}`, rs(o.subtotal)], ...(o.fees ? [['StayHail service fee', rs(o.fees)] as [string, string]] : [])]} totalLabel="Total for your stay" total={rs(o.total)} tone="sand" />
      </View>
      <Txt v="section" style={{ marginTop: 24 }}>When you accept</Txt>
      <View style={{ gap: 12, marginTop: 12 }}>
        {after.map((a) => (
          <Row key={a.text} gap={12} align="flex-start"><ListIcon name={a.icon} /><Txt style={{ flex: 1, paddingTop: 8 }}>{a.text}</Txt></Row>
        ))}
      </View>
      {accept.error ? <View style={{ marginTop: 16 }}><Notice tone="error">{accept.error.message}</Notice></View> : null}
    </Screen>
  );
}
