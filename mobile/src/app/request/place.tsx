import { Pressable, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import type { PlaceKind } from '@/api/types';
import { useDraft } from '@/features/requestDraft';
import { RequestStep } from '@/features/RequestStep';
import { kindLabel, kindsLine } from '@/lib/format';
import { colors, radius } from '@/theme/tokens';
import { Icon, Photo, Txt, type DemoKey } from '@/ui';

const KINDS: { kind: PlaceKind; sub: string; demo: DemoKey; alt: string }[] = [
  { kind: 'guest_house', sub: 'Rooms with a host nearby', demo: 'lodge-left', alt: 'wooden houses on a hillside' },
  { kind: 'hotel', sub: 'Reception and services', demo: 'bedroom-warm', alt: 'hotel-style bedroom' },
  { kind: 'holiday_home', sub: 'A whole place to yourselves', demo: 'aframe-view', alt: 'A-frame cabin interior' },
  { kind: 'apartment', sub: 'Kitchen and living space', demo: 'bedroom-city', alt: 'bedroom with a city view' },
];

/** T07 · What kind of place would you prefer? Choose one or more. */
export default function Place() {
  const { draft, set } = useDraft();
  const { width } = useWindowDimensions();
  const w = (Math.min(width, 560) - 48 - 12) / 2;
  const toggle = (k: PlaceKind) => set({ kinds: draft.kinds.includes(k) ? draft.kinds.filter((x) => x !== k) : [...draft.kinds, k] });
  return (
    <RequestStep
      step={4}
      title="What kind of place would you prefer?"
      sub="Choose one or more. More choices usually means more offers."
      next={() => router.push('/request/budget')}
      canNext={draft.kinds.length > 0}
      summary={kindsLine(draft.kinds, false) || 'Choose at least one'}
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {KINDS.map((k) => {
          const on = draft.kinds.includes(k.kind);
          return (
            <Pressable
              key={k.kind}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              aria-checked={on}
              onPress={() => toggle(k.kind)}
              style={{ width: w, borderRadius: radius.lg, borderWidth: 1.5, borderColor: on ? colors.forest : colors.line, backgroundColor: colors.white, overflow: 'hidden' }}
            >
              <Photo demo={k.demo} alt={k.alt} rounded={0} tag={k.kind === 'guest_house' ? 'tl' : 'none'} style={{ height: w * 0.78 }} />
              <View style={{ padding: 12, paddingRight: 40 }}>
                <Txt weight="semibold">{kindLabel[k.kind]}</Txt>
                <Txt v="caption">{k.sub}</Txt>
              </View>
              <View style={{ position: 'absolute', right: 10, bottom: 14, width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: on ? colors.forest : colors.lineStrong, backgroundColor: on ? colors.forest : colors.white, alignItems: 'center', justifyContent: 'center' }}>
                {on ? <Icon name="check" size={14} color={colors.white} strokeWidth={2.4} /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      <Txt v="caption">Example photos only.</Txt>
    </RequestStep>
  );
}
