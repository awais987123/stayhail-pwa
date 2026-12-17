'use client';

import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { bookingStatusTone, formatDateTime, formatMoney, paymentStatusTone, payoutStatusTone } from '@/lib/format';
import { api } from '@/lib/api';
import type { Booking, Payment, Payout } from '@/types/database';

type Row = Booking & { payment?: Payment; payout?: Payout };

export default function BookingsPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [payoutRefs, setPayoutRefs] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const bookings = await api<(Booking & { payment: Payment | null; payout: Payout | null })[]>('GET', '/admin/bookings').catch(() => []);
    setRows(bookings.map((b) => ({ ...b, payment: b.payment ?? undefined, payout: b.payout ?? undefined })));
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const confirmPayment = async (bookingId: string) => {
    setBusy(bookingId);
    const ok = await api('POST', `/admin/bookings/${bookingId}/confirm-payment`).then(() => true, () => false);
    if (ok) await load();
    setBusy(null);
  };

  const payOut = async (bookingId: string) => {
    setBusy(bookingId);
    const ok = await api('POST', `/admin/bookings/${bookingId}/payout-paid`, { reference: payoutRefs[bookingId] ?? '' }).then(
      () => true,
      () => false
    );
    if (ok) await load();
    setBusy(null);
  };

  const filtered = rows.filter((r) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return r.confirmation_code.toLowerCase().includes(q) || r.id.includes(q);
  });

  return (
    <div>
      <h1 className="text-2xl font-bold text-ink">Bookings</h1>
      <p className="mt-1 text-sm text-secondary-text">
        Confirm a traveller&apos;s reported payment against your bank/wallet statement, then release the host payout.
      </p>

      <div className="mt-4 max-w-sm">
        <Input placeholder="Search by confirmation code" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <div className="mt-4 space-y-3">
        {!loading && filtered.length === 0 ? <p className="text-sm text-secondary-text">No bookings match.</p> : null}
        {filtered.map((b) => (
          <div key={b.id} className="rounded-xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-medium text-ink">
                  {b.confirmation_code} · {formatMoney(b.total_price, b.currency)}
                </p>
                <p className="text-xs text-secondary-text">
                  {b.check_in} → {b.check_out} · booked {formatDateTime(b.created_at)}
                </p>
              </div>
              <StatusBadge label={b.status.replace(/_/g, ' ')} tone={bookingStatusTone(b.status)} />
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg bg-background p-3">
                <p className="text-xs font-semibold uppercase text-secondary-text">Payment</p>
                {b.payment ? (
                  <>
                    <div className="mt-1 flex items-center gap-2">
                      <StatusBadge label={b.payment.status} tone={paymentStatusTone(b.payment.status)} />
                      <span className="text-sm text-ink">{formatMoney(b.payment.amount, b.payment.currency)}</span>
                    </div>
                    {b.payment.provider_reference ? (
                      <p className="mt-1 text-sm text-ink">
                        Traveller&apos;s reference: <code className="rounded bg-soft-section px-1 py-0.5">{b.payment.provider_reference}</code>
                      </p>
                    ) : null}
                    {b.payment.status === 'reported' ? (
                      <Button className="mt-2" loading={busy === b.id} onClick={() => confirmPayment(b.id)}>
                        Confirm payment received
                      </Button>
                    ) : null}
                  </>
                ) : (
                  <p className="mt-1 text-sm text-secondary-text">No payment record yet (host hasn&apos;t confirmed the booking).</p>
                )}
              </div>

              <div className="rounded-lg bg-background p-3">
                <p className="text-xs font-semibold uppercase text-secondary-text">Host payout</p>
                {b.payout ? (
                  <>
                    <div className="mt-1 flex items-center gap-2">
                      <StatusBadge label={b.payout.status} tone={payoutStatusTone(b.payout.status)} />
                      <span className="text-sm text-ink">{formatMoney(b.payout.amount, b.payout.currency)}</span>
                    </div>
                    {b.payout.status === 'pending' ? (
                      <div className="mt-2 flex gap-2">
                        <Input
                          placeholder="Transfer reference"
                          value={payoutRefs[b.id] ?? ''}
                          onChange={(e) => setPayoutRefs((r) => ({ ...r, [b.id]: e.target.value }))}
                        />
                        <Button loading={busy === b.id} onClick={() => payOut(b.id)}>
                          Mark paid
                        </Button>
                      </div>
                    ) : (
                      b.payout.payout_reference ? <p className="mt-1 text-xs text-secondary-text">Ref: {b.payout.payout_reference}</p> : null
                    )}
                  </>
                ) : (
                  <p className="mt-1 text-sm text-secondary-text">Created once the payment is confirmed.</p>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
