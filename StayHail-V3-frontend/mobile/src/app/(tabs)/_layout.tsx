import { Redirect, Tabs } from 'expo-router';
import { useAuth } from '@/auth/AuthProvider';
import { TabBar, type TabItem } from '@/ui';

const ITEMS: TabItem[] = [
  { name: 'home', label: 'Home', icon: 'home', iconOn: 'homeFilled' },
  { name: 'explore', label: 'Explore', icon: 'explore' },
  { name: 'trips', label: 'Trips', icon: 'trips' },
  { name: 'profile', label: 'Profile', icon: 'profile' },
];

export default function TravellerTabs() {
  const { status } = useAuth();
  if (status === 'signedOut') return <Redirect href="/welcome" />;
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(p) => <TabBar {...p} items={ITEMS} />}>
      <Tabs.Screen name="home" options={{ title: 'Home' }} />
      <Tabs.Screen name="explore" options={{ title: 'Explore' }} />
      <Tabs.Screen name="trips" options={{ title: 'Trips' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}
