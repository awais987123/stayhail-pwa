import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useRequestOffers } from '@/api/hooks';
import type { Offer } from '@/api/types';
import { kindLabel, plural, rs, where } from '@/lib/format';
import { colors, radius } from '@/theme/tokens';
import { Button, CardSkeleton, Chip, Divider, Icon, Photo, Row, Screen, TopBar, Txt, demoFor } from '@/ui';

/** T13 · Compare two offers. The better value in each row is marked. */
export default function Compare() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const offers = useRequestOffers(id);
  const list = useMemo(() => (offers.data ?? []).filter((o) => o.status === 'pending'), [offers.data]);
  const [picked, setPicked] = useState<string[]>([]);
  const ids = picked.length === 2 ? picked : list.slice(0, 2).map((o) => o.id);
  const [a, b] = ids.map((x) => list.find((o) => o.id === x)) as (Offer | undefined)[];
  const [chosen, setChosen] = useState<string | null>(null);

  const toggle = (oid: string) => {
    const cur = picked.length === 2 ? picked : ids;
    if (cur.includes(oid)) return;
    setPicked([cur[1], oid]);
  };

  if (!a || !b) return <Screen top={<TopBar />}>{offers.isLoading ? <CardSkeleton /> : <Txt>You need at least two offers to compare.</Txt>}</Screen>;
  const pick = chosen && [a.id, b.id].includes(chosen) ? chosen : a.id;

  const verified = (o: Offer) => o.property.host.verificationStatus === 'verified';
  const rows: { label: string; cells: [string, string]; better?: 0 | 1 | null; note?: string }[] = [
    { label: `Total for ${plural(a.nights, 'night')}`, cells: [rs(a.total), rs(b.total)], better: a.total === b.total ? null : a.total < b.total ? 0 : 1, note: `${rs(Math.abs(a.total - b.total))} less` },
    { label: 'Where', cells: [where(a.property), where(b.property)] },
    { label: 'Space', cells: [space(a), space(b)] },
    { label: 'Host ID', cells: [verified(a) ? 'Verified by StayHail' : 'Check in progress', verified(b) ? 'Verified by StayHail' : 'Check in progress'], better: verified(a) === verified(b) ? null : verified(a) ? 0 : 1, note: 'Verified' },
    ...(a.cancellationPolicy || b.cancellationPolicy
      ? [{ label: 'Cancellation (set by host)', cells: [a.cancellationPolicy ?? 'Not set by host', b.cancellationPolicy ?? 'Not set by host'] as [string, string] }]
      : []),
  ];
  const amenities = [...new Set([...a.property.amenities, ...b.property.amenities])];

  return (
    <Screen top={<TopBar />} footer={<Button label={`Continue with ${pick === a.id ? short(a) : short(b)}`} block onPress={() => router.push(`/offers/${pick}`)} />}>
      <Txt v="title" accessibilityRole="header">Compare offers</Txt>
      <Txt v="small" color={colors.muted} style={{ marginTop: 6 }}>Pick any two. The better value in each row is marked.</Txt>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -24, marginTop: 14 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 24 }}>
        {list.map((o) => <Chip key={o.id} label={short(o)} on={o.id === a.id || o.id === b.id} onPress={() => toggle(o.id)} />)}
      </ScrollView>
      <Row gap={12} style={{ marginTop: 16 }} align="stretch">
        {[a, b].map((o) => {
          const on = pick === o.id;
          return (
            <Pressable key={o.id} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} onPress={() => setChosen(o.id)} style={{ flex: 1, padding: 6, borderRadius: radius.lg, borderWidth: on ? 2 : 1, borderColor: on ? colors.forest : colors.line, backgroundColor: colors.white }}>
              <Photo uri={o.property.photos[0]?.url} demo={demoFor(o.property.id)} alt={o.property.name} tag="none" rounded={14} style={{ height: 96 }} />
              <Row style={{ padding: 8 }} align="flex-start">
                <Txt v="small" weight="semibold" style={{ flex: 1 }}>{o.property.name}</Txt>
                <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: on ? colors.forest : colors.lineStrong, backgroundColor: on ? colors.forest : colors.white, alignItems: 'center', justifyContent: 'center' }}>
                  {on ? <Icon name="check" size={14} color={colors.white} strokeWidth={2.4} /> : null}
                </View>
              </Row>
            </Pressable>
          );
        })}
      </Row>
      <Txt v="caption" style={{ marginTop: 8 }}>Places without their own photos show demo images.</Txt>
      {rows.map((r) => (
        <View key={r.label} style={{ marginTop: 18 }}>
          <Txt v="small" color={colors.muted}>{r.label}</Txt>
          <Row gap={12} style={{ marginTop: 8 }} align="stretch">
            {r.cells.map((c, i) => (
              <View key={i} style={{ flex: 1, padding: 12, borderRadius: radius.md, backgroundColor: r.better === i ? colors.pale : colors.white }}>
                <Txt v={r.label.startsWith('Total') ? 'section' : 'small'}>{c}</Txt>
                {r.better === i && r.note ? <Txt v="caption" weight="semibold" color={colors.forest}>{r.note}</Txt> : null}
              </View>
            ))}
          </Row>
          <Divider style={{ marginTop: 18 }} />
        </View>
      ))}
      <Txt v="small" color={colors.muted} style={{ marginTop: 18 }}>Has</Txt>
      {amenities.map((m) => (
        <Row key={m} gap={12} style={{ marginTop: 8 }}>
          {[a, b].map((o) => (
            <Row key={o.id} gap={8} style={{ flex: 1, padding: 10 }}>
              <Icon name={o.property.amenities.includes(m) ? 'check' : 'minus'} size={18} color={o.property.amenities.includes(m) ? colors.sage : colors.lineStrong} />
              <Txt v="small" color={o.property.amenities.includes(m) ? colors.charcoal : colors.muted}>{m}</Txt>
            </Row>
          ))}
        </Row>
      ))}
    </Screen>
  );
}

const short = (o: Offer) => o.property.name.split(' ').slice(0, 2).join(' ');
const space = (o: Offer) => [kindLabel[o.property.kind], o.property.bedrooms ? plural(o.property.bedrooms, 'bedroom') : null, o.property.sleeps ? `sleeps ${o.property.sleeps}` : null].filter(Boolean).join(', ');
