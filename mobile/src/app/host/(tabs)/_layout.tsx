import { Redirect, Tabs } from 'expo-router';
import { useAuth } from '@/auth/AuthProvider';
import { useHostRequests } from '@/api/hooks';
import { TabBar } from '@/ui';

export default function HostTabs() {
  const { status } = useAuth();
  const requests = useHostRequests();
  if (status === 'signedOut') return <Redirect href="/welcome" />;
  const fresh = (requests.data ?? []).some((r) => !r.myOfferId);
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(p) => (
        <TabBar
          {...p}
          items={[
            { name: 'index', label: 'Home', icon: 'home', iconOn: 'homeFilled' },
            { name: 'requests', label: 'Requests', icon: 'message', badge: fresh },
            { name: 'bookings', label: 'Bookings', icon: 'bookings' },
            { name: 'places', label: 'Places', icon: 'places' },
            { name: 'videos', label: 'Videos', icon: 'videos' },
          ]}
        />
      )}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="requests" options={{ title: 'Requests' }} />
      <Tabs.Screen name="bookings" options={{ title: 'Bookings' }} />
      <Tabs.Screen name="places" options={{ title: 'Places' }} />
      <Tabs.Screen name="videos" options={{ title: 'Videos' }} />
    </Tabs>
  );
}
