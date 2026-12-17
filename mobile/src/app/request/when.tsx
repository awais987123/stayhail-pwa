import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useDraft } from '@/features/requestDraft';
import { RequestStep } from '@/features/RequestStep';
import { dayLong, isoDay, plural } from '@/lib/format';
import { colors, fonts } from '@/theme/tokens';
import { Card, IconButton, Row, Txt } from '@/ui';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** T05 · When are you travelling? Tap a check-in day, then a check-out day. */
export default function When() {
  const { draft, set, nights } = useDraft();
  const today = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }, []);
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));

  const cells = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const lead = (first.getDay() + 6) % 7; // weeks start on Monday
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    return [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1))];
  }, [month]);

  const pick = (d: Date) => {
    const iso = isoDay(d);
    if (!draft.checkIn || draft.checkOut || iso <= draft.checkIn) set({ checkIn: iso, checkOut: null });
    else set({ checkOut: iso });
  };

  const canPrev = month > new Date(today.getFullYear(), today.getMonth(), 1);
  const summary = draft.checkIn && draft.checkOut ? `${plural(nights, 'night')} in ${draft.city ?? 'your city'}` : draft.checkIn ? 'Now choose your check-out day' : 'Choose your check-in day';

  return (
    <RequestStep step={2} title="When are you travelling?" next={() => router.push('/request/who')} canNext={!!draft.checkIn && !!draft.checkOut} summary={summary}>
      <Row gap={12}>
        <Card style={[s.dateBox, !draft.checkOut ? s.dateOn : null]}><Txt v="caption">Check-in</Txt><Txt weight="semibold">{draft.checkIn ? dayLong(draft.checkIn) : 'Add date'}</Txt></Card>
        <Card style={[s.dateBox, draft.checkIn && !draft.checkOut ? s.dateOn : null]}><Txt v="caption">Check-out</Txt><Txt weight="semibold">{draft.checkOut ? dayLong(draft.checkOut) : 'Add date'}</Txt></Card>
      </Row>
      <Row style={{ marginTop: 8 }}>
        <Txt v="section" style={{ flex: 1 }}>{MONTHS[month.getMonth()]} {month.getFullYear()}</Txt>
        <IconButton plain name="back" label="Previous month" color={canPrev ? colors.charcoal : colors.lineStrong} onPress={() => canPrev && setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} />
        <IconButton plain name="forward" label="Next month" onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} />
      </Row>
      <View style={s.grid}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <Txt key={i} v="caption" center style={s.cell}>{d}</Txt>)}
        {cells.map((d, i) => {
          if (!d) return <View key={i} style={s.cell} />;
          const iso = isoDay(d);
          const past = d < today;
          const edge = iso === draft.checkIn || iso === draft.checkOut;
          const inside = !!draft.checkIn && !!draft.checkOut && iso > draft.checkIn && iso < draft.checkOut;
          return (
            <Pressable key={i} disabled={past} onPress={() => pick(d)} accessibilityRole="button" accessibilityLabel={dayLong(iso)} accessibilityState={{ selected: edge, disabled: past }} aria-selected={edge} style={[s.cell, inside ? s.inside : null]}>
              <View style={[s.day, edge ? s.dayOn : null]}>
                <Txt style={{ fontFamily: edge ? fonts.sansSemibold : fonts.sans, fontSize: 15, color: past ? colors.lineStrong : edge ? colors.white : colors.charcoal }}>{d.getDate()}</Txt>
              </View>
            </Pressable>
          );
        })}
      </View>
    </RequestStep>
  );
}

const s = StyleSheet.create({
  dateBox: { flex: 1, padding: 14, gap: 2 },
  dateOn: { borderColor: colors.forest, borderWidth: 1.5 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, height: 46, alignItems: 'center', justifyContent: 'center' },
  inside: { backgroundColor: colors.pale },
  day: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  dayOn: { backgroundColor: colors.forest },
});
