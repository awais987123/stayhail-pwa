import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/api';
import { qk } from '@/api/hooks';
import { useAuth } from '@/auth/AuthProvider';
import { colors } from '@/theme/tokens';
import { BrandMark, Button, Field, Icon, Notice, Progress, Row, Screen, TopBar, Txt } from '@/ui';

/** H01–H02 · Let's set up your hosting: about you. Uses the account you're signed in with. */
export default function SetupAbout() {
  const { user, setMode } = useAuth();
  const qc = useQueryClient();
  const [name, setName] = useState(user?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const next = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.becomeHost({ name: name.trim() });
      qc.invalidateQueries({ queryKey: qk.hostProfile });
      router.push('/host/setup/place');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      top={<><TopBar title="Step 1 of 3 · About you" onBack={() => { setMode('traveller'); router.replace('/home'); }} /><Progress step={1} total={3} /></>}
      footer={<Button label="Continue" block disabled={name.trim().length < 2} loading={busy} onPress={next} />}
    >
      <Row gap={8} style={{ marginTop: 16 }}><BrandMark size={22} /><Txt v="small" weight="semibold" color={colors.forest}>StayHail for hosts</Txt></Row>
      <Txt v="title" style={{ marginTop: 10 }} accessibilityRole="header">Let’s set up your hosting</Txt>
      <Txt color={colors.muted} style={{ marginTop: 8 }}>Three short steps, about two minutes. You can stop and finish later.</Txt>
      <View style={{ marginTop: 22, gap: 16 }}>
        <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" hint="Travellers see this name on your offers." />
        <Field label="Email" value={user?.email ?? ''} editable={false} hint="The email you signed in with. Add a mobile number for guests later in your host profile; it's shared only after a booking is confirmed." />
      </View>
      <View style={{ marginTop: 20, gap: 10 }}>
        {['Free to join. No charge for listing, videos or offers.', 'You set your own price for every request.'].map((t) => (
          <Row key={t} gap={10} align="flex-start"><Icon name="check" size={18} color={colors.sage} /><Txt v="small" style={{ flex: 1 }}>{t}</Txt></Row>
        ))}
      </View>
      {error ? <View style={{ marginTop: 14 }}><Notice tone="error">{error}</Notice></View> : null}
    </Screen>
  );
}
