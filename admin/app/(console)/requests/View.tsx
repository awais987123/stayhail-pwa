'use client';

import { useState } from 'react';
import { useRequests } from '@/lib/api/hooks';
import type { AdminRequest, RequestStatus } from '@/lib/api/types';
import { ago, kindLabel, money, plural, range } from '@/lib/format';
import { PageHead } from '@/components/AdminShell';
import { ChipGroup, Empty, ErrorState, Modal, Notice, SearchBox, Skeleton, Status, useDebounced } from '@/components/ui';

type Filter = RequestStatus | 'no_offers' | '';

function RequestStatusCell({ r }: { r: AdminRequest }) {
  if (r.status === 'open') return <Status>{r.offerCount === 0 ? 'Open, no offers yet' : 'Open'}</Status>;
  if (r.status === 'booked') return <Status>Booked</Status>;
  const why = { by_traveller: 'by traveller', expired: 'time ran out' } as const;
  return <Status tone="muted">Closed{r.closedReason ? `, ${why[r.closedReason]}` : ''}</Status>;
}

/** A05 · Requests: every stay request and how many offers it got. Read-only. */
export default function RequestsPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<Filter>('open');
  const list = useRequests(useDebounced(q.trim()), status);
  const items = list.data?.items ?? [];
  const [open, setOpen] = useState<AdminRequest | null>(null);
  const kinds = (r: AdminRequest) => (r.kinds.length ? r.kinds.map((k) => kindLabel[k]).join(', ') : 'Any');

  return (
    <>
      <PageHead title="Requests" sub="Stay requests from travellers, newest first.">
        <SearchBox value={q} onChange={setQ} placeholder="Search city or traveller" />
        <ChipGroup<Filter> label="Status" value={status} onChange={setStatus} options={[
          { value: 'open', label: 'Open' }, { value: 'no_offers', label: 'No offers yet' }, { value: 'booked', label: 'Booked' }, { value: 'closed', label: 'Closed' }, { value: '', label: 'All' },
        ]} />
      </PageHead>
      <div className="adm-section">
        <Notice>Open requests with no offers after 24 hours are worth a look. Nudging hosts in that city is a manual step for now. Showing the newest 200 requests.</Notice>
      </div>
      <div className="adm-section">
        {list.isLoading ? <Skeleton rows={6} /> : list.isError ? <div className="adm-card"><ErrorState error={list.error} onRetry={() => list.refetch()} /></div> : items.length === 0 ? (
          <div className="adm-card"><Empty icon="message" title="No requests here" /></div>
        ) : (
          <div className="table-box">
            <table className="table">
              <thead><tr><th>Trip</th><th>Kind of place</th><th>Budget a night</th><th className="num">Offers</th><th>Status</th><th>Sent</th><th /></tr></thead>
              <tbody>
                {items.map((r) => (
                  <tr key={r.id}>
                    <td><span className="t-strong">{r.city}{r.area ? ` (${r.area})` : ''} · {range(r.checkIn, r.checkOut)}</span><span className="t-caption">{r.traveller.name ?? 'Traveller'} · {plural(r.guests, 'guest')}</span></td>
                    <td>{kinds(r)}</td>
                    <td>{r.budgetPerNight ? `Up to ${money(r.budgetPerNight, r.currency)}` : '–'}</td>
                    <td className="num">{plural(r.offerCount, 'offer')}</td>
                    <td><RequestStatusCell r={r} /></td>
                    <td>{ago(r.createdAt)}</td>
                    <td className="act"><button type="button" className="row-link" onClick={() => setOpen(r)}>Open</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <Modal open={!!open} title={open ? `${open.city} · ${range(open.checkIn, open.checkOut)}` : ''} onClose={() => setOpen(null)}>
        {open ? (
          <dl className="dl" style={{ marginTop: 12 }}>
            <div><dt>Traveller</dt><dd>{open.traveller.name ?? 'Traveller'}</dd></div>
            <div><dt>Guests</dt><dd>{plural(open.guests, 'guest')}</dd></div>
            <div><dt>Nights</dt><dd>{open.nights}</dd></div>
            <div><dt>Kind of place</dt><dd>{kinds(open)}</dd></div>
            <div><dt>Budget</dt><dd>{open.budgetPerNight ? `Up to ${money(open.budgetPerNight, open.currency)} a night` : 'Not given'}</dd></div>
            <div><dt>Offers</dt><dd>{plural(open.offerCount, 'offer')}</dd></div>
            <div><dt>Status</dt><dd><RequestStatusCell r={open} /></dd></div>
            <div><dt>Sent</dt><dd>{ago(open.createdAt)}</dd></div>
          </dl>
        ) : null}
      </Modal>
    </>
  );
}
