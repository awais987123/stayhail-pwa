import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useHostProperties, useHostRequest, useSendOffer } from '@/api/hooks';
import { plural, range, rs, where } from '@/lib/format';
import { colors, radius } from '@/theme/tokens';
import { Bill, Button, Card, CardSkeleton, Chip, Choice, Field, Icon, Notice, Photo, RoundBtn, Row, Screen, TopBar, Txt, demoFor } from '@/ui';

const POLICIES = ['Free until 3 days before', 'Free until 48 hours before', 'No refunds'];
const POLICY_TEXT = ['Free cancellation until 3 days before check-in', 'Full refund if cancelled more than 48 hours before check-in', 'No refunds once accepted'];

/** H07 · Make an offer: price per night × nights. Fees and the traveller's total are calculated by the backend when sent. */
export default function MakeOffer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const req = useHostRequest(id);
  const places = useHostProperties();
  const send = useSendOffer();
  const r = req.data;
  const [price, setPrice] = useState<number | null>(null);
  const [propertyId, setPropertyId] = useState<string | null>(null);
  const [available, setAvailable] = useState(false);
  const [policy, setPolicy] = useState(0);
  const [message, setMessage] = useState('');
  const [photoIds, setPhotoIds] = useState<string[]>([]);

  useEffect(() => { if (r && price == null) setPrice(Math.round((r.budgetPerNight * 0.94) / 500) * 500); }, [r, price]);
  useEffect(() => { if (!propertyId && places.data?.[0]) setPropertyId(places.data[0].id); }, [places.data, propertyId]);
  const property = useMemo(() => places.data?.find((p) => p.id === propertyId) ?? null, [places.data, propertyId]);

  if (!r || price == null) return <Screen top={<TopBar />}><CardSkeleton lines={5} /></Screen>;
  const total = price * r.nights;
  const diff = price - r.budgetPerNight;
  const policyText = POLICY_TEXT[policy];
  const canSend = available && !!property && price >= 500;

  const submit = async () => {
    if (!property) return;
    try {
      const o = await send.mutateAsync({ requestId: r.id, offer: { propertyId: property.id, pricePerNight: price, cancellationPolicy: policyText, message: message.trim() || null, photoIds } });
      router.replace({ pathname: '/host/offer-sent', params: { id: o.id, requestId: r.id, total: String(o.total), fees: String(o.fees), price: String(o.pricePerNight), nights: String(o.nights), policy: policyText ?? '' } });
    } catch { /* shown below */ }
  };

  return (
    <Screen
      top={<TopBar />}
      footer={
        <Row gap={12}>
          <View style={{ flex: 1 }}><Txt v="caption">Total for {plural(r.nights, 'night')}</Txt><Txt v="price" style={{ fontSize: 22 }}>{rs(total)}</Txt></View>
          <Button label="Send offer" icon="send" disabled={!canSend} loading={send.isPending} loadingLabel="Sending" onPress={submit} />
        </Row>
      }
    >
      <Txt v="title" accessibilityRole="header">Your offer</Txt>
      <Txt v="small" color={colors.muted} style={{ marginTop: 6 }}>{r.city} · {range(r.checkIn, r.checkOut)} · {plural(r.nights, 'night')}{r.family ? ` · family of ${r.adults + r.children + r.infants}` : ''}</Txt>

      <Card style={{ marginTop: 18, padding: 18, gap: 12, alignItems: 'center' }}>
        <Txt v="small" weight="medium">Your price per night</Txt>
        <Txt v="small" color={diff <= 0 ? colors.forest : colors.terraInk}>{diff === 0 ? 'Matches their budget' : `${rs(Math.abs(diff))} ${diff < 0 ? 'under' : 'over'} their budget`}</Txt>
        <Row gap={16}>
          <RoundBtn icon="minus" label="Lower price" disabled={price <= 500} onPress={() => setPrice(price - 500)} />
          <Txt v="priceLg" style={{ minWidth: 150, textAlign: 'center' }} accessibilityLiveRegion="polite">{rs(price)}</Txt>
          <RoundBtn icon="plus" label="Higher price" onPress={() => setPrice(price + 500)} />
        </Row>
        <Row gap={8} style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
          {[r.budgetPerNight - 1000, r.budgetPerNight - 500, r.budgetPerNight].filter((x) => x >= 500).map((x) => (
            <Chip key={x} label={x === r.budgetPerNight ? `Their ${rs(x).replace('Rs ', '')}` : rs(x)} on={price === x} onPress={() => setPrice(x)} />
          ))}
        </Row>
        <View style={{ alignSelf: 'stretch' }}>
          <Bill rows={[[`${rs(price)} × ${plural(r.nights, 'night')}`, rs(total)]]} totalLabel="Your price for the stay" total={rs(total)} />
        </View>
        <Txt v="caption" center>StayHail adds a service fee to the traveller’s total and deducts its commission from your payout. You’ll see the exact amounts after sending.</Txt>
      </Card>

      {places.data && places.data.length > 1 ? (
        <View style={{ marginTop: 18, gap: 8 }}>
          <Txt v="small" weight="medium">Which place?</Txt>
          {places.data.map((p) => <Choice key={p.id} title={p.name} sub={`${where(p)}`} on={p.id === propertyId} onPress={() => setPropertyId(p.id)} />)}
        </View>
      ) : null}

      <View style={{ marginTop: 18 }}>
        <Choice title="My place is free on these dates" sub={`Room for ${r.adults + r.children + r.infants} guests, ${range(r.checkIn, r.checkOut)}`} on={available} onPress={() => setAvailable(!available)} />
        {!available ? <Txt v="caption" style={{ marginTop: 6 }}>Tick this to send your offer.</Txt> : null}
      </View>

      {property ? (
        <View style={{ marginTop: 18 }}>
          <Row><Txt v="small" weight="medium" style={{ flex: 1 }}>Photos travellers see</Txt><Txt v="caption">All approved photos</Txt></Row>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }} contentContainerStyle={{ gap: 8 }}>
            {(property.photos.length ? property.photos : [0, 1, 2].map((n) => ({ id: `demo${n}`, url: '' }))).map((ph, n) => {
              const on = photoIds.includes(ph.id);
              return (
                <Pressable key={ph.id} disabled onPress={() => setPhotoIds(on ? photoIds.filter((x) => x !== ph.id) : [...photoIds, ph.id])} accessibilityRole="checkbox" accessibilityState={{ checked: on }} aria-checked={on}>
                  <Photo uri={ph.url || null} demo={demoFor(property.id, n)} alt={`photo ${n + 1}`} tag={n === 0 && !ph.url ? 'tl' : 'none'} rounded={12} style={{ width: 76, height: 76, borderWidth: on ? 2 : 0, borderColor: colors.forest }}>
                    {on ? <View style={{ position: 'absolute', right: 6, top: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.forest, alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={13} color="#FFFFFF" /></View> : null}
                  </Photo>
                </Pressable>
              );
            })}
          </ScrollView>
          {!property.photos.length ? <Txt v="caption" style={{ marginTop: 6 }}>Add real photos in Places. Until then travellers see demo photos, clearly marked.</Txt> : null}
        </View>
      ) : null}

      <View style={{ marginTop: 18, gap: 8 }}>
        <Row><Txt v="small" weight="medium" style={{ flex: 1 }}>Cancellation policy</Txt><Txt v="caption">Required</Txt></Row>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>{POLICIES.map((p, i) => <Chip key={p} label={p} on={policy === i} onPress={() => setPolicy(i)} />)}</Row>
        <Txt v="caption">Travellers see this before they accept.</Txt>
      </View>

      <View style={{ marginTop: 18 }}>
        <Field label="A note for the traveller (optional)" multiline maxLength={280} value={message} onChangeText={setMessage} placeholder="e.g. Heaters in every room and parking for two cars." />
      </View>
      {send.error ? <View style={{ marginTop: 12 }}><Notice tone="error">{send.error.message}</Notice></View> : null}
      {places.data && places.data.length === 0 ? (
        <View style={{ marginTop: 12 }}><Notice tone="warm">Add your place first, then you can send offers.</Notice></View>
      ) : null}
      <View style={{ height: 8, borderRadius: radius.sm }} />
    </Screen>
  );
}
