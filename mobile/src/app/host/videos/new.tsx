import { where } from '@/lib/format';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/api';
import { qk, useHostProperties, usePublicConfig } from '@/api/hooks';
import { colors, radius } from '@/theme/tokens';
import { Button, Choice, Field, Icon, Notice, Row, Screen, TopBar, Txt, useToast } from '@/ui';

interface Picked { uri: string; name: string; mimeType: string; seconds: number }

/** H15 · Add a short video. It goes live only after our team approves it. */
export default function AddVideo() {
  const config = usePublicConfig();
  const places = useHostProperties();
  const qc = useQueryClient();
  const toast = useToast();
  const [video, setVideo] = useState<Picked | null>(null);
  const [propertyId, setPropertyId] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const min = config.data?.video.minSeconds ?? 5;
  const max = config.data?.video.maxSeconds ?? 10;

  useEffect(() => { if (!propertyId && places.data?.[0]) setPropertyId(places.data[0].id); }, [places.data, propertyId]);

  const pick = async (camera: boolean) => {
    setError(null);
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['videos'], videoMaxDuration: max, quality: 1 };
    if (camera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return setError('Allow camera access in Settings to film a video.');
    }
    const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    // Native pickers report milliseconds; expo-image-picker's web build reports seconds (or 0 if unreadable).
    const seconds = Platform.OS === 'web'
      ? (a.duration ? Math.round(a.duration) : await webVideoSeconds(a.uri))
      : Math.round((a.duration ?? 0) / 1000);
    setVideo({ uri: a.uri, name: a.fileName ?? 'stay-video.mp4', mimeType: a.mimeType ?? 'video/mp4', seconds });
  };

  const tooLong = !!video && video.seconds > max;
  const tooShort = !!video && video.seconds > 0 && video.seconds < min;
  const canSubmit = !!video && !tooLong && !tooShort && !!propertyId && caption.trim().length >= 3;

  const submit = async () => {
    if (!video || !propertyId) return;
    setBusy(true);
    setError(null);
    try {
      await api.uploadReel({ propertyId, caption: caption.trim(), file: { uri: video.uri, name: video.name, mimeType: video.mimeType } });
      qc.invalidateQueries({ queryKey: qk.hostReels });
      toast('Your video is waiting for approval');
      router.replace('/host/videos');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen top={<TopBar />} footer={<Button label="Submit for approval" block disabled={!canSubmit} loading={busy} loadingLabel="Uploading your video" onPress={submit} />}>
      <Txt v="title" accessibilityRole="header">Add a video</Txt>
      <Txt v="small" color={colors.muted} style={{ marginTop: 6 }}>Travellers watch these before they request a stay.</Txt>

      <Row gap={14} align="flex-start" style={{ marginTop: 18 }}>
        <View style={s.preview}>
          {video ? <Preview uri={video.uri} /> : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Icon name="videos" size={30} color={colors.olive} /></View>}
        </View>
        <View style={{ flex: 1, gap: 8 }}>
          {video ? (
            <>
              <Row gap={6}><Icon name={tooLong || tooShort ? 'alert' : 'check'} size={18} color={tooLong || tooShort ? colors.terraInk : colors.sage} /><Txt v="small" color={tooLong || tooShort ? colors.terraInk : colors.forest}>{video.seconds} seconds ({min} to {max} is best)</Txt></Row>
              <Row gap={6}><Icon name="check" size={18} color={colors.sage} /><Txt v="small" color={colors.forest}>Filmed upright works best</Txt></Row>
              <Button label="Choose another" kind="secondary" small onPress={() => pick(false)} />
            </>
          ) : (
            <>
              <Txt v="section">Looks good when</Txt>
              <Txt v="small" color={colors.muted}>{min}–{max} seconds, filmed upright, in daylight, showing the real rooms or view.</Txt>
              <Button label="Choose a video" small onPress={() => pick(false)} />
              <Button label="Film now" kind="secondary" small icon="camera" onPress={() => pick(true)} />
            </>
          )}
        </View>
      </Row>
      {tooLong || tooShort ? <View style={{ marginTop: 12 }}><Notice tone="error">{`This video is ${video!.seconds} seconds. Please keep it between ${min} and ${max} seconds.`}</Notice></View> : null}

      <Txt v="small" weight="medium" style={{ marginTop: 22 }}>Which place is this?</Txt>
      <View style={{ gap: 8, marginTop: 8 }}>
        {(places.data ?? []).map((p) => <Choice key={p.id} title={p.name} sub={`${where(p)}`} on={p.id === propertyId} onPress={() => setPropertyId(p.id)} />)}
        {places.data && places.data.length === 0 ? <Notice tone="warm">Add your place first in Places.</Notice> : null}
      </View>

      <View style={{ marginTop: 18 }}>
        <Field label="Short caption" value={caption} onChangeText={setCaption} maxLength={80} placeholder="e.g. Morning light in the family lounge." hint={`${caption.length}/80 · say what travellers are seeing. No phone numbers or prices.`} />
      </View>
      <View style={{ marginTop: 14 }}><Notice icon="shield">A person on our team checks every video before it appears on Explore. You’ll see the result in Your videos.</Notice></View>
      {error ? <View style={{ marginTop: 12 }}><Notice tone="error">{error}</Notice></View> : null}
    </Screen>
  );
}

function Preview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => { p.loop = true; p.muted = true; p.play(); });
  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} />;
}

const s = StyleSheet.create({
  preview: { width: 120, height: 213, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.pale },
});

/** Web only: read a picked video's length from its metadata (0 if it can't be read; the server checks again). */
function webVideoSeconds(uri: string): Promise<number> {
  if (typeof document === 'undefined') return Promise.resolve(0);
  return new Promise((resolve) => {
    const v = document.createElement('video');
    const done = (n: number) => { clearTimeout(timer); v.removeAttribute('src'); resolve(n); };
    const timer = setTimeout(() => done(0), 5000);
    v.preload = 'metadata';
    v.onloadedmetadata = () => done(Number.isFinite(v.duration) ? Math.round(v.duration) : 0);
    v.onerror = () => done(0);
    v.src = uri;
  });
}
