import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { api } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { colors } from '@/theme/tokens';
import { Button, LinkText, Notice, OtpInput, Row, Screen, TopBar, Txt, useToast } from '@/ui';

const RESEND_AFTER = 60;

/** T02 · Enter the code we texted */
export default function Code() {
  const { pendingEmail, signIn } = useAuth();
  const toast = useToast();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(RESEND_AFTER);
  const [resent, setResent] = useState(false);

  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const verify = async (value = code) => {
    if (!pendingEmail || value.length < 6) return;
    setBusy(true);
    setError(null);
    try {
      const { token, user } = await api.verifyCode(pendingEmail, value);
      await signIn(token, user);
      router.replace('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : "That code doesn't match. Please check it and try again.");
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (!pendingEmail) return;
    try {
      await api.requestCode(pendingEmail);
      setCode('');
      setError(null);
      setResent(true);
      setLeft(RESEND_AFTER);
      toast('New code sent');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send a new code.');
    }
  };

  if (!pendingEmail) return <Redirect href="/welcome" />;
  const shown = pendingEmail;

  return (
    <Screen top={<TopBar />} footer={<Button label="Confirm" block loading={busy} loadingLabel="Checking" disabled={code.length < 6} onPress={() => verify()} />}>
      <Txt v="title" accessibilityRole="header">Enter your code</Txt>
      <Txt color={colors.muted} style={{ marginTop: 8 }}>
        We emailed a 6-digit code to <Txt weight="semibold" color={colors.forest}>{shown}</Txt>
      </Txt>
      <LinkText label="Change email" onPress={() => (router.canGoBack() ? router.back() : router.replace('/welcome'))} />
      <View style={{ marginTop: 16 }}>
        <OtpInput value={code} error={!!error} onChange={(v) => { setCode(v); setError(null); if (v.length === 6) verify(v); }} />
      </View>
      {error ? <View style={{ marginTop: 16 }}><Notice tone="error">{error}</Notice></View> : null}
      {resent && !error ? (
        <View style={{ marginTop: 16 }}><Notice tone="success">New code sent. It can take up to a minute to arrive (check spam too). Your earlier code no longer works.</Notice></View>
      ) : null}
      <Row style={{ marginTop: 14 }} gap={4}>
        <Txt v="small" color={colors.muted}>Didn’t get it?</Txt>
        {left > 0 ? (
          <Txt v="small" color={colors.muted}>You can ask for a new code in 0:{String(left).padStart(2, '0')}.</Txt>
        ) : (
          <LinkText label="Send a new code" onPress={resend} />
        )}
      </Row>
    </Screen>
  );
}
