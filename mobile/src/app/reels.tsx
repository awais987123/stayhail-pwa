import { where } from '@/lib/format';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useVideoPlayer, VideoView } from 'expo-video';
import { LinearGradient } from 'expo-linear-gradient';
import { api } from '@/api';
import { useReelToggle, useReels } from '@/api/hooks';
import type { Reel } from '@/api/types';
import { colors } from '@/theme/tokens';
import { Button, DemoBanner, Icon, IconButton, Photo, Tag, Txt, demoFor, type IconName } from '@/ui';

/** T20 · Reels feed: full-screen 9:16, swipe up for the next stay. Only the active video plays. */
export default function ReelsFeed() {
  const { start, city } = useLocalSearchParams<{ start?: string; city?: string }>();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const reels = useReels(city || null);
  const items = useMemo(() => reels.data?.pages.flatMap((p) => p.items) ?? [], [reels.data]);
  const startIndex = Math.max(0, items.findIndex((r) => r.id === start));
  const [active, setActive] = useState(startIndex);
  const [muted, setMuted] = useState(true);
  const like = useReelToggle('like');
  const save = useReelToggle('save');

  // Record one view per reel per visit when it becomes the playing video (the API de-duplicates per day).
  const viewed = useRef(new Set<string>());
  const activeId = items[active]?.id;
  useEffect(() => {
    if (!focused || !activeId || viewed.current.has(activeId)) return;
    viewed.current.add(activeId);
    api.recordReelView(activeId);
  }, [focused, activeId]);

  const onViewable = useRef(({ viewableItems }: { viewableItems: { isViewable: boolean; index?: number | null }[] }) => {
    const v = viewableItems.find((x) => x.isViewable);
    if (v?.index != null) setActive(v.index);
  }).current;

  return (
    <View style={{ flex: 1, backgroundColor: '#1F2A24' }}>
      <FlatList
        data={items}
        keyExtractor={(r) => r.id}
        pagingEnabled
        showsVerticalScrollIndicator={false}
        initialScrollIndex={items.length ? startIndex : undefined}
        getItemLayout={(_, i) => ({ length: height, offset: height * i, index: i })}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        onEndReached={() => reels.hasNextPage && reels.fetchNextPage()}
        windowSize={3}
        renderItem={({ item, index }) => (
          <ReelPage
            reel={item}
            width={width}
            height={height}
            active={focused && index === active}
            near={Math.abs(index - active) <= 1}
            muted={muted}
            topInset={insets.top}
            bottomInset={insets.bottom}
            index={index}
            count={items.length}
            onMute={() => setMuted((m) => !m)}
            onLike={() => like.mutate({ reel: item, on: !item.liked })}
            onSave={() => save.mutate({ reel: item, on: !item.saved })}
          />
        )}
      />
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0 }}><DemoBanner /></View>
    </View>
  );
}

