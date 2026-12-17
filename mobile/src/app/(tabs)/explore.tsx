import { where } from '@/lib/format';
import { useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { usePublicConfig, useReels } from '@/api/hooks';
import { colors, radius } from '@/theme/tokens';
import { Chip, EmptyState, ErrorState, Icon, Photo, Screen, Skeleton, Tag, Txt, demoFor } from '@/ui';

/** T21 · Explore: discover stays through short videos. */
export default function Explore() {
  const { width } = useWindowDimensions();
  const config = usePublicConfig();
  const [city, setCity] = useState<string | null>(null);
  const reels = useReels(city);
  const items = reels.data?.pages.flatMap((p) => p.items) ?? [];
  const colW = (Math.min(width, 640) - 48 - 12) / 2;

  return (
    <Screen refreshing={reels.isRefetching} onRefresh={reels.refetch}>
      <Txt v="title" style={{ marginTop: 16 }} accessibilityRole="header">Explore</Txt>
      <Txt v="small" color={colors.muted} style={{ marginTop: 6 }}>Explore beautiful places before deciding where to stay.</Txt>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -24, marginTop: 16 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 24 }}>
        <Chip label="All places" on={!city} onPress={() => setCity(null)} />
        {(config.data?.cities ?? []).map((c) => <Chip key={c.id} label={c.name} on={city === c.name} onPress={() => setCity(c.name)} />)}
      </ScrollView>

      {reels.error ? <ErrorState error={reels.error} onRetry={reels.refetch} /> : null}
      {reels.isLoading ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 16 }}>
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} width={colW} height={colW * 1.6} r={radius.lg} />)}
        </View>
      ) : null}

      {items[0] ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Play video of ${items[0].property.name}`} onPress={() => router.push({ pathname: '/reels', params: { start: items[0].id, city: city ?? '' } })} style={{ marginTop: 16 }}>
          <Photo uri={items[0].posterUrl} demo={demoFor(items[0].property.id, 0, true)} alt={items[0].property.name} shade="low" style={{ height: 380, justifyContent: 'flex-end', padding: 18 }}>
            <View style={{ position: 'absolute', top: '45%', alignSelf: 'center', width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(255,255,255,0.9)', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="play" size={20} color={colors.forest} />
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
              <Tag label="Newest" tone="white" />
              <Tag label={`0:${String(items[0].durationSeconds).padStart(2, '0')}`} tone="white" />
            </View>
            <Txt v="head" color="#FFFFFF">{items[0].property.name}</Txt>
            <Txt v="small" color="rgba(255,255,255,0.92)">{where(items[0].property)}</Txt>
            {items[0].property.startingPricePerNight ? <Txt v="small" color="#FFFFFF" weight="semibold">From Rs {items[0].property.startingPricePerNight.toLocaleString('en-US')} a night</Txt> : null}
          </Photo>
        </Pressable>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 12 }}>
        {items.slice(1).map((r) => (
          <Pressable key={r.id} accessibilityRole="button" accessibilityLabel={`Play video of ${r.property.name}`} onPress={() => router.push({ pathname: '/reels', params: { start: r.id, city: city ?? '' } })}>
            <Photo uri={r.posterUrl} demo={demoFor(r.property.id, 0, true)} alt={r.property.name} tag="none" shade="low" style={{ width: colW, height: colW * 1.6, justifyContent: 'flex-end', padding: 12 }}>
              <View style={{ position: 'absolute', top: 10, right: 10, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: 'rgba(20,30,25,0.55)' }}>
                <Txt v="caption" color="#FFFFFF" weight="semibold">0:{String(r.durationSeconds).padStart(2, '0')}</Txt>
              </View>
              <Txt v="small" weight="semibold" color="#FFFFFF" numberOfLines={1}>{r.property.name}</Txt>
              <Txt v="caption" color="rgba(255,255,255,0.92)" numberOfLines={1}>{r.property.city}</Txt>
            </Photo>
          </Pressable>
        ))}
      </View>
      {reels.hasNextPage ? <Chip label={reels.isFetchingNextPage ? 'Loading…' : 'Show more'} onPress={() => reels.fetchNextPage()} /> : null}
      {reels.data && items.length === 0 ? (
        <EmptyState icon="videos" title="No videos here yet" body={city ? `Hosts in ${city} haven't shared videos yet. Try another place.` : 'Hosts’ videos appear here once our team has checked them.'} />
      ) : null}
      {items.length ? <Txt v="caption" style={{ marginTop: 12 }}>Videos from hosts, checked by our team. Places without their own photos show demo images.</Txt> : null}
    </Screen>
  );
}
