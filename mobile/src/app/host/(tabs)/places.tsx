import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/api';
import { qk, useHostProfile, useHostProperties, useHostReels } from '@/api/hooks';
import type { Property } from '@/api/types';
import { plural, where } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Button, Card, CardSkeleton, EmptyState, ErrorState, Icon, Photo, Row, Screen, Status, Surface, Txt, Verification, demoFor, useToast } from '@/ui';

/** H12 · Your places: photos, starting price (optional), rooms, rules, listing status. */
export default function Places() {
  const q = useHostProperties();
  const profile = useHostProfile();
  return (
    <Screen refreshing={q.isRefetching} onRefresh={q.refetch}>
      <Row style={{ marginTop: 16 }}>
        <Txt v="title" style={{ flex: 1 }} accessibilityRole="header">Your places</Txt>
        <Button label="Add a place" kind="secondary" small icon="plus" onPress={() => router.push('/host/setup/place')} />
      </Row>
      {q.isLoading ? <View style={{ marginTop: 16 }}><CardSkeleton lines={5} /></View> : null}
      {q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : null}
      {q.data && q.data.length === 0 ? <EmptyState icon="places" title="Add your first place" body="Travellers' requests reach you once your place is listed." action="Add a place" onAction={() => router.push('/host/setup/place')} /> : null}
      <View style={{ gap: 16, marginTop: 16 }}>
        {(q.data ?? []).map((p) => <PlaceCard key={p.id} p={p} verified={profile.data?.verificationStatus} />)}
      </View>
    </Screen>
  );
}

function PlaceCard({ p, verified }: { p: Property; verified?: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const reels = useHostReels();
  const live = (reels.data ?? []).filter((r) => r.property.id === p.id && r.status === 'approved').length;
  const pending = (reels.data ?? []).filter((r) => r.property.id === p.id && (r.status === 'pending' || r.status === 'processing')).length;

  const addPhoto = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85, allowsMultipleSelection: false });
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    try {
      await api.uploadPropertyPhoto(p.id, { uri: a.uri, name: a.fileName ?? 'photo.jpg', mimeType: a.mimeType ?? 'image/jpeg' });
      qc.invalidateQueries({ queryKey: qk.hostProperties });
      toast('Photo added');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Upload failed', 'alert');
    }
  };

  return (
    <Card style={{ overflow: 'hidden' }}>
      <Photo uri={p.photos[0]?.url} demo={demoFor(p.id)} alt={p.name} rounded={0} style={{ height: 176 }} />
      <View style={{ padding: 18, gap: 14 }}>
        <View>
          <Txt v="head">{p.name}</Txt>
          <Txt v="small" color={colors.muted}>{where(p)}{p.bedrooms ? ` · ${plural(p.bedrooms, 'bedroom')}` : ''}{p.sleeps ? ` · sleeps ${p.sleeps}` : ''}</Txt>
        </View>
        <Row gap={12} style={{ flexWrap: 'wrap' }}>
          <Status label={p.listed ? 'Listed · gets requests' : 'Inactive · no new requests'} tone={p.listed ? 'ok' : 'muted'} />
          {verified === 'verified' ? <Verification status="verified" /> : <Txt v="small" color={colors.muted}>ID check {verified === 'pending' ? 'in progress' : 'not done yet'}</Txt>}
        </Row>
        <View>
          <Row><Txt v="section" style={{ flex: 1 }}>Photos</Txt><Txt v="caption">{plural(p.photos.length, 'photo')}</Txt></Row>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }} contentContainerStyle={{ gap: 8 }}>
            {p.photos.map((ph) => <Photo key={ph.id} uri={ph.url} alt="" tag="none" rounded={12} style={{ width: 64, height: 64 }} />)}
            <Pressable accessibilityRole="button" accessibilityLabel="Add a photo" onPress={addPhoto} style={{ width: 64, height: 64, borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.olive, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="plus" color={colors.forest} />
            </Pressable>
          </ScrollView>
          {!p.photos.length ? <Txt v="caption" style={{ marginTop: 6 }}>Until you add photos, travellers see a demo photo marked “Demo photo”.</Txt> : null}
        </View>
        <Txt v="caption">Starting price, house rules and pausing a listing can’t be edited in the app yet.</Txt>
        <Surface style={{ padding: 14 }} onPress={() => router.push('/host/videos')} accessibilityLabel="Manage videos">
          <Row gap={12}>
            <Icon name="videos" color={colors.forest} />
            <View style={{ flex: 1 }}>
              <Txt weight="semibold" color={colors.forest}>Videos</Txt>
              <Txt v="caption" color={colors.forest}>{live} live{pending ? ` · ${pending} in review` : ''} · our team checks each video before it goes live</Txt>
            </View>
            <Icon name="forward" size={20} color={colors.forest} />
          </Row>
        </Surface>
        <Row gap={8}>
          <Button label="Preview as guest" kind="secondary" small style={{ flex: 1 }} onPress={() => router.push(`/property/${p.id}`)} />
        </Row>
      </View>
    </Card>
  );
}

