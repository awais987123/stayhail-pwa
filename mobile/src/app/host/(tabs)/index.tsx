import { Pressable, View, useWindowDimensions } from 'react-native';
import { Redirect, router } from 'expo-router';
import { useAuth } from '@/auth/AuthProvider';
import { useHostBookings, useHostOffers, useHostProfile, useHostProperties, useHostReels, useHostRequests, usePublicConfig, useUnreadNotifications } from '@/api/hooks';
import { ago, day, greeting, timeLeft, guestsLine, kindLabel, plural, range, rs } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Avatar, BrandMark, Button, Card, CardSkeleton, Icon, IconButton, LinkText, ListIcon, Notice, Row, Screen, Status, Surface, Tag, Txt } from '@/ui';

/** H05 · Host home: what needs attention today. No balance or fees. */
export default function HostHome() {
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const profile = useHostProfile();
  const requests = useHostRequests();
  const offers = useHostOffers();
  const bookings = useHostBookings();
  const places = useHostProperties();
  const reels = useHostReels();
  const config = usePublicConfig();
  const unread = useUnreadNotifications();

  if (profile.error && (profile.error as any).status === 404) return <Redirect href="/host/setup" />;

  const fresh = (requests.data ?? []).filter((r) => !r.myOfferId);
  const top = fresh[0];
  const upcoming = (bookings.data ?? []).filter((b) => b.status === 'upcoming').sort((a, b) => a.checkIn.localeCompare(b.checkIn));
  const inReview = (reels.data ?? []).filter((r) => r.status === 'pending' || r.status === 'processing').length;
  const live = (reels.data ?? []).filter((r) => r.status === 'approved').length;
  const activeOffers = (offers.data ?? []).filter((o) => o.status === 'pending').length;
  const firstName = (profile.data?.name ?? user?.name ?? '').split(' ')[0];
  const half = (Math.min(width, 640) - 48 - 12) / 2;
  const limit = config.data?.requestTimeLimitMinutes;

  const Stat = ({ label, value, sub, to }: { label: string; value: string; sub: string; to: string }) => (
    <Card style={{ width: half, padding: 16 }} onPress={() => router.push(to as any)} accessibilityLabel={`${label}: ${value}`}>
      <Txt v="small" color={colors.muted}>{label}</Txt>
      <Txt v="price" style={{ marginTop: 4 }}>{value}</Txt>
      <Txt v="caption">{sub}</Txt>
    </Card>
  );

  return (
    <Screen refreshing={requests.isRefetching} onRefresh={() => { requests.refetch(); offers.refetch(); bookings.refetch(); reels.refetch(); }}>
      <Row style={{ paddingTop: 8 }} gap={8}>
        <Row gap={8} style={{ flex: 1 }}><BrandMark /><Txt v="head" style={{ fontSize: 22 }}>StayHail</Txt><Tag label="Host" /></Row>
        <IconButton name="bell" label={unread.data ? `Notifications, ${unread.data} unread` : 'Notifications'} badge={!!unread.data} onPress={() => router.push('/notifications')} />
        <Pressable accessibilityRole="button" accessibilityLabel="Host profile" onPress={() => router.push('/host/profile')}><Avatar name={profile.data?.name ?? user?.name} /></Pressable>
      </Row>
      <Txt v="small" color={colors.muted} style={{ marginTop: 22 }}>{greeting()}{firstName ? `, ${firstName}` : ''}</Txt>
      <Txt v="title" style={{ marginTop: 4 }} accessibilityRole="header">
        {requests.isLoading ? 'Your hosting today' : fresh.length ? `${plural(fresh.length, 'traveller is', 'travellers are')} waiting for offers` : 'No new requests right now'}
      </Txt>

      {profile.data?.verificationStatus === 'not_submitted' || profile.data?.verificationStatus === 'rejected' ? (
        <View style={{ marginTop: 16 }}>
          <Notice tone="warm" icon="shield">
            <Txt v="small" color={colors.sandInk}>Add your CNIC so travellers see the “Host ID verified” badge. </Txt>
            <LinkText label="Verify now" onPress={() => router.push('/host/setup/verify')} color={colors.forest} />
          </Notice>
        </View>
      ) : null}

      {requests.isLoading ? <View style={{ marginTop: 20 }}><CardSkeleton lines={4} /></View> : null}
      {top ? (
        <Card raised style={{ marginTop: 20, padding: 20 }}>
          <Row><View style={{ flex: 1 }}><Status label="New request" live /></View><Txt v="caption">{ago(top.createdAt)}</Txt></Row>
          <Txt v="head" style={{ marginTop: 8 }}>{top.family ? `A ${guestsLine(top)}` : `${guestsLine(top)}`} {top.kinds.length === 1 ? `want${top.family ? 's' : ''} a ${kindLabel[top.kinds[0]].toLowerCase()}` : 'looking for a stay'}</Txt>
          <Txt v="small" color={colors.muted} style={{ marginTop: 4 }}>{top.city} · {range(top.checkIn, top.checkOut)} · {plural(top.nights, 'night')}</Txt>
          <Txt v="small" color={colors.forest}>Budget up to {rs(top.budgetPerNight)} a night</Txt>
          {limit && top.closesAt ? <Txt v="small" weight="semibold" color={colors.forest} style={{ marginTop: 10 }}>Closes {timeLeft(top.closesAt)}</Txt> : null}
          <Button label="Make an offer" block style={{ marginTop: 18 }} onPress={() => router.push(`/host/request/${top.id}/offer`)} />
          <View style={{ alignItems: 'center' }}><LinkText label={`See all ${plural(fresh.length, 'request')}`} onPress={() => router.push('/host/requests')} /></View>
        </Card>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 14 }}>
        <Stat label="Active offers" value={String(activeOffers)} sub="Waiting for travellers" to="/host/requests" />
        <Stat label="Upcoming bookings" value={String(upcoming.length)} sub={upcoming[0] ? `Next: ${day(upcoming[0].checkIn)}` : 'None yet'} to="/host/bookings" />
        <Stat label="Properties" value={String(places.data?.length ?? 0)} sub={places.data?.every((p) => p.listed) ? 'Listed and visible' : 'Check your listing'} to="/host/places" />
        <Stat label="Videos in review" value={String(inReview)} sub={`${live} already live`} to="/host/videos" />
      </View>

      <Surface style={{ marginTop: 14, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 }} onPress={() => router.push('/host/videos/new')} accessibilityLabel="Add a short video">
        <ListIcon name="addVideo" tone="white" />
        <View style={{ flex: 1 }}><Txt v="section">Add a short video</Txt><Txt v="small" color={colors.forest}>Travellers discover stays through video.</Txt></View>
        <Icon name="forward" size={20} color={colors.forest} />
      </Surface>
      <Txt v="caption" center style={{ marginTop: 14 }}>Free to join and send offers. StayHail deducts a commission from your payout on confirmed bookings.</Txt>
    </Screen>
  );
}
