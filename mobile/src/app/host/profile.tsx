import { useState } from 'react';
import { Linking, View } from 'react-native';
import { router } from 'expo-router';
import { api } from '@/api';
import { useHostProfile, useHostProperties, useHostReels } from '@/api/hooks';
import { toE164 } from '@/lib/format';
import { useAuth } from '@/auth/AuthProvider';
import { colors } from '@/theme/tokens';
import { Avatar, Button, Card, Field, ListRow, Row, Screen, Sheet, Surface, Icon, TopBar, Txt, Verification, useToast } from '@/ui';

const SUPPORT_EMAIL = process.env.EXPO_PUBLIC_SUPPORT_EMAIL ?? 'support@stayhail.pk';

/** H14 · Host profile */
export default function HostProfile() {
  const { user, setUser, setMode, signOut } = useAuth();
  const profile = useHostProfile();
  const places = useHostProperties();
  const reels = useHostReels();
  const toast = useToast();
  const p = profile.data;
  const [editPhone, setEditPhone] = useState(false);
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const e164 = phone.trim() ? toE164(phone) : null;

  const savePhone = async () => {
    setBusy(true);
    setErr(null);
    try {
      setUser(await api.updateMe({ phone: e164 }));
      setEditPhone(false);
      toast('Saved');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen top={<TopBar />}>
      <Row gap={16}>
        <Avatar name={p?.name ?? user?.name} size={64} />
        <View style={{ flex: 1, gap: 2 }}>
          <Txt v="head">{p?.name ?? user?.name}</Txt>
          <Txt v="small" color={colors.muted}>{user?.email}</Txt>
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
        <ListRow title="Mobile number for guests" sub="Shared only after a booking is confirmed" value={user?.phone ?? 'Not added'} onPress={() => { setPhone(user?.phone ?? ''); setEditPhone(true); }} />
        <ListRow title="Your places" value={String(places.data?.length ?? 0)} onPress={() => router.push('/host/places')} />
        <ListRow title="Your videos" value={String(reels.data?.length ?? 0)} onPress={() => router.push('/host/videos')} />
        <ListRow title="ID verification" value={p?.verificationStatus === 'verified' ? 'Done' : undefined} onPress={() => router.push('/host/setup/verify')} />
        <ListRow title="Fees and payments" onPress={() => router.push('/host/payments')} last />
      </Card>
      <Txt v="eyebrow" style={{ marginTop: 24 }}>Help</Txt>
      <Card style={{ marginTop: 10, paddingHorizontal: 16 }}>
        <ListRow icon="help" title="Contact support" onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} />
        <ListRow icon="doc" title="Hosting terms" onPress={() => Linking.openURL('https://stayhail.pk/terms')} last />
      </Card>
      <Button label="Sign out" kind="ghost" icon="logout" block style={{ marginTop: 20 }} onPress={async () => { await signOut(); router.replace('/welcome'); }} />

      <Sheet visible={editPhone} onClose={() => setEditPhone(false)} title="Mobile number for guests">
        <Field
          label="Mobile number"
          value={phone}
          onChangeText={(t) => { setPhone(t); setErr(null); }}
          keyboardType="phone-pad"
          placeholder="0300 1234567"
          error={phone.trim() && !e164 ? 'Enter a Pakistani mobile like 0300 1234567, or an international number starting with +.' : err}
          hint="Guests can Call or WhatsApp you once their booking is confirmed."
        />
        <Button label="Save" block loading={busy} disabled={!!phone.trim() && !e164} onPress={savePhone} />
      </Sheet>
    </Screen>
  );
}
