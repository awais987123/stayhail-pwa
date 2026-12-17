import { useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { normalisePhone } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { BrandMark, Button, DemoBanner, Field, Icon, LinkText, Photo, Row, Txt } from '@/ui';

/** T01 · Welcome and sign in */
export default function Welcome() {
  const insets = useSafeAreaInsets();
  const { setPendingPhone } = useAuth();
  const [phone, setPhone] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = normalisePhone(phone);
  const invalid = touched && !n.valid;

  const submit = async () => {
    setTouched(true);
    if (!n.valid) return;
    setBusy(true);
    setError(null);
    try {
      await api.requestCode(n.e164);
      setPendingPhone(n.e164);
      router.push('/code');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'We could not send a code. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.ivory }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <Photo demo="lodge-tall" alt="wooden chalets on a hillside" rounded={0} tag="tr" tagOffset={insets.top + 12} shade="top" style={{ height: 316 + insets.top, borderBottomLeftRadius: 32, borderBottomRightRadius: 32 }}>
          <View style={{ position: 'absolute', top: insets.top + 20, left: 24 }}>
            <Row gap={8}><BrandMark color="#FFFFFF" size={24} /><Txt v="head" color="#FFFFFF">StayHail</Txt></Row>
          </View>
        </Photo>
        <DemoBanner />
        <View style={{ flex: 1, paddingHorizontal: 24, paddingTop: 24, gap: 12 }}>
          <Txt v="title" accessibilityRole="header">Request a stay.{'\n'}Get offers.</Txt>
          <Txt color={colors.muted}>Tell hosts what you need once. They send you their prices, and you choose.</Txt>
          <Row gap={8}><Icon name="check" size={18} color={colors.forest} /><Txt v="small" color={colors.forest}>Free for travellers and hosts. No booking fees.</Txt></Row>
          <View style={{ marginTop: 12 }}>
            <Field
              label="Mobile number"
              prefix="+92"
              placeholder="300 1234567"
              keyboardType="phone-pad"
              autoComplete="tel"
              value={phone}
              onChangeText={(t) => { setPhone(t); setError(null); }}
              onBlur={() => setTouched(true)}
              onSubmitEditing={submit}
              error={invalid ? 'Enter a 10-digit mobile number starting with 3, like 300 1234567.' : error}
              hint="We'll text you a code to sign in. No password needed."
            />
          </View>
          <View style={{ flex: 1, minHeight: 20 }} />
          <Button label="Continue" block loading={busy} loadingLabel="Sending your code" onPress={submit} />
          <Txt v="caption" center>
            By continuing you agree to our{' '}
            <Txt v="caption" color={colors.forest} style={{ textDecorationLine: 'underline' }} onPress={() => Linking.openURL('https://stayhail.pk/terms')}>Terms</Txt> and{' '}
            <Txt v="caption" color={colors.forest} style={{ textDecorationLine: 'underline' }} onPress={() => Linking.openURL('https://stayhail.pk/privacy')}>Privacy Policy</Txt>.
          </Txt>
          <View style={{ alignItems: 'center' }}>
            <LinkText label="Have a place to rent out? Start hosting" color={colors.forest} onPress={submit} />
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
