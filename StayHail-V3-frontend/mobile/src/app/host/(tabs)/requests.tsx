import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useHostOffers, useHostRequests, usePublicConfig } from '@/api/hooks';
import { ago, guestsLine, kindLabel, plural, range, rs } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Button, Card, CardSkeleton, EmptyState, ErrorState, Row, Screen, Segmented, Status, Txt } from '@/ui';

/** H09 · Requests and my offers. Every request has a visible "Make an offer". */
export default function HostRequests() {
  const [tab, setTab] = useState<'new' | 'offers'>('new');
  const requests = useHostRequests();
  const offers = useHostOffers();
  const config = usePublicConfig();
  const fresh = (requests.data ?? []).filter((r) => !r.myOfferId);
  const limit = config.data?.requestTimeLimitMinutes ?? null;
  const list = limit ? [...fresh].sort((a, b) => (a.closesAt ?? '').localeCompare(b.closesAt ?? '')) : fresh;

  return (
    <Screen refreshing={requests.isRefetching || offers.isRefetching} onRefresh={() => { requests.refetch(); offers.refetch(); }}>
      <Txt v="title" style={{ marginTop: 16 }} accessibilityRole="header">Requests</Txt>
      <View style={{ marginTop: 16 }}>
        <Segmented value={tab} onChange={setTab} options={[{ value: 'new', label: `New · ${fresh.length}` }, { value: 'offers', label: `My offers · ${offers.data?.length ?? 0}` }]} />
      </View>

      {tab === 'new' ? (
        <>
          <Txt v="small" color={colors.muted} style={{ marginTop: 14 }}>{limit ? 'Least time left first.' : 'Newest first. Requests stay open until the traveller chooses an offer.'}</Txt>
          {requests.isLoading ? <View style={{ marginTop: 12 }}><CardSkeleton /></View> : null}
          {requests.error ? <ErrorState error={requests.error} onRetry={requests.refetch} /> : null}
          <View style={{ gap: 12, marginTop: 12 }}>
            {list.map((r) => (
              <Card key={r.id} style={{ padding: 16 }} onPress={() => router.push(`/host/request/${r.id}`)} accessibilityLabel={`Request: ${r.city}, ${range(r.checkIn, r.checkOut)}`}>
                <Status label={limit && r.closesAt ? `Closes ${ago(r.closesAt).replace(' ago', '')}` : `New · ${ago(r.createdAt)}`} live />
                <Txt v="section" style={{ marginTop: 8 }}>{range(r.checkIn, r.checkOut)} · {guestsLine(r)}</Txt>
                <Txt v="small" color={colors.muted}>{r.city} · {r.kinds.map((k) => kindLabel[k].toLowerCase()).join(', ')} · {plural(r.nights, 'night')}{r.preferences.length ? ` · ${r.preferences.join(', ').toLowerCase()}` : ''}</Txt>
                <Txt v="small" color={colors.forest} style={{ marginTop: 2 }}>Budget up to {rs(r.budgetPerNight)} a night</Txt>
                <Row gap={8} style={{ marginTop: 14 }}>
                  <Button label="Make an offer" small style={{ flex: 1 }} onPress={() => router.push(`/host/request/${r.id}/offer`)} />
                  <Button label="Details" kind="secondary" small onPress={() => router.push(`/host/request/${r.id}`)} />
                </Row>
              </Card>
            ))}
          </View>
          {requests.data && list.length === 0 ? <EmptyState icon="message" title="You're all caught up" body="New requests from travellers in your city show up here." /> : null}
          <Txt v="caption" style={{ marginTop: 12 }}>Sending offers is free. StayHail charges no fees.</Txt>
        </>
      ) : (
        <View style={{ gap: 12, marginTop: 16 }}>
          {offers.isLoading ? <CardSkeleton /> : null}
          {(offers.data ?? []).map((o) => (
            <Card key={o.id} style={{ padding: 16 }}>
              <Status
                label={o.status === 'pending' ? 'Waiting for the traveller' : o.status === 'accepted' ? 'Accepted' : o.status === 'declined' ? 'Not chosen' : 'Request closed'}
                tone={o.status === 'pending' || o.status === 'accepted' ? 'ok' : 'muted'}
                live={o.status === 'pending'}
              />
              <Txt v="section" style={{ marginTop: 8 }}>{range(o.request.checkIn, o.request.checkOut)} · {guestsLine(o.request)}</Txt>
              <Txt v="small" color={colors.muted}>{rs(o.pricePerNight)} × {plural(o.nights, 'night')} = {rs(o.total)}</Txt>
            </Card>
          ))}
          {offers.data && offers.data.length === 0 ? <EmptyState icon="send" title="No offers sent yet" body="Offers you send appear here with their status." /> : null}
        </View>
      )}
    </Screen>
  );
}
