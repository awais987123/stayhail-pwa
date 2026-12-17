import { Share, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOffer, useRequest } from '@/api/hooks';
import { PhotoCarousel } from '@/features/OfferCard';
import { PropertyBody } from '@/features/PropertyBody';
import { range, plural, rs } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Bill, Button, CardSkeleton, ErrorState, IconButton, Row, Screen, TopBar, Txt } from '@/ui';

/** T14 · Offer details */
export default function OfferDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const offer = useOffer(id);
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
            <Txt v="caption">Total for {plural(o.nights, 'night')}</Txt>
          </View>
          {open ? <Button label="Accept this offer" onPress={() => router.push(`/offers/${o.id}/accept`)} /> : <Txt v="small" weight="semibold" color={colors.muted}>{o.status === 'accepted' ? 'Accepted' : 'No longer available'}</Txt>}
        </Row>
      }
    >
      <View>
        <PhotoCarousel property={p} width={Math.min(width, 640)} height={300 + insets.top} tag="bl" />
        <Row style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16 }}>
          <IconButton name="back" label="Back" onPhoto onPress={() => router.back()} />
          <View style={{ flex: 1 }} />
          <IconButton name="share" label="Share" onPhoto onPress={() => Share.share({ message: `${p.name}, ${p.area}, ${p.city} on StayHail` })} />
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
        {o.message ? (
          <View style={{ marginTop: 16 }}><Txt v="section">A note from {p.host.name.split(' ')[0]}</Txt><Txt style={{ marginTop: 6 }}>"{o.message}"</Txt></View>
        ) : null}
        <View style={{ marginTop: 24 }}>
          <Txt v="section">Price for your stay</Txt>
          <View style={{ marginTop: 10 }}>
            <Bill rows={[[`${rs(o.pricePerNight)} × ${plural(o.nights, 'night')}`, rs(o.total)]]} totalLabel="Total" total={rs(o.total)} tone="sand" />
          </View>
          <Txt v="caption" style={{ marginTop: 8 }}>
            {diff == null ? '' : diff === 0 ? 'Matches your budget. ' : `${rs(Math.abs(diff))} a night ${diff < 0 ? 'under' : 'over'} your ${rs(budget)} budget. `}StayHail adds no fees.
          </Txt>
        </View>
      </View>
    </Screen>
  );
}
