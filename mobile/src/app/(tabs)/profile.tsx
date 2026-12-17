import { useState } from 'react';
import { Linking, View } from 'react-native';
import { router } from 'expo-router';
import { api } from '@/api';
import { useSaved } from '@/api/hooks';
import { useAuth } from '@/auth/AuthProvider';
import { colors } from '@/theme/tokens';
import { toE164 } from '@/lib/format';
import { Avatar, Button, Card, Field, Icon, ListRow, Row, Screen, Segmented, Sheet, Surface, Txt, useToast } from '@/ui';

const SUPPORT_EMAIL = process.env.EXPO_PUBLIC_SUPPORT_EMAIL ?? 'support@stayhail.pk';

/** T19 · Profile: only things that really work. */
export default function Profile() {
  const { user, setUser, signOut, setMode } = useAuth();
  const saved = useSaved();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [formError, setFormError] = useState<string | null>(null);
  const phoneE164 = phone.trim() ? toE164(phone) : null;
  const phoneInvalid = !!phone.trim() && !phoneE164;
  const [busy, setBusy] = useState(false);
  const lang = user?.language ?? 'en';
  const isHost = user?.roles.includes('host');

  const saveName = async () => {
    setBusy(true);
    setFormError(null);
    try {
      setUser(await api.updateMe({ name: name.trim(), phone: phoneE164 }));
      setEditing(false);
      toast('Saved');
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Could not save. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const setLang = async (language: 'en' | 'ur' | 'roman_ur') => {
    if (!user) return;
    setUser({ ...user, language });
    try { await api.updateMe({ language }); } catch { toast('Could not save your language', 'alert'); }
  };

  return (
    <Screen>
      <Txt v="title" style={{ marginTop: 16 }} accessibilityRole="header">Profile</Txt>
      <Row gap={16} style={{ marginTop: 18 }}>
        <Avatar name={user?.name} size={64} />
        <View style={{ flex: 1 }}>
          <Txt v="section">{user?.name ?? 'Add your name'}</Txt>
          <Txt v="small" color={colors.muted}>{user?.email}</Txt>
          <Row gap={6}><Icon name="shield" size={16} color={colors.sage} /><Txt v="caption" color={colors.forest}>Email verified</Txt></Row>
          {!user?.phone ? <Txt v="caption" color={colors.terraInk}>Add a mobile number so your host can reach you after a booking is confirmed.</Txt> : null}
        </View>
      </Row>

      <Surface style={{ marginTop: 20, padding: 16 }} onPress={() => { setMode('host'); router.replace(isHost ? '/host' : '/host/setup'); }} accessibilityLabel="Switch to hosting">
        <Row gap={12}>
          <Icon name="swap" color={colors.forest} />
          <View style={{ flex: 1 }}>
            <Txt weight="semibold" color={colors.forest}>{isHost ? 'Switch to hosting' : 'Host your place on StayHail'}</Txt>
            <Txt v="caption" color={colors.forest}>{isHost ? 'Answer requests and manage your places' : 'Free to join. Get requests from travellers.'}</Txt>
          </View>
          <Icon name="forward" size={20} color={colors.forest} />
        </Row>
      </Surface>

      <Txt v="eyebrow" style={{ marginTop: 24 }}>Your account</Txt>
      <Card style={{ marginTop: 10, paddingHorizontal: 16 }}>
        <ListRow icon="profile" title="Personal information" onPress={() => setEditing(true)} />
        <ListRow icon="trips" title="My trips" onPress={() => router.push('/trips')} />
        <ListRow icon="heart" title="Saved stays" value={saved.data ? String(saved.data.length) : undefined} onPress={() => router.push('/home')} last />
      </Card>

      <Txt v="eyebrow" style={{ marginTop: 24 }}>Preferences</Txt>
      <Card style={{ marginTop: 10, padding: 16, gap: 12 }}>
        <Txt v="small" color={colors.muted}>Language</Txt>
        <Segmented value={lang} onChange={setLang} options={[{ value: 'en', label: 'English' }, { value: 'ur', label: 'اردو' }, { value: 'roman_ur', label: 'Roman Urdu' }]} />
        <Txt v="caption">Urdu and Roman Urdu screens follow as translations are added.</Txt>
      </Card>

      <Txt v="eyebrow" style={{ marginTop: 24 }}>Help</Txt>
      <Card style={{ marginTop: 10, paddingHorizontal: 16 }}>
        <ListRow icon="help" title="Contact support" onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} />
        <ListRow icon="lock" title="Privacy" onPress={() => Linking.openURL('https://stayhail.pk/privacy')} />
        <ListRow icon="doc" title="Terms" onPress={() => Linking.openURL('https://stayhail.pk/terms')} last />
      </Card>

      <Button label="Sign out" kind="ghost" icon="logout" block style={{ marginTop: 20 }} onPress={async () => { await signOut(); router.replace('/welcome'); }} />

      <Sheet visible={editing} onClose={() => setEditing(false)} title="Personal information">
        <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" hint="Shared with the other party only once a booking is confirmed." />
        <Field label="Email" value={user?.email ?? ''} editable={false} hint="You sign in with this email." />
        <Field
          label="Mobile number (optional)"
          value={phone}
          onChangeText={(t) => { setPhone(t); setFormError(null); }}
          keyboardType="phone-pad"
          autoComplete="tel"
          placeholder="0300 1234567"
          error={phoneInvalid ? 'Enter a Pakistani mobile like 0300 1234567, or an international number starting with +.' : formError}
          hint="Shared only after a booking is confirmed, for Call and WhatsApp."
        />
        <Button label="Save" block loading={busy} disabled={!name.trim() || phoneInvalid} onPress={saveName} />
      </Sheet>
    </Screen>
  );
}
