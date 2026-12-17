import { useEffect } from 'react';
import { View } from 'react-native';
import { Stack, SplashScreen, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import { Newsreader_400Regular, Newsreader_500Medium } from '@expo-google-fonts/newsreader';
import { AuthProvider, useAuth } from '@/auth/AuthProvider';
import { LiveNotifications } from '@/features/LiveNotifications';
import { RequestDraftProvider } from '@/features/requestDraft';
import { ToastProvider } from '@/ui';
import { colors } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync().catch(() => {});

const queryClient = new QueryClient({
  defaultOptions: {
    // No retry for client errors, or for a timeout (it already waited 30 s); offline and 5xx retry twice.
    queries: { staleTime: 30_000, retry: (n, e: any) => (e?.code === 'timeout' || (e?.status && e.status < 500) ? false : n < 2) },
  },
});

/** Screens a signed-out visitor may open; everything else needs a session (the API enforces it too). */
const PUBLIC_ROUTES = new Set(['welcome', 'code', 'reels']);

/** A signed-out deep link to a private screen goes to sign-in instead of an error that can never succeed. */
function SignedOutGuard() {
  const { status } = useAuth();
  const segments = useSegments() as string[];
  const first = segments[0];
  useEffect(() => {
    if (status === 'signedOut' && first && !PUBLIC_ROUTES.has(first)) router.replace('/welcome');
  }, [status, first]);
  return null;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Newsreader_400Regular, Newsreader_500Medium });

  useEffect(() => {
    if (fontsLoaded || fontError) SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return <View style={{ flex: 1, backgroundColor: colors.ivory }} />;

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RequestDraftProvider>
            <ToastProvider>
              <StatusBar style="dark" />
              <SignedOutGuard />
              <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.ivory }, animation: 'slide_from_right' }}>
                <Stack.Screen name="reels" options={{ animation: 'fade', contentStyle: { backgroundColor: '#1F2A24' } }} />
              </Stack>
              <LiveNotifications />
            </ToastProvider>
          </RequestDraftProvider>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
