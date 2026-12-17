import { View } from 'react-native';
import { router } from 'expo-router';
import { useCreateRequest } from '@/api/hooks';
import { useDraft } from '@/features/requestDraft';
import { RequestStep } from '@/features/RequestStep';
import { dayLong, guestsLine, kindLabel, plural, rs } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Card, Field, ListIcon, LinkText, Notice, Row, Surface, Txt, useToast, type IconName } from '@/ui';

/** T09 · Check your request, then send it to hosts. */
export default function Review() {
  const { draft, set, nights, toRequest, reset } = useDraft();
  const create = useCreateRequest();
  const toast = useToast();
  const req = toRequest();

  const send = async () => {
    if (!req) return;
    try {
      const r = await create.mutateAsync(req);
      reset();
      toast('Your stay request has been sent');
      router.dismissAll();
      router.replace(`/requests/${r.id}`);
    } catch { /* message shown below */ }
  };

  const rows: { icon: IconName; label: string; value: string; sub?: string; edit: string }[] = [
    { icon: 'pin', label: 'Destination', value: draft.city ?? 'Not set', edit: '/request/where' },
    { icon: 'calendar', label: 'Dates', value: draft.checkIn && draft.checkOut ? `${dayLong(draft.checkIn)} – ${dayLong(draft.checkOut)}` : 'Not set', sub: nights ? plural(nights, 'night') : undefined, edit: '/request/when' },
    { icon: 'guests', label: 'Guests', value: guestsLine(draft), sub: `${plural(draft.adults, 'adult')}${draft.children ? `, ${plural(draft.children, 'child', 'children')}` : ''}${draft.infants ? `, ${plural(draft.infants, 'infant')}` : ''}`, edit: '/request/who' },
    { icon: 'places', label: 'Kind of place', value: draft.kinds.map((k) => kindLabel[k]).join(', ') || 'Not set', edit: '/request/place' },
    { icon: 'sliders', label: 'Preferences', value: draft.preferences.join(', ') || 'None', edit: '/request/budget' },
  ];

  return (
    <RequestStep step={6} title="Check your request" next={send} nextLabel="Send my request" canNext={!!req} busy={create.isPending}>
      <Card style={{ paddingHorizontal: 16 }}>
        {rows.map((r, i) => (
          <Row key={r.label} gap={14} align="flex-start" style={{ paddingVertical: 14, borderBottomWidth: i < rows.length - 1 ? 1 : 0, borderBottomColor: colors.line }}>
            <ListIcon name={r.icon} />
            <View style={{ flex: 1 }}>
              <Txt v="caption">{r.label}</Txt>
              <Txt weight="semibold">{r.value}</Txt>
              {r.sub ? <Txt v="caption">{r.sub}</Txt> : null}
            </View>
            <LinkText label="Edit" onPress={() => router.navigate(r.edit as any)} />
          </Row>
        ))}
      </Card>
      <Surface style={{ padding: 16 }}>
        <Row><Txt v="section" style={{ flex: 1 }}>Your budget</Txt><LinkText label="Edit" onPress={() => router.navigate('/request/budget')} /></Row>
        {nights ? (
          <Row style={{ marginTop: 8 }}>
            <Txt v="small" color={colors.forest} style={{ flex: 1 }}>Up to {rs(draft.budgetPerNight)} a night × {plural(nights, 'night')}</Txt>
            <Txt v="price" style={{ fontSize: 22 }}>{rs(draft.budgetPerNight * nights)}</Txt>
          </Row>
        ) : (
          <Txt v="small" color={colors.forest} style={{ marginTop: 8 }}>Up to {rs(draft.budgetPerNight)} a night. Add your dates to see the total.</Txt>
        )}
        <Txt v="small" color={colors.forest} style={{ marginTop: 10 }}>StayHail is free to use. Each offer shows the host's full price for your dates, already added up.</Txt>
      </Surface>
      <Field label="A note for hosts (optional)" placeholder="e.g. We arrive late in the evening" multiline value={draft.note} onChangeText={(note) => set({ note })} maxLength={300} />
      <Notice icon="lock">Nothing is booked until you accept an offer. Your name and number stay private until then.</Notice>
      {create.error ? <Notice tone="error">{create.error.message}</Notice> : null}
      {!req ? <Notice tone="warm">A few answers are missing. Use Edit to fill them in.</Notice> : null}
    </RequestStep>
  );
}
