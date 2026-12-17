import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useCancelBooking, useHostBooking, useHostConfirmBooking } from '@/api/hooks';
import { BookingBill, cancelledByText, ContactCard, ContactLocked, statusLabel, statusTone } from '@/features/BookingParts';
import { dayLong, plural } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Button, Card, CardSkeleton, Divider, ErrorState, Notice, Row, Screen, Sheet, Status, TopBar, Txt, useToast } from '@/ui';

/** H10 · Booking for the host: confirm → guest pays → StayHail confirms → contact shared. */
export default function HostBooking() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useHostBooking(id);
  const confirm = useHostConfirmBooking();
  const cancel = useCancelBooking();
  const toast = useToast();
  const [confirmCancel, setConfirmCancel] = useState(false);
  if (q.error) return <Screen top={<TopBar />}><ErrorState error={q.error} onRetry={q.refetch} /></Screen>;
  const b = q.data;
  if (!b) return <Screen top={<TopBar />}><CardSkeleton lines={5} /></Screen>;
  const guest = b.traveller?.name?.split(' ')[0] || 'Your guest';
  const heading =
    b.status === 'awaiting_host' ? 'Confirm this booking' :
    b.status === 'awaiting_payment' ? 'Waiting for payment' :
    b.status === 'upcoming' ? `${guest} is booked` :
    b.status === 'completed' ? 'Completed stay' : 'Cancelled booking';

  return (
    <Screen top={<TopBar />} refreshing={q.isRefetching} onRefresh={q.refetch} footer={<Button label="Go to bookings" kind="secondary" block onPress={() => router.replace('/host/bookings')} />}>
      <Row style={{ marginTop: 8 }}>
        <View style={{ flex: 1 }} />
        <Status label={statusLabel[b.status]} tone={statusTone(b.status)} live={b.status === 'awaiting_host'} />
      </Row>
      <Txt v="title" style={{ marginTop: 8 }} accessibilityRole="header">{heading}</Txt>
      <Txt color={colors.muted} style={{ marginTop: 6 }}>{b.property.name} · {dayLong(b.checkIn)} – {dayLong(b.checkOut)}. Booking <Txt weight="semibold" color={colors.forest}>{b.reference}</Txt>.</Txt>

      <View style={{ marginTop: 18, gap: 12 }}>
        {b.status === 'awaiting_host' ? (
          <>
            <Notice>A traveller accepted your offer. Confirm only if your place is still free on these dates. After you confirm, the guest pays and StayHail confirms the payment.</Notice>
            {confirm.error ? <Notice tone="error">{confirm.error.message}</Notice> : null}
            <Button label="Confirm booking" icon="check" block loading={confirm.isPending} loadingLabel="Confirming" onPress={async () => {
              try { await confirm.mutateAsync(b.id); toast('Booking confirmed. Waiting for payment.'); } catch { /* shown above */ }
            }} />
          </>
        ) : null}
        {b.status === 'awaiting_payment' ? (
          <Notice>{b.payment?.status === 'reported' ? 'The guest has reported their payment. StayHail is checking it.' : 'You confirmed. The guest now pays, and StayHail confirms the payment.'}</Notice>
        ) : null}
        {b.status === 'upcoming' && b.traveller ? <ContactCard who="Guest contact" contact={b.traveller} /> : null}
        {b.status === 'upcoming' && !b.traveller ? <Notice tone="error">The booking is confirmed, but we couldn’t load the guest’s contact details. Pull down to retry.</Notice> : null}
        {b.status !== 'upcoming' ? <ContactLocked status={b.status} who="The guest" /> : null}
        {b.status === 'cancelled' ? <Notice>{`Cancelled${b.cancelledBy ? ` by ${cancelledByText(b.cancelledBy, 'host')}` : ''}.`}</Notice> : null}
      </View>

      <Card style={{ marginTop: 14, paddingHorizontal: 16 }}>
        <View style={{ paddingVertical: 14 }}><Txt v="caption">Stay</Txt><Txt>{dayLong(b.checkIn)} – {dayLong(b.checkOut)} · {plural(b.nights, 'night')}</Txt></View>
        <Divider />
        <View style={{ paddingVertical: 14 }}><Txt v="caption">Guests</Txt><Txt>{plural(b.guests, 'guest')}</Txt></View>
      </Card>
      <Txt v="section" style={{ marginTop: 20 }}>Your earnings</Txt>
      <View style={{ marginTop: 10 }}><BookingBill b={b} side="host" /></View>
      <Txt v="caption" style={{ marginTop: 10 }}>The guest pays StayHail; StayHail pays out your earnings after deducting its commission.</Txt>
      {b.status === 'awaiting_host' || b.status === 'awaiting_payment' || b.status === 'upcoming' ? (
        <Button label="Cancel booking" kind="ghost" block style={{ marginTop: 12 }} onPress={() => setConfirmCancel(true)} />
      ) : null}

      <Sheet visible={confirmCancel} onClose={() => setConfirmCancel(false)} title="Cancel this booking?">
        <Txt color={colors.muted}>The guest will be told. This can’t be undone.</Txt>
        {cancel.error ? <Notice tone="error">{cancel.error.message}</Notice> : null}
        <Button label="Yes, cancel booking" block loading={cancel.isPending} onPress={async () => {
          try { await cancel.mutateAsync({ id: b.id, reason: null }); setConfirmCancel(false); toast('Booking cancelled'); } catch { /* shown above */ }
        }} />
        <Button label="Keep booking" kind="ghost" block onPress={() => setConfirmCancel(false)} />
      </Sheet>
    </Screen>
  );
}
