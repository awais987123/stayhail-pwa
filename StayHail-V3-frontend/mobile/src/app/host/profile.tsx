import { Linking, Switch, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/api';
import { qk, useHostProfile, useHostProperties, useHostReels } from '@/api/hooks';
import { useAuth } from '@/auth/AuthProvider';
import { colors } from '@/theme/tokens';
import { Avatar, Button, Card, ListRow, Row, Screen, Surface, Icon, TopBar, Txt, Verification, useToast } from '@/ui';

const SUPPORT_EMAIL = process.env.EXPO_PUBLIC_SUPPORT_EMAIL ?? 'support@stayhail.pk';

/** H14 · Host profile */
export default function HostProfile() {
  const { user, setMode, signOut } = useAuth();
  const profile = useHostProfile();
  const places = useHostProperties();
  const reels = useHostReels();
  const qc = useQueryClient();
  const toast = useToast();
  const p = profile.data;

  const toggle = async (key: 'notifyNewRequests' | 'pauseRequests', value: boolean) => {
    qc.setQueryData(qk.hostProfile, { ...p, [key]: value });
    try { await api.updateHostProfile({ [key]: value }); } catch { qc.invalidateQueries({ queryKey: qk.hostProfile }); toast('Could not save', 'alert'); }
  };

  return (
    <Screen top={<TopBar />}>
      <Row gap={16}>
        <Avatar name={p?.name ?? user?.name} size={64} />
        <View style={{ flex: 1, gap: 2 }}>
          <Txt v="head">{p?.name ?? user?.name}</Txt>
          <Txt v="small" color={colors.muted}>{user?.phone}</Txt>
          {p ? (p.verificationStatus === 'verified' ? <Verification status="verified" long /> : <Txt v="small" color={colors.muted}>{p.verificationStatus === 'pending' ? 'ID check in progress' : p.verificationStatus === 'rejected' ? 'ID not verified · see why' : 'ID not added yet'}</Txt>) : null}
        </View>
      </Row>
      <Surface style={{ marginTop: 20, padding: 16 }} onPress={() => { setMode('traveller'); router.replace('/home'); }} accessibilityLabel="Switch to travelling">
        <Row gap={12}>
          <Icon name="swap" color={colors.forest} />
          <View style={{ flex: 1 }}><Txt weight="semibold" color={colors.forest}>Switch to travelling</Txt><Txt v="caption" color={colors.forest}>Request a stay for your own trips</Txt></View>
          <Icon name="forward" size={20} color={colors.forest} />
        </Row>
      </Surface>
      <Txt v="eyebrow" style={{ marginTop: 24 }}>Hosting</Txt>
      <Card style={{ marginTop: 10, paddingHorizontal: 16 }}>
        <ListRow title="Notify me about new requests" sub="Saved with your host profile" chevron={false} right={<Switch value={!!p?.notifyNewRequests} onValueChange={(v) => toggle('notifyNewRequests', v)} trackColor={{ true: colors.sage, false: colors.lineStrong }} />} />
        <ListRow title="Pause new requests" sub="Turn on when you're fully booked" chevron={false} right={<Switch value={!!p?.pauseRequests} onValueChange={(v) => toggle('pauseRequests', v)} trackColor={{ true: colors.sage, false: colors.lineStrong }} />} />
        <ListRow title="Your places" value={String(places.data?.length ?? 0)} onPress={() => router.push('/host/places')} />
        <ListRow title="Your videos" value={String(reels.data?.length ?? 0)} onPress={() => router.push('/host/videos')} />
        <ListRow title="ID verification" value={p?.verificationStatus === 'verified' ? 'Done' : undefined} onPress={() => router.push('/host/setup/verify')} />
        <ListRow title="Fees and payments" value="Free" onPress={() => router.push('/host/payments')} last />
      </Card>
      <Txt v="eyebrow" style={{ marginTop: 24 }}>Help</Txt>
      <Card style={{ marginTop: 10, paddingHorizontal: 16 }}>
        <ListRow icon="help" title="Contact support" onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} />
        <ListRow icon="doc" title="Hosting terms" onPress={() => Linking.openURL('https://stayhail.pk/terms')} last />
      </Card>
      <Button label="Sign out" kind="ghost" icon="logout" block style={{ marginTop: 20 }} onPress={async () => { await signOut(); router.replace('/welcome'); }} />
    </Screen>
  );
}
