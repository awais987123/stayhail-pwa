import { View, ActivityIndicator } from 'react-native';
import { Redirect } from 'expo-router';
import { useAuth } from '@/auth/AuthProvider';
import { colors } from '@/theme/tokens';

/** Entry: sends people to sign in, to travelling, or to hosting. */
export default function Index() {
  const { status, mode } = useAuth();
  if (status === 'loading') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ivory }}>
        <ActivityIndicator color={colors.sage} />
      </View>
    );
  }
  if (status === 'signedOut') return <Redirect href="/welcome" />;
  return <Redirect href={mode === 'host' ? '/host' : '/home'} />;
}
