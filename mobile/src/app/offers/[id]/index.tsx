import { useState } from 'react';
import { Share, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCounterOffer, useOffer, useRequest } from '@/api/hooks';
import { PhotoCarousel } from '@/features/OfferCard';
import { PropertyBody } from '@/features/PropertyBody';
import { range, plural, rs, where } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Bill, Button, CardSkeleton, ErrorState, Field, IconButton, Notice, Row, Screen, Sheet, TopBar, Txt, useToast } from '@/ui';

/** T14 · Offer details */
export default function OfferDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const offer = useOffer(id);
  const counter = useCounterOffer();
  const toast = useToast();
  const [suggest, setSuggest] = useState(false);
  const [price, setPrice] = useState('');
  const [note, setNote] = useState('');
  const req = useRequest(offer.data?.requestId ?? '');

  if (offer.error) return <Screen top={<TopBar />}><ErrorState error={offer.error} onRetry={offer.refetch} /></Screen>;
  const o = offer.data;
  if (!o) return <Screen top={<TopBar />}><CardSkeleton lines={6} /></Screen>;
  const p = o.property;
  const budget = req.data?.budgetPerNight;
  const diff = budget ? o.pricePerNight - budget : null;
  const open = o.status === 'pending';

  return (
    <Screen
      edgeToEdge
      padded={false}
      footer={
        <Row gap={12}>
          <View style={{ flex: 1 }}>
            <Txt v="price" style={{ fontSize: 22 }}>{rs(o.total)}</Txt>
            <Txt v="caption">Total for {plural(o.nights, 'night')}, incl. service fee</Txt>
          </View>
          {open ? <Button label="Accept this offer" onPress={() => router.push(`/offers/${o.id}/accept`)} /> : <Txt v="small" weight="semibold" color={colors.muted}>{o.status === 'accepted' ? 'Accepted' : o.status === 'pending' ? '' : 'No longer available'}</Txt>}
        </Row>
      }
    >
      <View>
        <PhotoCarousel property={p} width={Math.min(width, 640)} height={300 + insets.top} tag="bl" />
        <Row style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16 }}>
          <IconButton name="back" label="Back" onPhoto onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
          <View style={{ flex: 1 }} />
          <IconButton name="share" label="Share" onPhoto onPress={() => Share.share({ message: `${p.name}, ${where(p)} on StayHail` })} />
        </Row>
      </View>
      <View style={{ paddingHorizontal: 24, paddingTop: 22 }}>
        <PropertyBody
          p={p}
          facts={[
            ...(req.data ? [{ icon: 'calendar' as const, text: `${range(req.data.checkIn, req.data.checkOut)}, ${plural(o.nights, 'night')}` }] : []),
            ...(o.cancellationPolicy ? [{ icon: 'check' as const, text: `${o.cancellationPolicy} (host's policy)` }] : []),
          ]}
        />
        {o.status === 'pending' && o.lastPriceBy === 'traveller' ? (
          <View style={{ marginTop: 16 }}><Notice>{`You suggested ${rs(o.pricePerNight)} a night. Waiting for ${p.host.name.split(' ')[0]} to answer; you can still accept this price.`}</Notice></View>
        ) : null}
        {o.status === 'pending' && o.lastPriceBy === 'host' && o.version > 1 ? (
          <View style={{ marginTop: 16 }}><Notice tone="warm">{`${p.host.name.split(' ')[0]} answered your suggestion with a new price.`}</Notice></View>
        ) : null}
        {o.message ? (
          <View style={{ marginTop: 16 }}><Txt v="section">A note from {p.host.name.split(' ')[0]}</Txt><Txt style={{ marginTop: 6 }}>“{o.message}”</Txt></View>
        ) : null}
        <View style={{ marginTop: 24 }}>
          <Txt v="section">Price for your stay</Txt>
          <View style={{ marginTop: 10 }}>
            <Bill rows={[[`${rs(o.pricePerNight)} × ${plural(o.nights, 'night')}`, rs(o.subtotal)], ...(o.fees ? [['StayHail service fee', rs(o.fees)] as [string, string]] : [])]} totalLabel="Total you pay" total={rs(o.total)} tone="sand" />
          </View>
          <Txt v="caption" style={{ marginTop: 8 }}>
            {diff == null ? '' : diff === 0 ? 'Matches your budget. ' : `${rs(Math.abs(diff))} a night ${diff < 0 ? 'under' : 'over'} your ${rs(budget)} budget. `}The total includes StayHail’s service fee, calculated by StayHail.
          </Txt>
        </View>
        {open ? (
          <Button label="Suggest a different price" kind="ghost" block style={{ marginTop: 16 }} onPress={() => { setPrice(String(o.pricePerNight)); setSuggest(true); }} />
        ) : null}
      </View>
      <Sheet visible={suggest} onClose={() => setSuggest(false)} title="Suggest a price">
        <Field label="Your price per night (Rs)" keyboardType="number-pad" value={price} onChangeText={(t) => setPrice(t.replace(/\D/g, ''))} hint="The host can accept it or answer with another price. StayHail's service fee is added to the final total." />
        <Field label="Message (optional)" value={note} onChangeText={setNote} maxLength={500} multiline />
        {counter.error ? <Notice tone="error">{counter.error.message}</Notice> : null}
        <Button label="Send suggestion" block loading={counter.isPending} disabled={!Number(price)} onPress={async () => {
          try { await counter.mutateAsync({ id: o.id, price: Number(price), message: note.trim() || null }); setSuggest(false); toast('Suggestion sent'); } catch { /* shown above */ }
        }} />
      </Sheet>
    </Screen>
  );
}
