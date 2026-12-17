import { View } from 'react-native';
import { router } from 'expo-router';
import { useDraft } from '@/features/requestDraft';
import { RequestStep } from '@/features/RequestStep';
import { rs } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Card, Chip, Notice, RoundBtn, Row, Txt } from '@/ui';

const STEP = 500;
const PRESETS = [6000, 8000, 10000];
const PREFS = ['Parking', 'Heating', 'Hot water', 'Wi-Fi', 'Kitchen', 'Breakfast'];

/** T08 · What would you like to spend? Price per night; offers show the full total. */
export default function Budget() {
  const { draft, set, nights } = useDraft();
  const b = draft.budgetPerNight;
  const toggle = (p: string) => set({ preferences: draft.preferences.includes(p) ? draft.preferences.filter((x) => x !== p) : [...draft.preferences, p] });
  return (
    <RequestStep step={5} title="What would you like to spend?" next={() => router.push('/request/review')} canNext={b >= 1000}>
      <Card style={{ padding: 20, alignItems: 'center', gap: 12 }}>
        <Txt v="small" color={colors.muted}>Per night</Txt>
        <Row gap={16}>
          <RoundBtn icon="minus" label="Lower budget" disabled={b <= 1000} onPress={() => set({ budgetPerNight: b - STEP })} />
          <Txt v="priceLg" style={{ minWidth: 150, textAlign: 'center' }} accessibilityLiveRegion="polite">{rs(b)}</Txt>
          <RoundBtn icon="plus" label="Higher budget" onPress={() => set({ budgetPerNight: b + STEP })} />
        </Row>
        <Row gap={8} style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
          {PRESETS.map((p) => <Chip key={p} label={rs(p)} on={b === p} onPress={() => set({ budgetPerNight: p })} />)}
        </Row>
        {nights ? <Txt v="small" center color={colors.forest}>For {nights} nights that is {rs(b * nights)} before StayHail’s service fee, which is shown on every offer.</Txt> : null}
      </Card>
      <Notice>Hosts send their own prices, so some offers may be a little above or below this.</Notice>
      <Txt v="section" style={{ marginTop: 12 }}>Anything else? (optional)</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {PREFS.map((p) => <Chip key={p} label={p} on={draft.preferences.includes(p)} onPress={() => toggle(p)} />)}
      </View>
    </RequestStep>
  );
}
