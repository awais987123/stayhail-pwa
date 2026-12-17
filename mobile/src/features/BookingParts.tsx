import { useState } from 'react';
import { Linking, View } from 'react-native';
import type { Booking, BookingStatus, Contact } from '@/api/types';
import { money, plural } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Avatar, Bill, Button, Field, Notice, Row, Surface, Txt } from '@/ui';

/**
 * Shared booking pieces for traveller and host screens.
 *
 * Booking workflow (backend, unchanged):
 *   traveller accepts offer → pending_host_confirmation → host confirms → pending_payment
 *   → traveller reports payment → StayHail confirms payment → confirmed → completed
 * Contact details exist only once the API returns them for a `confirmed` booking.
 */

export const statusLabel: Record<BookingStatus, string> = {
  awaiting_host: 'Waiting for host to confirm',
  awaiting_payment: 'Waiting for payment',
  upcoming: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled',
};
export const statusTone = (s: BookingStatus): 'ok' | 'muted' | 'warn' =>
  s === 'cancelled' || s === 'completed' ? 'muted' : s === 'upcoming' ? 'ok' : 'warn';

/** Bookings that are still in progress (shown under "Upcoming"). */
/** Who cancelled, worded for the person reading it ("you" for their own cancellation). */
export function cancelledByText(by: Booking['cancelledBy'], viewer: 'traveller' | 'host') {
  if (!by) return '';
  if (by === 'stayhail') return 'StayHail';
  if ((by === 'guest' && viewer === 'traveller') || (by === 'host' && viewer === 'host')) return 'you';
  return by === 'host' ? 'the host' : 'the guest';
}
export const isActive = (b: Booking) => b.status === 'awaiting_host' || b.status === 'awaiting_payment' || b.status === 'upcoming';

/** Price breakdown using only the backend's amounts. */
export function BookingBill({ b, side }: { b: Booking; side: 'traveller' | 'host' }) {
  const c = b.currency;
  if (side === 'host') {
    const rows: [string, string][] = [[`${money(b.pricePerNight, c)} × ${plural(b.nights, 'night')}`, money(b.subtotal, c)]];
    if (b.platformFee) rows.push(['StayHail commission', `− ${money(b.platformFee, c)}`]);
    return <Bill rows={rows} totalLabel="Your payout" total={money(b.hostPayable ?? b.subtotal, c)} />;
  }
  const rows: [string, string][] = [[`${money(b.pricePerNight, c)} × ${plural(b.nights, 'night')}`, money(b.subtotal, c)]];
  if (b.fees) rows.push(['StayHail service fee', money(b.fees, c)]);
  return <Bill rows={rows} totalLabel="Total you pay" total={money(b.total, c)} tone="sand" />;
}

/** Shown only when the API has released contact details (booking confirmed). */
export function ContactCard({ who, contact }: { who: string; contact: Contact }) {
  const tel = contact.phone?.replace(/\s/g, '') ?? null;
  return (
    <Surface style={{ padding: 16, gap: 12 }}>
      <Row gap={12}>
        <Avatar name={contact.name} tone="sand" />
        <View style={{ flex: 1 }}>
          <Txt v="caption">{who}</Txt>
          <Txt weight="semibold">{contact.name || who}</Txt>
          {contact.phone ? <Txt v="small" color={colors.muted} selectable>{contact.phone}</Txt> : null}
          {contact.email ? <Txt v="small" color={colors.muted} selectable>{contact.email}</Txt> : null}
        </View>
      </Row>
      {tel ? (
        <Row gap={8}>
          <Button label="Call" icon="phone" small style={{ flex: 1 }} onPress={() => Linking.openURL(`tel:${tel}`)} />
          <Button label="WhatsApp" kind="secondary" small style={{ flex: 1 }} onPress={() => Linking.openURL(`https://wa.me/${tel.replace(/^\+/, '')}`)} />
        </Row>
      ) : (
        <>
          <Txt v="caption">No mobile number on their profile yet, so Call and WhatsApp are unavailable.</Txt>
          {contact.email ? <Button label="Email" kind="secondary" small onPress={() => Linking.openURL(`mailto:${contact.email}`)} /> : null}
        </>
      )}
    </Surface>
  );
}

/** What replaces contact details before confirmation. */
export function ContactLocked({ status, who }: { status: BookingStatus; who: string }) {
  if (status === 'cancelled' || status === 'completed') return null;
  return (
    <Notice icon="lock">
      {`${who}'s phone, email and the exact address are shared once the booking is confirmed (after the host confirms and StayHail confirms the payment).`}
    </Notice>
  );
}

/** Traveller: pay as instructed by StayHail, then report the payment reference. */
export function ReportPayment({ b, busy, error, onSubmit }: { b: Booking; busy: boolean; error: string | null; onSubmit: (reference: string) => void }) {
  const [ref, setRef] = useState('');
  const p = b.payment;
  if (p?.status === 'reported') {
    return <Notice tone="success">{`Payment reported (reference ${p.reference ?? ''}). StayHail is checking it; you'll see the booking as confirmed once it's approved.`}</Notice>;
  }
  return (
    <Surface style={{ padding: 16, gap: 12 }}>
      <Txt weight="semibold">Pay {money(b.total, b.currency)}</Txt>
      <Txt v="small" color={colors.muted}>
        The host has confirmed. Pay the total by bank transfer or mobile wallet as instructed by StayHail, then enter the transaction reference so StayHail can confirm your payment.
      </Txt>
      {p?.status === 'rejected' ? <Notice tone="error">Your last payment could not be confirmed. Please check and report it again.</Notice> : null}
      <Field label="Payment reference" value={ref} onChangeText={setRef} autoCapitalize="characters" placeholder="e.g. JAZZCASH-123456" maxLength={200} error={error} />
      <Button label="I've paid" block loading={busy} loadingLabel="Reporting payment" disabled={ref.trim().length < 3} onPress={() => onSubmit(ref.trim())} />
    </Surface>
  );
}
