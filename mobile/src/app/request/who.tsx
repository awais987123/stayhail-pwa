import { router } from 'expo-router';
import { useDraft } from '@/features/requestDraft';
import { RequestStep } from '@/features/RequestStep';
import { guestsLine } from '@/lib/format';
import { Card, Choice, Divider, Stepper } from '@/ui';

/** T06 · Who's coming along? */
export default function Who() {
  const { draft, set } = useDraft();
  return (
    <RequestStep step={3} title="Who's coming along?" next={() => router.push('/request/place')} canNext={draft.adults > 0} summary={guestsLine(draft)}>
      <Card style={{ paddingHorizontal: 18 }}>
        <Stepper label="Adults" sub="13 and older" value={draft.adults} min={1} onChange={(adults) => set({ adults })} />
        <Divider />
        <Stepper label="Children" sub="2 to 12" value={draft.children} onChange={(children) => set({ children })} />
        <Divider />
        <Stepper label="Infants" sub="Under 2" value={draft.infants} max={6} onChange={(infants) => set({ infants })} />
      </Card>
      <Choice title="We're travelling as a family" sub="Family-only hosts will see your request too" on={draft.family} onPress={() => set({ family: !draft.family })} />
    </RequestStep>
  );
}
