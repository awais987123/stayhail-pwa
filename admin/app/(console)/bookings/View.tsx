'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAdminAction, useBookings } from '@/lib/api/hooks';
import type { AdminBooking, BookingStatus } from '@/lib/api/types';
import { day, money, plural, range } from '@/lib/format';
import { PageHead } from '@/components/AdminShell';
import { Button, ChipGroup, Empty, ErrorState, Modal, Notice, SearchBox, Skeleton, Status, useDebounced, useToast } from '@/components/ui';

type Filter = BookingStatus | 'payment_reported' | '';
const FILTERS: Filter[] = ['payment_reported', 'pending_host_confirmation', 'pending_payment', 'confirmed', 'completed', 'cancelled', ''];

const LABEL: Record<BookingStatus, string> = {
  pending_host_confirmation: 'Waiting for host',
  pending_payment: 'Waiting for payment',
  confirmed: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

function BookingStatusCell({ b }: { b: AdminBooking }) {
  if (b.status === 'pending_payment' && b.payment?.status === 'reported') return <Status tone="warn">Payment reported</Status>;
  if (b.status === 'cancelled') return <Status tone="muted">Cancelled{b.cancelledBy ? ` by ${b.cancelledBy}` : ''}</Status>;
  if (b.status === 'pending_host_confirmation' || b.status === 'pending_payment') return <Status tone="warn">{LABEL[b.status]}</Status>;
  return <Status>{LABEL[b.status]}</Status>;
}

const PAYMENT_LABEL: Record<string, string> = {
  pending: 'Not paid yet', reported: 'Reported by traveller', confirmed: 'Confirmed by StayHail', rejected: 'Rejected', refunded: 'Refunded',
};

/** A06 · Bookings & payments: every booking, its amounts, the payment the traveller reported and the host payout. */
export default function BookingsPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<Filter>('payment_reported');
  // Deep links from the overview, e.g. /bookings?status=pending_host_confirmation
  useEffect(() => {
    const s = new URLSearchParams(window.location.search).get('status') as Filter | null;
    if (s !== null && FILTERS.includes(s)) setStatus(s);
  }, []);
  const list = useBookings(useDebounced(q.trim()), status);
  const items = list.data?.items ?? [];
  const [openId, setOpenId] = useState<string | null>(null);
  const open = items.find((b) => b.id === openId) ?? null;

  return (
    <>
      <PageHead title="Bookings & payments" sub="Newest 200 bookings. Travellers pay StayHail; StayHail pays hosts after deducting its commission.">
        <SearchBox value={q} onChange={setQ} placeholder="Search reference, place or name" />
        <ChipGroup<Filter> label="Status" value={status} onChange={setStatus} options={[
          { value: 'payment_reported', label: 'Payment to check' },
          { value: 'pending_host_confirmation', label: 'Waiting for host' },
          { value: 'pending_payment', label: 'Waiting for payment' },
          { value: 'confirmed', label: 'Confirmed' },
          { value: 'completed', label: 'Completed' },
          { value: 'cancelled', label: 'Cancelled' },
          { value: '', label: 'All' },
        ]} />
      </PageHead>
      <div className="adm-section">
        <Notice>
          There is no payment gateway. A traveller pays by bank transfer or mobile wallet and enters the transaction reference in the app.
          Check that the money arrived, then confirm the payment here: only then does the booking become confirmed and contact details are shared.
        </Notice>
      </div>
      <div className="adm-section">
        {list.isLoading ? <Skeleton rows={6} /> : list.isError ? <div className="adm-card"><ErrorState error={list.error} onRetry={() => list.refetch()} /></div> : items.length === 0 ? (
          <div className="adm-card"><Empty icon="bookings" title="No bookings here" body={status === 'payment_reported' ? 'No payments are waiting to be checked.' : undefined} /></div>
        ) : (
          <div className="table-box">
            <table className="table">
              <thead><tr><th>Booking</th><th>Stay</th><th>Guest</th><th>Dates</th><th className="num">Traveller pays</th><th className="num">Host payout</th><th>Status</th><th /></tr></thead>
              <tbody>
                {items.map((b) => (
                  <tr key={b.id}>
                    <td className="num">{b.reference}</td>
                    <td><span className="t-strong">{b.property.name}</span><span className="t-caption">{b.host.name ?? 'Host'} · {b.property.city}</span></td>
                    <td>{b.traveller.name ?? 'Traveller'}<span className="t-caption">{plural(b.guests, 'guest')}</span></td>
                    <td>{range(b.checkIn, b.checkOut)} · {plural(b.nights, 'night')}</td>
                    <td className="num">{money(b.total, b.currency)}</td>
                    <td className="num">{money(b.hostPayable, b.currency)}</td>
                    <td><BookingStatusCell b={b} /></td>
                    <td className="act"><button type="button" className="row-link" onClick={() => setOpenId(b.id)}>{b.payment?.status === 'reported' ? 'Check payment' : 'Open'}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <BookingModal b={open} onClose={() => setOpenId(null)} />
    </>
  );
}

function BookingModal({ b, onClose }: { b: AdminBooking | null; onClose: () => void }) {
  const toast = useToast();
  const confirm = useAdminAction(api.confirmPayment, ['bookings']);
  const payout = useAdminAction(api.markPayoutPaid, ['bookings']);
  const [ref, setRef] = useState('');
  const [checked, setChecked] = useState(false);
  useEffect(() => { setRef(''); setChecked(false); confirm.reset(); payout.reset(); }, [b?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const canConfirm = !!b && b.status === 'pending_payment' && b.payment?.status === 'reported';
  const canPayout = !!b && (b.status === 'confirmed' || b.status === 'completed') && b.payout?.status === 'pending';

  return (
    <Modal open={!!b} title={b ? `Booking ${b.reference}` : ''} onClose={onClose}
      footer={b ? (
        canConfirm ? (
          <Button small disabled={!checked} busy={confirm.isPending}
            onClick={() => confirm.mutate([b.id], { onSuccess: () => toast('Payment confirmed. The booking is confirmed and contact details are now shared.') })}>Confirm payment</Button>
        ) : canPayout ? (
          <Button small disabled={ref.trim().length < 3} busy={payout.isPending}
            onClick={() => payout.mutate([b.id, ref.trim()], { onSuccess: () => toast('Payout marked as paid.') })}>Mark payout paid</Button>
        ) : <Button kind="secondary" small onClick={onClose}>Close</Button>
      ) : null}>
      {b ? (
        <>
          <dl className="dl" style={{ marginTop: 12 }}>
            <div><dt>Status</dt><dd><BookingStatusCell b={b} /></dd></div>
            <div><dt>Stay</dt><dd>{b.property.name}, {b.property.city}</dd><dd className="t-caption">Host: {b.host.name ?? 'Host'} · guest: {b.traveller.name ?? 'Traveller'} · {plural(b.guests, 'guest')}</dd></div>
            <div><dt>Dates</dt><dd>{day(b.checkIn)} – {day(b.checkOut)} · {plural(b.nights, 'night')}</dd></div>
            <div>
              <dt>Amounts (as stored on the booking)</dt>
              <dd>{money(b.pricePerNight, b.currency)} × {plural(b.nights, 'night')} = {money(b.subtotal, b.currency)}</dd>
              <dd>Traveller service fee: {money(b.fees, b.currency)} · traveller pays <b>{money(b.total, b.currency)}</b></dd>
              <dd>StayHail commission: {money(b.platformFee, b.currency)} · host payout <b>{money(b.hostPayable, b.currency)}</b></dd>
            </div>
            <div>
              <dt>Payment</dt>
              {b.payment ? (
                <>
                  <dd>{PAYMENT_LABEL[b.payment.status] ?? b.payment.status} · {money(b.payment.amount, b.currency)}</dd>
                  {b.payment.reference ? <dd className="t-caption">Reference: <b>{b.payment.reference}</b>{b.payment.provider ? ` · ${b.payment.provider}` : ''}{b.payment.reportedAt ? ` · reported ${day(b.payment.reportedAt)}` : ''}</dd> : null}
                  {b.payment.confirmedAt ? <dd className="t-caption">Confirmed {day(b.payment.confirmedAt)}</dd> : null}
                </>
              ) : <dd className="t-muted">{b.status === 'pending_host_confirmation' ? 'The host has not confirmed yet.' : 'No payment record.'}</dd>}
            </div>
            <div>
              <dt>Host payout</dt>
              {b.payout ? (
                <dd>{b.payout.status === 'paid' ? `Paid${b.payout.paidAt ? ` on ${day(b.payout.paidAt)}` : ''}${b.payout.reference ? ` · ${b.payout.reference}` : ''}` : 'Not paid yet'} · {money(b.payout.amount, b.currency)}</dd>
              ) : <dd className="t-muted">Created when the payment is confirmed.</dd>}
            </div>
            {b.status === 'cancelled' && b.cancellationReason ? <div><dt>Cancellation reason</dt><dd>{b.cancellationReason}</dd></div> : null}
            <div><dt>Booked on</dt><dd>{day(b.createdAt)}</dd></div>
          </dl>
          {canConfirm ? (
            <div className="stack" style={{ gap: 10, marginTop: 16 }}>
              <button type="button" role="checkbox" aria-checked={checked} className={`check${checked ? ' on' : ''}`} onClick={() => setChecked(!checked)}>
                <span className="tick">✓</span>I checked that {money(b.total, b.currency)} arrived with reference {b.payment?.reference ?? '–'}
              </button>
            </div>
          ) : null}
          {canPayout ? (
            <label className="field" style={{ marginTop: 16 }}>
              <span className="label">Payout reference (bank or wallet transaction)</span>
              <input className="input" value={ref} onChange={(e) => setRef(e.target.value)} maxLength={200} placeholder="e.g. IBFT-123456" />
            </label>
          ) : null}
          {confirm.error ? <div style={{ marginTop: 12 }}><Notice tone="error" icon="alert">{(confirm.error as Error).message}</Notice></div> : null}
          {payout.error ? <div style={{ marginTop: 12 }}><Notice tone="error" icon="alert">{(payout.error as Error).message}</Notice></div> : null}
        </>
      ) : null}
    </Modal>
  );
}
