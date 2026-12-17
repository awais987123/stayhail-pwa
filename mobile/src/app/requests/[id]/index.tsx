import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useCloseRequest, usePublicConfig, useRequest, useRequestOffers } from '@/api/hooks';
import { guestsLine, plural, range, rs, where, kindsLine } from '@/lib/format';
import { colors } from '@/theme/tokens';
import {
  Button, Card, CardSkeleton, Divider, EmptyState, ErrorState, Icon, LinkText, ListRow, Photo, Row, Screen, Sheet, Status,
  Surface, TopBar, Txt, demoFor, useToast,
} from '@/ui';

/** T10 · Your request is live, and T11 · No offers yet. Polls for new offers. */
export default function RequestLive() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const req = useRequest(id);
  const offers = useRequestOffers(id);
  const config = usePublicConfig();
  const close = useCloseRequest();
  const toast = useToast();
  const [confirmClose, setConfirmClose] = useState(false);
  const [now, setNow] = useState(Date.now());

  const r = req.data;
  const closesAt = r?.closesAt ? +new Date(r.closesAt) : null;
  useEffect(() => {
    if (!closesAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [closesAt]);

  if (req.error) return <Screen top={<TopBar />}><ErrorState error={req.error} onRetry={req.refetch} /></Screen>;
  if (!r) return <Screen top={<TopBar />}><CardSkeleton lines={4} /></Screen>;

  const list = offers.data ?? [];
  const minsLeft = closesAt ? Math.max(0, Math.ceil((closesAt - now) / 60000)) : null;
  const limit = config.data?.requestTimeLimitMinutes ?? null;
  const closedNoOffers = r.status === 'closed' && list.length === 0;
  const waitingLong = r.status === 'open' && list.length === 0 && Date.now() - +new Date(r.createdAt) > 3 * 3600_000;

  return (
    <Screen
      top={<TopBar right={r.status === 'open' ? <LinkText label="Close request" onPress={() => setConfirmClose(true)} color={colors.terraInk} /> : null} />}
      refreshing={offers.isRefetching}
      onRefresh={() => { req.refetch(); offers.refetch(); }}
      footer={
        list.length ? (
          <>
            <Button label={list.length > 1 ? `Compare ${list.length} offers` : 'View the offer'} block onPress={() => router.push(`/requests/${id}/offers`)} />
            <Txt v="caption" center>New offers appear here as hosts send them.</Txt>
          </>
        ) : undefined
      }
    >
      <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={r.status === 'booked' ? 'check' : r.status === 'closed' ? 'close' : 'check'} color={colors.forest} />
      </View>
      <Txt v="title" style={{ marginTop: 16 }} accessibilityRole="header">
        {r.status === 'open' ? (list.length ? 'Your request is live' : 'No offers yet') : r.status === 'booked' ? 'You booked a stay' : 'Request closed'}
      </Txt>
      <Txt color={colors.muted} style={{ marginTop: 8 }}>
        {r.status === 'open'
          ? list.length ? "We're waiting for hosts to send you their offers." : `We've sent your request to hosts in ${r.city}. Offers usually take a little while.`
          : r.status === 'booked' ? 'See your booking in Trips.' : 'You closed this request without choosing an offer.'}
      </Txt>

      <Card style={{ marginTop: 20, padding: 18 }}>
        <Txt weight="semibold">{r.city} · {range(r.checkIn, r.checkOut)}</Txt>
        <Txt v="small" color={colors.muted}>{guestsLine(r)} · {kindsLine(r.kinds)} · up to {rs(r.budgetPerNight)} a night</Txt>
        <Divider style={{ marginVertical: 14 }} />
        <Row>
          <View style={{ flex: 1 }}><Status label={list.length ? `${plural(list.length, 'offer')} received` : 'Waiting for offers'} live={r.status === 'open'} tone={r.status === 'open' ? 'ok' : 'muted'} /></View>
          {minsLeft != null ? <Txt v="small" color={colors.muted}>Open for {minsLeft >= 120 ? `${Math.floor(minsLeft / 60)} more hours` : `${minsLeft} more min`}</Txt> : null}
        </Row>
        {minsLeft != null && limit ? (
          <View style={{ height: 4, marginTop: 12, borderRadius: 2, backgroundColor: colors.line, overflow: 'hidden' }}>
            <View style={{ height: 4, width: `${Math.min(100, (minsLeft / limit) * 100)}%`, backgroundColor: colors.sage }} />
          </View>
        ) : r.status === 'open' ? (
          <Txt v="small" color={colors.muted} style={{ marginTop: 8 }}>Hosts can keep sending offers until you choose one or close the request.</Txt>
        ) : null}
      </Card>

      {list.length ? (
        <>
          <Txt v="head" style={{ marginTop: 28 }}>Offers so far</Txt>
          <Card style={{ marginTop: 12, paddingHorizontal: 14 }}>
            {list.map((o, i) => (
              <ListRow
                key={o.id}
                title={o.property.name}
                sub={`${where(o.property)} · ${rs(o.pricePerNight)} a night`}
                left={<Photo uri={o.property.photos[0]?.url} demo={demoFor(o.property.id)} alt={o.property.name} tag="none" rounded={12} style={{ width: 56, height: 56 }} />}
                onPress={() => router.push(`/offers/${o.id}`)}
                last={i === list.length - 1}
              />
            ))}
          </Card>
        </>
      ) : offers.isLoading ? (
        <View style={{ marginTop: 20 }}><CardSkeleton /></View>
      ) : closedNoOffers || waitingLong ? (
        <Surface tone="sand" style={{ marginTop: 20, padding: 18, gap: 10 }}>
          <Txt v="section">Make it easier for hosts</Txt>
          <Txt v="small" color={colors.sandInk}>Raising your budget a little or adding nearby areas usually brings more offers.</Txt>
          <Button label="Update my request" small onPress={() => router.push('/request/where')} />
        </Surface>
      ) : (
        <EmptyState icon="clock" title="Waiting for offers" body="You can leave this screen. Offers appear here and on Home as hosts send them." />
      )}

      <Sheet visible={confirmClose} onClose={() => setConfirmClose(false)} title="Close this request?">
        <Txt color={colors.muted}>Hosts won’t be able to send new offers. Offers you already have will close too.</Txt>
        <Button label="Close request" kind="danger" block loading={close.isPending} onPress={async () => {
          await close.mutateAsync(r.id);
          setConfirmClose(false);
          toast('Request closed');
        }} />
        <Button label="Keep it open" kind="ghost" block onPress={() => setConfirmClose(false)} />
      </Sheet>
    </Screen>
  );
}
