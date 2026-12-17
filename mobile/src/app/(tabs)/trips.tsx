import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useMyBookings, useMyRequests } from '@/api/hooks';
import type { Booking, StayRequest } from '@/api/types';
import { day, guestsLine, plural, range, rs, where, kindsLine } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { cancelledByText, statusLabel } from '@/features/BookingParts';
import {
  ActionPill, Card, CardSkeleton, EmptyState, ErrorState, LinkText, ListRow, Photo, Row, Screen, Segmented, Status, Txt, demoFor, demoForCity,
} from '@/ui';

/** T17 · Trips: requests, and T18 · Trips: bookings (upcoming, past, cancelled). */
export default function Trips() {
  const [tab, setTab] = useState<'requests' | 'bookings'>('requests');
  const requests = useMyRequests();
  const bookings = useMyBookings();
  const active = (requests.data ?? []).filter((r) => r.status === 'open');
  const earlier = (requests.data ?? []).filter((r) => r.status !== 'open');
  const upcoming = (bookings.data ?? []).filter((b) => b.status === 'upcoming' || b.status === 'awaiting_host' || b.status === 'awaiting_payment');
  const past = (bookings.data ?? []).filter((b) => b.status === 'completed');
  const cancelled = (bookings.data ?? []).filter((b) => b.status === 'cancelled');
  const loading = tab === 'requests' ? requests.isLoading : bookings.isLoading;
  const error = tab === 'requests' ? requests.error : bookings.error;

  return (
    <Screen refreshing={requests.isRefetching || bookings.isRefetching} onRefresh={() => { requests.refetch(); bookings.refetch(); }}>
      <Txt v="title" style={{ marginTop: 16 }} accessibilityRole="header">Trips</Txt>
      <View style={{ marginTop: 16 }}>
        <Segmented value={tab} onChange={setTab} options={[{ value: 'requests', label: 'Requests' }, { value: 'bookings', label: 'Bookings' }]} />
      </View>
      {loading ? <View style={{ marginTop: 20 }}><CardSkeleton /></View> : null}
      {error ? <ErrorState error={error} onRetry={() => (tab === 'requests' ? requests.refetch() : bookings.refetch())} /> : null}

      {tab === 'requests' && requests.data ? (
        requests.data.length === 0 ? (
          <EmptyState icon="send" title="No requests yet" body="Tell hosts where and when you want to stay. They'll send you their prices." action="Find a stay" onAction={() => router.push('/request/where')} />
        ) : (
          <>
            {active.length ? <Group title="Active">{active.map((r) => <ActiveRequest key={r.id} r={r} />)}</Group> : null}
            {earlier.length ? (
              <Group title="Earlier">
                <Card style={{ paddingHorizontal: 16 }}>
                  {earlier.map((r, i) => (
                    <ListRow
                      key={r.id}
                      left={<Photo demo={demoForCity(r.city)} alt={r.city} tag="none" rounded={12} style={{ width: 56, height: 56 }} />}
                      title={`${r.city} · ${range(r.checkIn, r.checkOut)}`}
                      sub={r.status === 'booked' ? 'Booked' : r.offerCount ? 'Closed · no offer chosen' : 'Closed · no offers'}
                      onPress={() => router.push(`/requests/${r.id}`)}
                      last={i === earlier.length - 1}
                    />
                  ))}
                </Card>
              </Group>
            ) : null}
          </>
        )
      ) : null}

      {tab === 'bookings' && bookings.data ? (
        bookings.data.length === 0 ? (
          <EmptyState icon="bookings" title="No bookings yet" body="When you accept an offer, your booking shows up here with your host's contact details." />
        ) : (
          <>
            {upcoming.length ? <Group title="Upcoming">{upcoming.map((b) => <UpcomingBooking key={b.id} b={b} />)}</Group> : null}
            {past.length ? <Group title="Past"><BookingList list={past} /></Group> : null}
            {cancelled.length ? <Group title="Cancelled"><BookingList list={cancelled} /></Group> : null}
          </>
        )
      ) : null}
    </Screen>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: 24, gap: 12 }}>
      <Txt v="eyebrow">{title}</Txt>
      {children}
    </View>
  );
}

function ActiveRequest({ r }: { r: StayRequest }) {
  return (
    <Card style={{ padding: 16 }} onPress={() => router.push(`/requests/${r.id}`)} accessibilityLabel={`Request for ${r.city}`}>
      <Row gap={14} align="flex-start">
        <Photo demo={demoForCity(r.city)} alt={r.city} tag="none" rounded={12} style={{ width: 64, height: 64 }} />
        <View style={{ flex: 1, gap: 2 }}>
          <Status label="Receiving offers" live />
          <Txt weight="semibold">{r.city} · {range(r.checkIn, r.checkOut)}</Txt>
          <Txt v="caption">{guestsLine(r)} · {kindsLine(r.kinds)} · up to {rs(r.budgetPerNight)}</Txt>
        </View>
      </Row>
      <Row style={{ marginTop: 14 }}>
        <Txt v="small" weight="semibold" color={colors.forest} style={{ flex: 1 }}>{r.offerCount ? `${plural(r.offerCount, 'offer')} waiting` : 'No offers yet'}</Txt>
        {r.offerCount ? <ActionPill label="Compare offers" dark /> : null}
      </Row>
    </Card>
  );
}

function UpcomingBooking({ b }: { b: Booking }) {
  const days = Math.ceil((+new Date(b.checkIn) - Date.now()) / 86400000);
  return (
    <Card style={{ overflow: 'hidden' }} onPress={() => router.push(`/bookings/${b.id}`)} accessibilityLabel={`Booking at ${b.property.name}`}>
      <Photo uri={b.property.photos[0]?.url} demo={demoFor(b.property.id)} alt={b.property.name} rounded={0} style={{ height: 150 }} />
      <View style={{ padding: 16, gap: 2 }}>
        <Status label={b.status !== 'upcoming' ? statusLabel[b.status] : days > 0 ? `Confirmed · in ${plural(days, 'day')}` : 'Confirmed'} tone={b.status === 'upcoming' ? 'ok' : 'warn'} live={b.status !== 'upcoming'} />
        <Txt weight="semibold">{b.property.name}</Txt>
        <Txt v="caption">{where(b.property)} · {range(b.checkIn, b.checkOut)} · {plural(b.guests, 'guest')}</Txt>
        <Row style={{ marginTop: 8 }}>
          <Txt v="caption" style={{ flex: 1 }}>Ref {b.reference}</Txt>
          <LinkText label={b.status === 'awaiting_payment' ? 'Pay and report' : b.status === 'awaiting_host' ? 'View' : 'Check-in details'} onPress={() => router.push(`/bookings/${b.id}`)} />
        </Row>
      </View>
    </Card>
  );
}

function BookingList({ list }: { list: Booking[] }) {
  return (
    <Card style={{ paddingHorizontal: 16 }}>
      {list.map((b, i) => (
        <ListRow
          key={b.id}
          left={<Photo uri={b.property.photos[0]?.url} demo={demoFor(b.property.id)} alt={b.property.name} tag="none" rounded={12} style={{ width: 56, height: 56 }} />}
          title={b.property.name}
          sub={`${b.property.city} · ${day(b.checkIn)}–${day(b.checkOut)}${b.status === 'cancelled' ? ` · cancelled${b.cancelledBy ? ` by ${cancelledByText(b.cancelledBy, 'traveller')}` : ''}` : ''}`}
          onPress={() => router.push(`/bookings/${b.id}`)}
          last={i === list.length - 1}
        />
      ))}
    </Card>
  );
}
