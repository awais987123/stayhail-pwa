import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/api';
import { qk, useHostProfile } from '@/api/hooks';
import { useAuth } from '@/auth/AuthProvider';
import { colors, radius } from '@/theme/tokens';
import { Button, Icon, Notice, Progress, Row, Screen, TopBar, Txt, useToast } from '@/ui';

type File = { uri: string; name: string; mimeType: string };

/** H04 · Help travellers trust you: CNIC upload, checked by a person. */
export default function SetupVerify() {
  const { setMode } = useAuth();
  const profile = useHostProfile();
  const qc = useQueryClient();
  const toast = useToast();
  const [front, setFront] = useState<File | null>(null);
  const [back, setBack] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = profile.data?.verificationStatus;

  const pick = async (set: (f: File) => void, side: string) => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    set({ uri: a.uri, name: a.fileName ?? `cnic-${side}.jpg`, mimeType: a.mimeType ?? 'image/jpeg' });
  };

  const finish = async () => {
    if (!front || !back) return;
    setBusy(true);
    setError(null);
    try {
      await api.submitVerification(front, back);
      qc.invalidateQueries({ queryKey: qk.hostProfile });
      toast('Thanks. Our team will check your ID.');
      setMode('host');
      router.replace('/host');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const Slot = ({ label, file, onPress }: { label: string; file: File | null; onPress: () => void }) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${file ? 'Change' : 'Add'} ${label}`} onPress={onPress} style={{ flex: 1, height: 120, borderRadius: radius.md, borderWidth: 1.5, borderStyle: file ? 'solid' : 'dashed', borderColor: file ? colors.forest : colors.olive, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white }}>
      {file ? <Image source={{ uri: file.uri }} style={{ position: 'absolute', inset: 0 }} contentFit="cover" /> : null}
      <View style={{ alignItems: 'center', gap: 4, padding: 8, borderRadius: 10, backgroundColor: file ? 'rgba(255,255,255,0.9)' : 'transparent' }}>
        <Icon name={file ? 'check' : 'camera'} color={colors.forest} />
        <Txt v="small" weight="semibold" color={colors.forest}>{label}</Txt>
        <Txt v="caption">{file ? 'Added' : 'Add photo'}</Txt>
      </View>
    </Pressable>
  );

  const timeline = [
    { t: 'You upload your CNIC', s: 'Front and back. You can do it later from your profile.' },
    { t: 'A person on our team checks it', s: 'Your place can get requests while you wait.' },
    { t: 'Your badge appears', s: 'Until then travellers see "ID check in progress".' },
  ];

  return (
    <Screen
      top={<><TopBar title="Step 3 of 3 · Trust" /><Progress step={3} total={3} /></>}
      footer={
        <>
          <Button label="Finish setup" block disabled={!front || !back} loading={busy} loadingLabel="Uploading" onPress={finish} />
          <Button label="I'll do this later" kind="ghost" block onPress={() => { setMode('host'); router.replace('/host'); }} />
        </>
      }
    >
      <Txt v="title" style={{ marginTop: 16 }} accessibilityRole="header">Help travellers trust you</Txt>
      <Txt color={colors.muted} style={{ marginTop: 8 }}>Once our team has checked your ID, travellers see a badge on your offers. Your CNIC itself is never shown to them.</Txt>
      {status === 'verified' ? <View style={{ marginTop: 16 }}><Notice tone="success">Your ID is already verified.</Notice></View> : null}
      {status === 'pending' ? <View style={{ marginTop: 16 }}><Notice>We're checking the ID you sent. You can send new photos if needed.</Notice></View> : null}
      {status === 'rejected' && profile.data?.verificationNote ? <View style={{ marginTop: 16 }}><Notice tone="error">{profile.data.verificationNote}</Notice></View> : null}
      <Txt v="section" style={{ marginTop: 22 }}>Your CNIC</Txt>
      <Row gap={12} style={{ marginTop: 10 }}>
        <Slot label="Front" file={front} onPress={() => pick(setFront, 'front')} />
        <Slot label="Back" file={back} onPress={() => pick(setBack, 'back')} />
      </Row>
      <Txt v="section" style={{ marginTop: 24 }}>What happens next</Txt>
      <View style={{ marginTop: 12 }}>
        {timeline.map((x, i) => (
          <Row key={x.t} gap={14} align="flex-start">
            <View style={{ alignItems: 'center' }}>
              <View style={{ width: 14, height: 14, borderRadius: 7, marginTop: 4, backgroundColor: i === 0 ? colors.sage : colors.white, borderWidth: 2, borderColor: i === 0 ? colors.sage : colors.lineStrong }} />
              {i < timeline.length - 1 ? <View style={{ width: 2, height: 40, backgroundColor: colors.line }} /> : null}
            </View>
            <View style={{ flex: 1, paddingBottom: 10 }}><Txt weight="semibold">{x.t}</Txt><Txt v="small" color={colors.muted}>{x.s}</Txt></View>
          </Row>
        ))}
      </View>
      {error ? <View style={{ marginTop: 12 }}><Notice tone="error">{error}</Notice></View> : null}
    </Screen>
  );
}
