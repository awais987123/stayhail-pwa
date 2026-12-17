import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/api';
import { qk, usePublicConfig } from '@/api/hooks';
import type { PlaceKind } from '@/api/types';
import { kindLabel } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Button, Card, Chip, Choice, Divider, Field, Notice, Progress, Screen, Stepper, TopBar, Txt } from '@/ui';

const KINDS: { kind: PlaceKind; sub: string }[] = [
  { kind: 'guest_house', sub: 'Rooms in a house I run' },
  { kind: 'hotel', sub: 'A few rooms with reception' },
  { kind: 'holiday_home', sub: 'A whole place for guests' },
  { kind: 'apartment', sub: 'A flat with its own kitchen' },
];
const AMENITIES = ['Heating', 'Parking', 'Hot water', 'Wi-Fi', 'Kitchen', 'Breakfast'];

/** H03 · Your place. Photos can be added afterwards from Places. */
export default function SetupPlace() {
  const config = usePublicConfig();
  const qc = useQueryClient();
  const [kind, setKind] = useState<PlaceKind>('guest_house');
  const [name, setName] = useState('');
  const [area, setArea] = useState('');
  const [city, setCity] = useState<string | null>(null);
  const [bedrooms, setBedrooms] = useState(2);
  const [sleeps, setSleeps] = useState(4);
  const [familiesOnly, setFamiliesOnly] = useState(false);
  const [amenities, setAmenities] = useState<string[]>(['Heating', 'Hot water']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = name.trim().length >= 3 && area.trim().length >= 2 && !!city;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.createProperty({ name: name.trim(), area: area.trim(), city: city!, kind, bedrooms, sleeps, familiesOnly, amenities });
      qc.invalidateQueries({ queryKey: qk.hostProperties });
      router.push('/host/setup/verify');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your place.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen top={<><TopBar title="Step 2 of 3 · Your place" /><Progress step={2} total={3} /></>} footer={<Button label="Continue" block disabled={!ok} loading={busy} onPress={save} />}>
      <Txt v="title" style={{ marginTop: 16 }} accessibilityRole="header">Tell travellers about your place</Txt>
      <Txt v="small" color={colors.muted} style={{ marginTop: 8 }}>You can add photos and a starting price right after this.</Txt>
      <Txt v="small" weight="medium" style={{ marginTop: 20 }}>What do you host?</Txt>
      <View style={{ gap: 8, marginTop: 8 }}>
        {KINDS.map((k) => <Choice key={k.kind} title={kindLabel[k.kind]} sub={k.sub} on={kind === k.kind} onPress={() => setKind(k.kind)} />)}
      </View>
      <View style={{ gap: 16, marginTop: 20 }}>
        <Field label="Name of your place" value={name} onChangeText={setName} placeholder="e.g. Pine View Guest House" />
        <Field label="Area" value={area} onChangeText={setArea} placeholder="e.g. Pindi Point" hint="Travellers only see the area. The exact address is shared after they book." />
      </View>
      <Txt v="small" weight="medium" style={{ marginTop: 16 }}>Which city?</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
        {(config.data?.cities ?? []).map((c) => <Chip key={c.id} label={c.name} on={city === c.name} onPress={() => setCity(c.name)} />)}
      </View>
      <Card style={{ marginTop: 20, paddingHorizontal: 16 }}>
        <Stepper label="Bedrooms" value={bedrooms} min={1} onChange={setBedrooms} />
        <Divider />
        <Stepper label="Sleeps" sub="Most guests at once" value={sleeps} min={1} max={40} onChange={setSleeps} />
      </Card>
      <Txt v="small" weight="medium" style={{ marginTop: 16 }}>What’s there</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
        {AMENITIES.map((a) => <Chip key={a} label={a} on={amenities.includes(a)} onPress={() => setAmenities(amenities.includes(a) ? amenities.filter((x) => x !== a) : [...amenities, a])} />)}
      </View>
      <View style={{ marginTop: 16 }}><Choice title="Families only" sub="Only family requests will reach you" on={familiesOnly} onPress={() => setFamiliesOnly(!familiesOnly)} /></View>
      {error ? <View style={{ marginTop: 14 }}><Notice tone="error">{error}</Notice></View> : null}
    </Screen>
  );
}
