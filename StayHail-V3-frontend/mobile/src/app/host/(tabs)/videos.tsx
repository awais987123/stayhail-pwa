import { Alert, Platform, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/api';
import { qk, useHostReels } from '@/api/hooks';
import type { Reel } from '@/api/types';
import { ago, day } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Button, Card, CardSkeleton, EmptyState, ErrorState, Icon, LinkText, Notice, Photo, Row, Screen, Tag, Txt, demoFor, useToast } from '@/ui';

/** H16 · Your videos: processing, waiting for approval, not approved (with reason), live. */
export default function HostVideos() {
  const q = useHostReels();
  const qc = useQueryClient();
  const toast = useToast();
  const { width } = useWindowDimensions();
  const list = q.data ?? [];
  const inProgress = list.filter((r) => r.status === 'processing' || r.status === 'pending');
  const rejected = list.filter((r) => r.status === 'rejected');
  const live = list.filter((r) => r.status === 'approved' || r.status === 'hidden');
  const colW = (Math.min(width, 640) - 48 - 12) / 2;

  const remove = (r: Reel) => {
    const go = async () => {
      await api.deleteReel(r.id);
      qc.invalidateQueries({ queryKey: qk.hostReels });
      toast('Video removed');
    };
    if (Platform.OS === 'web') return go();
    Alert.alert('Remove this video?', 'It will stop showing on Explore.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: go }]);
  };

  return (
    <Screen refreshing={q.isRefetching} onRefresh={q.refetch}>
      <Row style={{ marginTop: 16 }}>
        <Txt v="title" style={{ flex: 1 }} accessibilityRole="header">Your videos</Txt>
        <Button label="Add a video" icon="plus" small onPress={() => router.push('/host/videos/new')} />
      </Row>
      <Txt v="small" color={colors.muted} style={{ marginTop: 6 }}>{live.filter((r) => r.status === 'approved').length} live on Explore</Txt>
      {q.isLoading ? <View style={{ marginTop: 16 }}><CardSkeleton /></View> : null}
      {q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : null}
      {q.data && list.length === 0 ? <EmptyState icon="videos" title="No videos yet" body="A 5–10 second video of your place helps travellers find you." action="Add a video" onAction={() => router.push('/host/videos/new')} /> : null}

      {inProgress.length ? (
        <>
          <Txt v="eyebrow" style={{ marginTop: 24 }}>In progress</Txt>
          <Card style={{ marginTop: 10, paddingHorizontal: 14 }}>
            {inProgress.map((r, i) => (
              <Row key={r.id} gap={14} align="flex-start" style={{ paddingVertical: 12, borderBottomWidth: i < inProgress.length - 1 ? 1 : 0, borderBottomColor: colors.line }}>
                <Photo uri={r.posterUrl} demo={demoFor(r.property.id, i, true)} alt={r.caption} tag="none" rounded={12} style={{ width: 54, height: 96 }} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Tag label={r.status === 'processing' ? 'Processing' : 'Waiting for approval'} tone={r.status === 'processing' ? 'line' : 'sand'} />
                  <Txt v="small" weight="semibold">{r.caption}</Txt>
                  <Txt v="caption">{r.status === 'processing' ? `Uploaded ${ago(r.createdAt)} · getting it ready` : `Sent ${ago(r.createdAt)} · 0:${String(r.durationSeconds).padStart(2, '0')}`}</Txt>
                </View>
              </Row>
            ))}
          </Card>
        </>
      ) : null}

      {rejected.length ? (
        <>
          <Txt v="eyebrow" style={{ marginTop: 24 }}>Not approved</Txt>
          {rejected.map((r) => (
            <Card key={r.id} style={{ marginTop: 10, padding: 14, gap: 12 }}>
              <Row gap={14} align="flex-start">
                <Photo uri={r.posterUrl} demo={demoFor(r.property.id, 2, true)} alt={r.caption} tag="none" rounded={12} style={{ width: 54, height: 96, opacity: 0.7 }} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Tag label="Not approved" tone="err" />
                  <Txt v="small" weight="semibold">{r.caption}</Txt>
                  <Txt v="caption">Checked on {day(r.createdAt)} · 0:{String(r.durationSeconds).padStart(2, '0')}</Txt>
                </View>
              </Row>
              {r.rejectionReason ? <Notice tone="error"><Txt v="small" color={colors.terraInk}><Txt v="small" weight="semibold" color={colors.terraInk}>Why: </Txt>{r.rejectionReason}</Txt></Notice> : null}
              <Row>
                <LinkText label="Upload a new version" onPress={() => router.push('/host/videos/new')} />
                <View style={{ flex: 1 }} />
                <LinkText label="Remove" color={colors.terraInk} onPress={() => remove(r)} />
              </Row>
            </Card>
          ))}
        </>
      ) : null}

      {live.length ? (
        <>
          <Txt v="eyebrow" style={{ marginTop: 24 }}>Live on Explore</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 10 }}>
            {live.map((r) => (
              <View key={r.id} style={{ width: colW, gap: 6 }}>
                <Photo uri={r.posterUrl} demo={demoFor(r.property.id, 0, true)} alt={r.caption} tag="none" shade="low" style={{ height: colW * 1.5, justifyContent: 'flex-end', padding: 10 }}>
                  <Row gap={6}><Icon name="heart" size={16} color="#FFFFFF" /><Txt v="caption" color="#FFFFFF" weight="semibold">{r.likeCount.toLocaleString('en-US')}</Txt></Row>
                </Photo>
                <Txt v="small" weight="semibold" numberOfLines={2}>{r.caption}</Txt>
                <Row>
                  <Txt v="caption" style={{ flex: 1 }}>{r.status === 'hidden' ? 'Hidden by StayHail' : 'Live'}</Txt>
                  <LinkText label="Remove" color={colors.terraInk} onPress={() => remove(r)} />
                </Row>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </Screen>
  );
}
