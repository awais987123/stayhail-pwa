import { useEffect } from 'react';
import { Pressable, ScrollView, Share, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/api';
import { useProperty, useReels } from '@/api/hooks';
import { useDraft } from '@/features/requestDraft';
import { PhotoCarousel } from '@/features/OfferCard';
import { PropertyBody } from '@/features/PropertyBody';
import { rs, where } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Button, CardSkeleton, ErrorState, Icon, IconButton, Photo, Row, Screen, TopBar, Txt, demoFor } from '@/ui';

/** T22 · A place from a reel: details, its videos, and "Request a stay here". */
export default function PropertyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const q = useProperty(id);
  const reels = useReels(null);
  const { set, reset } = useDraft();
  useEffect(() => { if (id) api.recordView(id).catch(() => {}); }, [id]);

  if (q.error) return <Screen top={<TopBar />}><ErrorState error={q.error} onRetry={q.refetch} /></Screen>;
  const p = q.data;
  if (!p) return <Screen top={<TopBar />}><CardSkeleton lines={6} /></Screen>;
  const videos = (reels.data?.pages.flatMap((pg) => pg.items) ?? []).filter((r) => r.property.id === p.id);

  const request = () => {
    reset();
    set({ city: p.city, area: p.area || null });
    router.push('/request/when');
  };

  return (
    <Screen
      edgeToEdge
      padded={false}
      footer={
        <Row gap={12}>
          {p.startingPricePerNight ? (
            <View style={{ flex: 1 }}>
              <Txt v="caption">Host’s starting price</Txt>
              <Txt v="price" style={{ fontSize: 22 }}>{rs(p.startingPricePerNight)}</Txt>
              <Txt v="caption">a night</Txt>
            </View>
          ) : <View style={{ flex: 1 }}><Txt v="small" color={colors.muted}>Hosts send their price when you request.</Txt></View>}
          <Button label="Request a stay here" onPress={request} />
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
      <View style={{ paddingHorizontal: 24, paddingTop: 22, gap: 20 }}>
        <PropertyBody p={p} />
        {videos.length ? (
          <View>
            <Row><Txt v="section" style={{ flex: 1 }}>More from this place</Txt></Row>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -24, marginTop: 12 }} contentContainerStyle={{ gap: 12, paddingHorizontal: 24 }}>
              {videos.map((r) => (
                <Pressable key={r.id} accessibilityRole="button" accessibilityLabel={`Play: ${r.caption}`} onPress={() => router.push({ pathname: '/reels', params: { start: r.id } })}>
                  <Photo uri={r.posterUrl} demo={demoFor(p.id, 1, true)} alt={r.caption} tag="none" shade="low" style={{ width: 120, height: 200, justifyContent: 'flex-end', padding: 10 }}>
                    <Icon name="play" size={18} color="#FFFFFF" />
                    <Txt v="caption" color="#FFFFFF" numberOfLines={2}>{r.caption}</Txt>
                  </Photo>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}
        <View style={{ gap: 6 }}>
          <Txt v="section">How it works</Txt>
          <Txt v="small" color={colors.forest}>• Tell us your dates and guests. This host and others nearby send you offers.</Txt>
          <Txt v="small" color={colors.forest}>• You compare and choose. Nothing is booked until you accept.</Txt>
          <Txt v="small" color={colors.forest}>• After the host confirms, you pay StayHail (the total includes a service fee). Contact details are shared once StayHail confirms the payment.</Txt>
        </View>
      </View>
    </Screen>
  );
}
