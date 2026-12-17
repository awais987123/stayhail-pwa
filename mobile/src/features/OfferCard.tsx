import { useState } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import type { Offer, Property } from '@/api/types';
import { kindLabel, plural, rs, where } from '@/lib/format';
import { colors, radius } from '@/theme/tokens';
import { ActionPill, Card, Icon, Photo, Row, Txt, Verification, amenityIcon, demoFor } from '@/ui';

/** Up to five photos, swipeable, with dots. Demo photos when the host has none. */
export function PhotoCarousel({ property, height, width, rounded = 0, tag = 'tl' }: { property: Property; height: number; width: number; rounded?: number; tag?: 'tl' | 'bl' }) {
  const [i, setI] = useState(0);
  const photos = property.photos.length ? property.photos.slice(0, 5).map((p) => ({ uri: p.url, key: p.id })) : [0, 1, 2].map((n) => ({ uri: null, key: String(n) }));
  return (
    <View style={{ height, width, borderRadius: rounded, overflow: 'hidden' }}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setI(Math.round(e.nativeEvent.contentOffset.x / width))}
        onScroll={(e) => setI(Math.round(e.nativeEvent.contentOffset.x / width))}
        scrollEventThrottle={64}
        accessibilityLabel={`${photos.length} photos of ${property.name}`}
      >
        {photos.map((p, n) => (
          <Photo key={p.key} uri={p.uri} demo={demoFor(property.id, n)} alt={`${property.name}, photo ${n + 1}`} rounded={0} tag={tag} style={{ width, height }} />
        ))}
      </ScrollView>
      <Row gap={5} style={{ position: 'absolute', bottom: 12, alignSelf: 'center' }}>
        {photos.map((p, n) => <View key={p.key} style={{ width: n === i ? 16 : 6, height: 6, borderRadius: 3, backgroundColor: n === i ? '#FFFFFF' : 'rgba(255,255,255,0.6)' }} />)}
      </Row>
    </View>
  );
}

export function OfferCard({ offer, budget, width }: { offer: Offer; budget: number; width?: number }) {
  const { width: w } = useWindowDimensions();
  const cardW = width ?? Math.min(w, 560) - 48;
  const p = offer.property;
  const diff = offer.pricePerNight - budget;
  return (
    <Card style={{ overflow: 'hidden' }} onPress={() => router.push(`/offers/${offer.id}`)} accessibilityLabel={`${p.name}, ${rs(offer.total)} for ${plural(offer.nights, 'night')}`}>
      <PhotoCarousel property={p} width={cardW - 2} height={196} />
      <View style={{ padding: 18, gap: 4 }}>
        <Txt v="head" style={{ fontSize: 22 }}>{p.name}</Txt>
        <Txt v="small" color={colors.muted}>{where(p)} · {(kindLabel[p.kind] ?? p.kind).toLowerCase()}{p.bedrooms ? ` · ${plural(p.bedrooms, 'bedroom')}` : ''}{p.familiesOnly ? ' · families only' : ''}</Txt>
        <View style={{ marginTop: 4 }}><Verification status={p.host.verificationStatus} /></View>
        <Row gap={14} style={{ flexWrap: 'wrap', marginTop: 8 }}>
          {p.amenities.slice(0, 4).map((a) => (
            <Row key={a} gap={6}><Icon name={amenityIcon(a)} size={16} color={colors.sage} /><Txt v="small">{a}</Txt></Row>
          ))}
        </Row>
        <View style={{ marginTop: 12, padding: 14, borderRadius: radius.md, backgroundColor: colors.sand }}>
          <Row align="flex-start">
            <View style={{ flex: 1 }}>
              <Txt v="caption" color={colors.sandInk}>Total incl. service fee</Txt>
              <Txt v="price">{rs(offer.total)}</Txt>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Txt v="small" weight="semibold" color={colors.forest}>{rs(offer.pricePerNight)}</Txt>
              <Txt v="caption" color={colors.sandInk}>a night</Txt>
            </View>
          </Row>
          <Txt v="caption" color={colors.sandInk} style={{ marginTop: 6 }}>
            {rs(offer.pricePerNight)} × {plural(offer.nights, 'night')} · {diff === 0 ? 'matches your budget' : `${rs(Math.abs(diff))} a night ${diff < 0 ? 'under' : 'over'} your budget`}
          </Txt>
        </View>
        <Row style={{ marginTop: 12 }}>
          <Txt v="small" style={{ flex: 1 }}>{offer.cancellationPolicy ?? ''}</Txt>
          <ActionPill label="View offer" />
        </Row>
      </View>
    </Card>
  );
}
