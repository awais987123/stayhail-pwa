import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { useAuth } from '@/auth/AuthProvider';
import { useMyRequests, usePublicConfig, useRecentlyViewed, useReels, useSaved, useUnreadNotifications } from '@/api/hooks';
import { day, greeting, plural, range, guestsLine, where } from '@/lib/format';
import { colors, radius } from '@/theme/tokens';
import {
  ActionPill, BrandMark, Button, Card, Divider, Icon, IconButton, ListRow, Pad, Photo, Row, Screen, SectionHead, Segmented, Skeleton,
  Status, Surface, Txt, demoFor, demoForCity,
} from '@/ui';

/** T03 · Home */
export default function Home() {
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const config = usePublicConfig();
  const requests = useMyRequests();
  const reels = useReels(null);
  const recent = useRecentlyViewed();
  const saved = useSaved();
  const [tab, setTab] = useState<'recent' | 'saved'>('recent');

  const live = requests.data?.find((r) => r.status === 'open');
  const unread = useUnreadNotifications();
  const firstName = user?.name?.split(' ')[0];
  const reelItems = reels.data?.pages.flatMap((p) => p.items).slice(0, 6) ?? [];
  const cities = config.data?.cities.slice(0, 4) ?? [];
  const stays = tab === 'recent' ? (recent.data ?? []).map((v) => ({ p: v.property, line: `viewed ${day(v.viewedAt)}` })) : (saved.data ?? []).map((v) => ({ p: v.property, line: v.fromReel ? 'saved from a video' : `saved ${day(v.savedAt)}` }));
  const refreshing = requests.isRefetching || reels.isRefetching;

  return (
    <Screen padded={false} refreshing={refreshing} onRefresh={() => { requests.refetch(); reels.refetch(); recent.refetch(); saved.refetch(); }}>
      <Row style={{ paddingHorizontal: 24, paddingTop: 8, paddingBottom: 12 }} gap={8}>
        <Row gap={8} style={{ flex: 1 }}><BrandMark /><Txt v="head" style={{ fontSize: 22 }}>StayHail</Txt></Row>
        <IconButton name="bell" label={unread.data ? `Notifications, ${unread.data} unread` : 'Notifications'} badge={!!unread.data} onPress={() => router.push('/notifications')} />
        <Pressable accessibilityRole="button" accessibilityLabel="Your profile" onPress={() => router.push('/profile')} style={s.avatar}>
          <Txt weight="semibold" color={colors.forest}>{(user?.name ?? 'SH').split(' ').map((w) => w[0]).join('').slice(0, 2)}</Txt>
        </Pressable>
      </Row>

      <Photo demo="valley" alt="mountain peak above a valley" rounded={28} tag="tr" shade="top" style={{ marginHorizontal: 16, height: 336 }}>
        <View style={{ padding: 24 }}>
          <Txt v="small" color="rgba(255,255,255,0.94)">{greeting()}{firstName ? `, ${firstName}` : ''}</Txt>
          <Txt v="display" color="#FFFFFF" style={{ marginTop: 6 }} accessibilityRole="header">Where to next?</Txt>
        </View>
      </Photo>

      <Card raised style={{ marginTop: -124, marginHorizontal: 24, paddingHorizontal: 20, paddingTop: 6, paddingBottom: 16 }}>
        <Pressable accessibilityRole="button" onPress={() => router.push('/request/where')} style={s.searchRow}>
          <Icon name="pin" size={22} color={colors.sage} />
          <View><Txt v="caption">Where</Txt><Txt weight="semibold" color={colors.forest}>Search a city or area</Txt></View>
        </Pressable>
        <Divider />
        <Row gap={0}>
          <Pressable accessibilityRole="button" onPress={() => router.push('/request/where')} style={[s.searchRow, { flex: 1 }]}>
            <Icon name="calendar" size={22} color={colors.sage} />
            <View><Txt v="caption">When</Txt><Txt>Add dates</Txt></View>
          </Pressable>
          <View style={{ width: 1, height: 36, backgroundColor: colors.line }} />
          <Pressable accessibilityRole="button" onPress={() => router.push('/request/where')} style={[s.searchRow, { flex: 1, paddingLeft: 16 }]}>
            <Icon name="guests" size={22} color={colors.sage} />
            <View><Txt v="caption">Guests</Txt><Txt>Add guests</Txt></View>
          </Pressable>
        </Row>
        <Button label="Find a stay" block onPress={() => router.push('/request/where')} style={{ marginTop: 6 }} />
        <Txt v="caption" center style={{ marginTop: 10 }}>Hosts send you offers. Free, with no obligation to book.</Txt>
      </Card>

      {live ? (
        <Pad style={{ marginTop: 28 }}>
          <Surface onPress={() => router.push(`/requests/${live.id}`)} accessibilityLabel="Open your live request" style={{ padding: 16, paddingLeft: 18, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Status label="Your request is live" live />
              <Txt weight="semibold" color={colors.forest}>{live.city} · {range(live.checkIn, live.checkOut)} · {guestsLine(live)}</Txt>
              <Txt v="small" color={colors.muted}>{live.offerCount ? `${plural(live.offerCount, 'offer')} so far` : 'Waiting for offers'}</Txt>
            </View>
            <ActionPill label={live.offerCount ? 'View offers' : 'View'} />
          </Surface>
        </Pad>
      ) : null}

      <View style={{ marginTop: 36 }}>
        <Pad><SectionHead title="Discover stays through video" sub="Explore beautiful places before deciding where to stay." action="Explore all" onAction={() => router.push('/explore')} /></Pad>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingHorizontal: 24, paddingTop: 14 }}>
          {reels.isLoading ? [0, 1, 2].map((i) => <Skeleton key={i} width={150} height={250} r={18} />) : null}
          {reelItems.map((r) => (
            <Pressable key={r.id} accessibilityRole="button" accessibilityLabel={`Play video of ${r.property.name}`} onPress={() => router.push({ pathname: '/reels', params: { start: r.id } })}>
              <Photo uri={r.posterUrl} demo={demoFor(r.property.id, 0, true)} alt={r.property.name} tag="none" shade="low" rounded={18} style={{ width: 150, height: 250, justifyContent: 'flex-end' }}>
                <View style={s.play}><Icon name="play" size={16} color={colors.forest} /></View>
                <View style={s.dur}><Txt v="caption" color="#FFFFFF" weight="semibold">0:{String(r.durationSeconds).padStart(2, '0')}</Txt></View>
                <View style={{ padding: 12 }}>
                  <Txt v="small" weight="semibold" color="#FFFFFF" numberOfLines={1}>{r.property.name}</Txt>
                  <Txt v="caption" color="rgba(255,255,255,0.92)" numberOfLines={1}>
                    {r.property.city}{r.property.startingPricePerNight ? ` · from Rs ${r.property.startingPricePerNight.toLocaleString('en-US')}` : ''}
                  </Txt>
                </View>
              </Photo>
            </Pressable>
          ))}
          {!reels.isLoading && reelItems.length === 0 ? (
            <Surface style={{ width: width - 48, padding: 20 }}><Txt v="small" color={colors.forest}>No videos yet. Hosts’ videos appear here once our team has checked them.</Txt></Surface>
          ) : null}
        </ScrollView>
        <Pad><Txt v="caption" style={{ marginTop: 10 }}>Places without their own photos show demo images.</Txt></Pad>
      </View>

      {cities.length ? (
        <Pad style={{ marginTop: 36 }}>
          <SectionHead title="Popular destinations" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 14 }}>
            {cities.map((c) => (
              <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`Find a stay in ${c.name}`} style={{ width: (width - 48 - 12) / 2 }} onPress={() => router.push({ pathname: '/request/where', params: { city: c.name } })}>
                <Photo demo={demoForCity(c.name)} alt={c.name} tag="none" shade="low" rounded={radius.lg} style={{ height: 132, justifyContent: 'flex-end', padding: 14 }}>
                  <Txt v="section" color="#FFFFFF">{c.name}</Txt>
                  <Txt v="caption" color="rgba(255,255,255,0.92)">{c.region}</Txt>
                </Photo>
              </Pressable>
            ))}
          </View>
          <Txt v="caption" style={{ marginTop: 10 }}>Demo photos, not taken at these places.</Txt>
        </Pad>
      ) : null}

      <Pad style={{ marginTop: 36 }}>
        <Segmented value={tab} onChange={setTab} options={[{ value: 'recent', label: 'Recently viewed' }, { value: 'saved', label: `Saved${saved.data ? ` · ${saved.data.length}` : ''}` }]} />
        <View style={{ marginTop: 8 }}>
          {stays.map(({ p, line }, i) => (
            <ListRow
              key={p.id}
              title={p.name}
              sub={`${where(p)} · ${line}`}
              left={<Photo uri={p.photos[0]?.url} demo={demoFor(p.id)} alt={p.name} tag="none" rounded={12} style={{ width: 56, height: 56 }} />}
              onPress={() => router.push(`/property/${p.id}`)}
              last={i === stays.length - 1}
            />
          ))}
          {stays.length === 0 ? (
            <Txt v="small" color={colors.muted} style={{ paddingVertical: 16 }}>
              {tab === 'recent' ? 'Places you look at will show up here.' : 'Tap the bookmark on any video to save a place.'}
            </Txt>
          ) : null}
        </View>
      </Pad>
    </Screen>
  );
}

const s = StyleSheet.create({
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center' },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64 },
  play: { position: 'absolute', top: '50%', left: '50%', marginTop: -22, marginLeft: -22, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.9)', alignItems: 'center', justifyContent: 'center' },
  dur: { position: 'absolute', top: 10, right: 10, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: 'rgba(20,30,25,0.55)' },
});

