import { useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBooking, useCancelBooking, useReportPayment } from '@/api/hooks';
import { BookingBill, cancelledByText, ContactCard, ContactLocked, ReportPayment, statusLabel, statusTone } from '@/features/BookingParts';
import { dayLong, plural } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Button, Card, CardSkeleton, Divider, ErrorState, Icon, LinkText, Notice, Photo, Row, Screen, Sheet, Status, TopBar, Txt, demoFor, useToast } from '@/ui';

/** T16 · Booking details: offer accepted (?new=1) → host confirms → pay → confirmed with contact. */
export default function BookingScreen() {
  const { id, new: fresh } = useLocalSearchParams<{ id: string; new?: string }>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const q = useBooking(id);
  const pay = useReportPayment();
  const cancel = useCancelBooking();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const b = q.data;
  if (q.error) return <Screen top={<TopBar />}><ErrorState error={q.error} onRetry={q.refetch} /></Screen>;
  if (!b) return <Screen top={<TopBar />}><CardSkeleton lines={5} /></Screen>;
  const isNew = fresh === '1';
  const hostFirst = b.property.host.name.split(' ')[0];
  const title = isNew ? 'Offer accepted' : b.property.name;
  const cancellable = b.status === 'awaiting_host' || b.status === 'awaiting_payment' || b.status === 'upcoming';

  return (
    <Screen
      edgeToEdge
      padded={false}
      refreshing={q.isRefetching}
      onRefresh={q.refetch}
      footer={<Button label="Go to my trips" kind="secondary" block onPress={() => { router.dismissAll(); router.replace('/trips'); }} />}
    >
      <Photo uri={b.property.photos[0]?.url} demo={demoFor(b.property.id)} alt={b.property.name} rounded={0} tag="tr" tagOffset={insets.top + 12} shade="full" style={{ height: 250 + insets.top, justifyContent: 'flex-end', borderBottomLeftRadius: 28, borderBottomRightRadius: 28 }}>
        {!isNew ? <View style={{ position: 'absolute', top: insets.top + 8, left: 16 }}><Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/trips'))} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' }}><Icon name="back" size={22} /></Pressable></View> : null}
        <View style={{ padding: 24 }}>
          {isNew ? <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}><Icon name="check" color={colors.forest} strokeWidth={2.4} /></View> : null}
          <Txt v="title" color="#FFFFFF">{title}</Txt>
          <Txt v="small" color="rgba(255,255,255,0.92)">{isNew ? `${b.property.name}, ` : ''}{dayLong(b.checkIn)} – {dayLong(b.checkOut)}</Txt>
        </View>
      </Photo>
      <View style={{ paddingHorizontal: 24, paddingTop: 20, gap: 14 }}>
        <Row>
          <View style={{ flex: 1 }}>
            <Txt v="caption">Booking reference</Txt>
            <Txt v="head" style={{ fontSize: 22, letterSpacing: 0.5 }} selectable>{b.reference}</Txt>
          </View>
          <Status label={statusLabel[b.status]} tone={statusTone(b.status)} live={b.status === 'awaiting_host' || b.status === 'awaiting_payment'} />
        </Row>

        {b.status === 'awaiting_host' ? (
          <Notice>{`${hostFirst} has been asked to confirm your stay. You'll be able to pay once they confirm.`}</Notice>
        ) : null}
        {b.status === 'awaiting_payment' ? (
          <ReportPayment
            b={b}
            busy={pay.isPending}
            error={pay.error?.message ?? null}
            onSubmit={async (reference) => {
              try { await pay.mutateAsync({ id: b.id, reference }); toast('Payment reported'); } catch { /* shown in the form */ }
            }}
          />
        ) : null}
        {b.status === 'upcoming' && b.host ? <ContactCard who="Your host" contact={b.host} /> : null}
        {b.status === 'upcoming' && !b.host ? <Notice tone="error">Your booking is confirmed, but we couldn’t load your host’s contact details. Pull down to retry.</Notice> : null}
        {b.status !== 'upcoming' ? <ContactLocked status={b.status} who={hostFirst} /> : null}
        {b.status === 'cancelled' ? <Notice>{`This booking was cancelled${b.cancelledBy ? ` by ${cancelledByText(b.cancelledBy, 'traveller')}` : ''}.`}</Notice> : null}

        <Card style={{ paddingHorizontal: 16 }}>
          <View style={{ paddingVertical: 14 }}><Txt v="caption">Check-in</Txt><Txt>{dayLong(b.checkIn)}</Txt></View>
          <Divider />
          <View style={{ paddingVertical: 14 }}><Txt v="caption">Check-out</Txt><Txt>{dayLong(b.checkOut)}</Txt></View>
          <Divider />
          <View style={{ paddingVertical: 14 }}><Txt v="caption">Guests</Txt><Txt>{plural(b.guests, 'guest')}</Txt></View>
          {b.address ? (
            <>
              <Divider />
              <Row style={{ paddingVertical: 10 }}>
                <View style={{ flex: 1 }}><Txt v="caption">Address</Txt><Txt selectable>{b.address}</Txt></View>
                <LinkText label="Map" onPress={() => Linking.openURL(Platform.select({ ios: `maps:0,0?q=${encodeURIComponent(b.address!)}`, default: `https://maps.google.com/?q=${encodeURIComponent(b.address!)}` })!)} />
              </Row>
            </>
          ) : null}
        </Card>
        <BookingBill b={b} side="traveller" />
        {b.cancellationPolicy ? <Txt v="caption">Cancellation (host’s policy): {b.cancellationPolicy}</Txt> : null}
        {cancellable ? <Button label="Cancel booking" kind="ghost" block onPress={() => setConfirmCancel(true)} /> : null}
      </View>

      <Sheet visible={confirmCancel} onClose={() => setConfirmCancel(false)} title="Cancel this booking?">
        <Txt color={colors.muted}>The host’s cancellation policy applies. This can’t be undone.</Txt>
        {cancel.error ? <Notice tone="error">{cancel.error.message}</Notice> : null}
        <Button label="Yes, cancel booking" block loading={cancel.isPending} onPress={async () => {
          try { await cancel.mutateAsync({ id: b.id, reason: null }); setConfirmCancel(false); toast('Booking cancelled'); } catch { /* shown above */ }
        }} />
        <Button label="Keep booking" kind="ghost" block onPress={() => setConfirmCancel(false)} />
      </Sheet>
    </Screen>
  );
}
