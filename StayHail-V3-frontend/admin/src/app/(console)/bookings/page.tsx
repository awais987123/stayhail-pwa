'use client';

import { useState } from 'react';
import { useBookings } from '@/lib/api/hooks';
import type { AdminBooking, BookingStatus } from '@/lib/api/types';
import { day, plural, range, rs } from '@/lib/format';
import { PageHead } from '@/components/AdminShell';
import { ChipGroup, Empty, ErrorState, Modal, Notice, SearchBox, Skeleton, Status, useDebounced } from '@/components/ui';

function BookingStatusCell({ b }: { b: AdminBooking }) {
  if (b.status === 'upcoming') return <Status>Upcoming</Status>;
  if (b.status === 'completed') return <Status>Completed</Status>;
  return <Status tone="muted">Cancelled{b.cancelledBy ? ` by ${b.cancelledBy}` : ''}</Status>;
}

/** A06 · Bookings: confirmed stays. StayHail takes no payment; the price is what the guest pays the host. */
export default function BookingsPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<BookingStatus | ''>('upcoming');
  const list = useBookings(useDebounced(q.trim()), status);
  const items = list.data?.items ?? [];
  const [open, setOpen] = useState<AdminBooking | null>(null);

  return (
    <>
      <PageHead title="Bookings" sub="Stays travellers confirmed with a host.">
        <SearchBox value={q} onChange={setQ} placeholder="Search booking ID or name" />
        <ChipGroup<BookingStatus | ''> label="Status" value={status} onChange={setStatus} options={[
          { value: 'upcoming', label: 'Upcoming' }, { value: 'completed', label: 'Completed' }, { value: 'cancelled', label: 'Cancelled' }, { value: '', label: 'All' },
        ]} />
      </PageHead>
      <div className="adm-section">
        <Notice>StayHail doesn't take payments. The agreed price is what the guest pays the host directly, with no fee.</Notice>
      </div>
      <div className="adm-section">
        {list.isLoading ? <Skeleton rows={6} /> : list.isError ? <div className="adm-card"><ErrorState error={list.error} onRetry={() => list.refetch()} /></div> : items.length === 0 ? (
          <div className="adm-card"><Empty icon="bookings" title="No bookings here" /></div>
        ) : (
          <div className="table-box">
            <table className="table">
              <thead><tr><th>Booking</th><th>Stay</th><th>Guest</th><th>Dates</th><th className="num">Agreed price</th><th>Status</th><th /></tr></thead>
              <tbody>
                {items.map((b) => (
                  <tr key={b.id}>
                    <td className="num">{b.reference}</td>
                    <td><span className="t-strong">{b.property.name}</span><span className="t-caption">{b.host.name}</span></td>
                    <td>{b.traveller.name ?? 'Traveller'}<span className="t-caption">{plural(b.guests, 'guest')}</span></td>
                    <td>{range(b.checkIn, b.checkOut)} · {plural(b.nights, 'night')}</td>
                    <td className="num">{rs(b.total)}</td>
                    <td><BookingStatusCell b={b} /></td>
                    <td className="act"><button type="button" className="row-link" onClick={() => setOpen(b)}>Open</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <Modal open={!!open} title={open?.reference ?? ''} onClose={() => setOpen(null)}>
        {open ? (
          <dl className="dl" style={{ marginTop: 12 }}>
            <div><dt>Stay</dt><dd>{open.property.name}</dd><dd className="t-caption">Host: {open.host.name}</dd></div>
            <div><dt>Guest</dt><dd>{open.traveller.name ?? 'Traveller'} · {plural(open.guests, 'guest')}</dd></div>
            <div><dt>Dates</dt><dd>{day(open.checkIn)} – {day(open.checkOut)} · {plural(open.nights, 'night')}</dd></div>
            <div><dt>Agreed price</dt><dd>{rs(open.total)}, paid to the host directly</dd></div>
            <div><dt>Status</dt><dd><BookingStatusCell b={open} /></dd></div>
            <div><dt>Booked on</dt><dd>{day(open.createdAt)}</dd></div>
          </dl>
        ) : null}
      </Modal>
    </>
  );
}
