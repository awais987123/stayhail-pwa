import { View, ActivityIndicator, Text } from 'react-native';
import { Redirect } from 'expo-router';
import { useAuth } from '@/auth/AuthProvider';
import { colors } from '@/theme/tokens';

/** Entry: sends people to sign in, to travelling, or to hosting. */
export default function Index() {
  const { status, mode, reconnecting } = useAuth();
  if (status === 'loading') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ivory }}>
        <ActivityIndicator color={colors.sage} />
        {reconnecting ? (
          <Text accessibilityRole="alert" style={{ marginTop: 14, color: colors.muted, fontSize: 14, textAlign: 'center', paddingHorizontal: 32 }}>
            Can&apos;t reach StayHail right now. Retrying…
          </Text>
        ) : null}
      </View>
    );
  }
  if (status === 'signedOut') return <Redirect href="/welcome" />;
  return <Redirect href={mode === 'host' ? '/host' : '/home'} />;
}