function ReelPage({ reel, width, height, active, near, muted, topInset, bottomInset, index, count, onMute, onLike, onSave }: {
  reel: Reel; width: number; height: number; active: boolean; near: boolean; muted: boolean; topInset: number; bottomInset: number;
  index: number; count: number; onMute: () => void; onLike: () => void; onSave: () => void;
}) {
  const [paused, setPaused] = useState(false);
  const p = reel.property;
  const share = useCallback(() => {
    Share.share({ message: `${p.name}, ${where(p)} on StayHail` }).catch(() => {});
  }, [p]);
  useEffect(() => { if (!active) setPaused(false); }, [active]);

  return (
    <View style={{ width, height, backgroundColor: '#1F2A24' }}>
      {reel.videoUrl && near ? (
        <ReelVideo uri={reel.videoUrl} playing={active && !paused} muted={muted} />
      ) : (
        <Photo uri={reel.posterUrl} demo={demoFor(p.id, 0, true)} alt={reel.caption} rounded={0} tag="tl" tagOffset={topInset + 64} style={StyleSheet.absoluteFill} />
      )}
      <Pressable accessibilityRole="button" accessibilityLabel={paused ? 'Play' : 'Pause'} style={StyleSheet.absoluteFill} onPress={() => setPaused((x) => !x)} />
      <LinearGradient pointerEvents="none" colors={['rgba(20,30,25,0.45)', 'rgba(20,30,25,0)', 'rgba(20,30,25,0)', 'rgba(20,30,25,0.82)']} locations={[0, 0.2, 0.5, 1]} style={StyleSheet.absoluteFill} />
      {paused ? (
        <View pointerEvents="none" style={s.bigPlay}><Icon name="play" size={28} color={colors.forest} /></View>
      ) : null}

      {/* top bar */}
      <View style={[s.top, { top: topInset + 8 }]}>
        <IconButton name="back" label="Back to Explore" onPhoto onPress={() => (router.canGoBack() ? router.back() : router.replace('/explore'))} />
        <Txt v="small" weight="semibold" color="#FFFFFF" style={s.shadowText}>All places · {index + 1} of {count}</Txt>
        <IconButton name={muted ? 'muted' : 'sound'} label={muted ? 'Turn sound on' : 'Turn sound off'} onPhoto onPress={onMute} />
      </View>

      {/* side rail */}
      <View style={[s.rail, { bottom: bottomInset + 150 }]}>
        <Rail icon={reel.liked ? 'heartFilled' : 'heart'} color={reel.liked ? colors.terra : '#FFFFFF'} label={reel.liked ? 'Liked' : 'Like'} count={reel.likeCount} onPress={onLike} />
        <Rail icon={reel.saved ? 'bookmarkFilled' : 'bookmark'} color="#FFFFFF" label={reel.saved ? 'Saved' : 'Save'} onPress={onSave} />
        <Rail icon="share" color="#FFFFFF" label="Share" onPress={share} />
      </View>

      {/* details */}
      <View style={[s.info, { bottom: bottomInset + 24 }]}>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8, alignItems: 'center' }}>
          {reel.host.verificationStatus === 'verified' ? <Tag label="Host ID verified" tone="white" icon="shield" /> : null}
          <Txt v="caption" color="#FFFFFF" weight="semibold" style={s.shadowText}>0:{String(reel.durationSeconds).padStart(2, '0')}</Txt>
        </View>
        <Txt v="title" color="#FFFFFF" style={s.shadowText}>{p.name}</Txt>
        <Txt v="small" color="rgba(255,255,255,0.94)" style={s.shadowText}>{where(p)}</Txt>
        {p.startingPricePerNight ? <Txt v="small" color="#FFFFFF" style={s.shadowText}>From <Txt v="small" weight="semibold" color="#FFFFFF">Rs {p.startingPricePerNight.toLocaleString('en-US')}</Txt> a night</Txt> : null}
        {reel.caption ? <Txt v="small" color="rgba(255,255,255,0.94)" style={[s.shadowText, { marginTop: 4 }]} numberOfLines={2}>{reel.caption}</Txt> : null}
        <Button label="View this stay" kind="white" style={{ marginTop: 14 }} onPress={() => { api.recordView(p.id).catch(() => {}); router.push(`/property/${p.id}`); }} />
        <Txt v="caption" color="rgba(255,255,255,0.85)" center style={{ marginTop: 10 }}>{index < count - 1 ? 'Swipe up for the next stay' : "That's every video for now"}</Txt>
      </View>
    </View>
  );
}

function ReelVideo({ uri, playing, muted }: { uri: string; playing: boolean; muted: boolean }) {
  const player = useVideoPlayer(uri, (pl) => {
    pl.loop = true;
    pl.muted = true;
  });
  useEffect(() => { player.muted = muted; }, [muted, player]);
  useEffect(() => {
    if (playing) player.play();
    else player.pause();
  }, [playing, player]);
  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} />;
}

function Rail({ icon, color, label, count, onPress }: { icon: IconName; color: string; label: string; count?: number; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={count != null ? `${label}, ${count}` : label} onPress={onPress} style={{ alignItems: 'center', gap: 2, minWidth: 52 }}>
      <View style={s.railBtn}><Icon name={icon} size={26} color={color} /></View>
      <Txt v="caption" color="#FFFFFF" weight="semibold" style={s.shadowText}>{count != null ? count.toLocaleString('en-US') : label}</Txt>
    </Pressable>
  );
}

const s = StyleSheet.create({
  top: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rail: { position: 'absolute', right: 12, gap: 18 },
  railBtn: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(20,30,25,0.28)' },
  info: { position: 'absolute', left: 20, right: 84 },
  bigPlay: { position: 'absolute', top: '45%', alignSelf: 'center', width: 72, height: 72, borderRadius: 36, backgroundColor: 'rgba(255,255,255,0.9)', alignItems: 'center', justifyContent: 'center' },
  shadowText: { textShadowColor: 'rgba(0,0,0,0.45)', textShadowRadius: 8, textShadowOffset: { width: 0, height: 1 } },
});
