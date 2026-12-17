import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useRequest, useRequestOffers } from '@/api/hooks';
import { OfferCard } from '@/features/OfferCard';
import { dayLong, guestsLine, plural } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Button, CardSkeleton, Chip, EmptyState, ErrorState, Screen, Status, TopBar, Txt } from '@/ui';

type Sort = 'total' | 'verified' | 'families';

/** T12 · Offers for your stay. No arithmetic for the traveller: every card shows the total. */
export default function Offers() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const req = useRequest(id);
  const offers = useRequestOffers(id);
  const [sort, setSort] = useState<Sort>('total');

  const list = useMemo(() => {
    let l = (offers.data ?? []).filter((o) => o.status === 'pending' || o.status === 'accepted');
    if (sort === 'verified') l = l.filter((o) => o.property.host.verificationStatus === 'verified');
    if (sort === 'families') l = l.filter((o) => o.property.familiesOnly);
    return [...l].sort((a, b) => a.total - b.total);
  }, [offers.data, sort]);

  const r = req.data;
  return (
    <Screen
      top={<TopBar right={r?.status === 'open' ? <Status label="Still receiving offers" live /> : null} />}
      refreshing={offers.isRefetching}
      onRefresh={offers.refetch}
      footer={(offers.data?.length ?? 0) > 1 ? <Button label="Compare side by side" block onPress={() => router.push(`/requests/${id}/compare`)} /> : undefined}
    >
      <Txt v="title" accessibilityRole="header">{offers.data ? `${plural(offers.data.length, 'offer')} for your stay` : 'Offers for your stay'}</Txt>
      {r ? <Txt v="small" color={colors.muted} style={{ marginTop: 6 }}>{r.city} · {dayLong(r.checkIn)} – {dayLong(r.checkOut)} · {guestsLine(r)}</Txt> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -24, marginTop: 16 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 24 }}>
        <Chip label="Lowest total" on={sort === 'total'} onPress={() => setSort('total')} />
        <Chip label="ID-verified hosts" on={sort === 'verified'} onPress={() => setSort('verified')} />
        <Chip label="Families only" on={sort === 'families'} onPress={() => setSort('families')} />
      </ScrollView>
      <View style={{ gap: 16, marginTop: 16 }}>
        {offers.isLoading ? <CardSkeleton lines={5} /> : null}
        {offers.error ? <ErrorState error={offers.error} onRetry={offers.refetch} /> : null}
        {r && list.map((o) => <OfferCard key={o.id} offer={o} budget={r.budgetPerNight} />)}
        {offers.data && list.length === 0 ? (
          <EmptyState icon="filter" title="No offers match" body="Try another filter, or wait for more hosts to reply." action="Show all" onAction={() => setSort('total')} />
        ) : null}
      </View>
    </Screen>
  );
}
