import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { usePublicConfig } from '@/api/hooks';
import { useDraft } from '@/features/requestDraft';
import { RequestStep } from '@/features/RequestStep';
import { colors } from '@/theme/tokens';
import { CardSkeleton, Choice, ErrorState, Field, Photo, Txt, demoForCity } from '@/ui';

/** T04 · Where would you like to go? Cities come from the admin configuration. */
export default function Where() {
  const params = useLocalSearchParams<{ city?: string }>();
  const { draft, set } = useDraft();
  const config = usePublicConfig();
  const [q, setQ] = useState('');

  useEffect(() => {
    if (params.city) set({ city: params.city });
  }, [params.city]); // eslint-disable-line react-hooks/exhaustive-deps

  const cities = useMemo(
    () => (config.data?.cities ?? []).filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase())),
    [config.data, q],
  );

  return (
    <RequestStep step={1} title="Where would you like to go?" next={() => router.push('/request/when')} canNext={!!draft.city}>
      <Field label="City or area" icon="search" placeholder="Search Murree, Hunza…" value={q} onChangeText={setQ} autoCorrect={false} />
      <Txt v="small" weight="semibold" style={{ marginTop: 12 }}>Open for requests</Txt>
      {config.isLoading ? <CardSkeleton /> : null}
      {config.error ? <ErrorState error={config.error} onRetry={config.refetch} /> : null}
      {cities.map((c) => (
        <Choice
          key={c.id}
          title={c.name}
          sub={c.region}
          on={draft.city === c.name}
          onPress={() => set({ city: c.name })}
          left={<Photo demo={demoForCity(c.name)} alt={c.name} tag="none" rounded={12} style={{ width: 52, height: 52 }} />}
        />
      ))}
      {config.data && cities.length === 0 ? (
        <Txt v="small" color={colors.muted}>StayHail isn't taking requests for "{q}" yet. Try a nearby city.</Txt>
      ) : null}
      <View style={{ height: 8 }} />
      <Txt v="caption">City photos are demo images, not taken at these places.</Txt>
    </RequestStep>
  );
}
