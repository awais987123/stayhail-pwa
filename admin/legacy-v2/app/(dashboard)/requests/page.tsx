'use client';

import { Fragment, useEffect, useState } from 'react';

import { Input } from '@/components/ui/Input';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { formatDateTime, offerStatusTone, requestStatusTone } from '@/lib/format';
import { api } from '@/lib/api';
import type { Offer, TravellerRequest } from '@/types/database';

type RequestWithOffers = TravellerRequest & { offers: Offer[] };

export default function RequestsPage() {
  const [rows, setRows] = useState<RequestWithOffers[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      setRows(await api<RequestWithOffers[]>('GET', '/admin/requests').catch(() => []));
      setLoading(false);
    })();
  }, []);

  const filtered = rows.filter((r) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return r.destination_city.toLowerCase().includes(q) || r.id.includes(q);
  });

  return (
    <div>
      <h1 className="text-2xl font-bold text-ink">Requests &amp; offers</h1>
      <p className="mt-1 text-sm text-secondary-text">Inspect matching and offer history; spot spam or stalled requests.</p>

      <div className="mt-4 max-w-sm">
        <Input placeholder="Search by city or request id" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border text-secondary-text">
            <tr>
              <th className="px-4 py-3 font-medium">Destination</th>
              <th className="px-4 py-3 font-medium">Dates</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Offers</th>
              <th className="px-4 py-3 font-medium">Published</th>
            </tr>
          </thead>
          <tbody>
            {!loading && filtered.length === 0 ? (
              <tr>
                <td className="px-4 py-6 text-secondary-text" colSpan={5}>
                  No requests match.
                </td>
              </tr>
            ) : null}
            {filtered.map((r) => (
              <Fragment key={r.id}>
                <tr
                  className="cursor-pointer border-b border-border last:border-0 hover:bg-soft-section"
                  onClick={() => setExpanded(expanded === r.id ? null : r.id)}
                >
                  <td className="px-4 py-3 font-medium text-ink">
                    {r.destination_city}
                    {r.neighbourhood ? `, ${r.neighbourhood}` : ''}
                  </td>
                  <td className="px-4 py-3 text-secondary-text">
                    {r.check_in} → {r.check_out} · {r.guests} guests
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge label={r.status.replace('_', ' ')} tone={requestStatusTone(r.status)} />
                  </td>
                  <td className="px-4 py-3 text-secondary-text">{r.offers.length}</td>
                  <td className="px-4 py-3 text-secondary-text">{formatDateTime(r.created_at)}</td>
                </tr>
                {expanded === r.id ? (
                  <tr className="border-b border-border bg-background last:border-0">
                    <td colSpan={5} className="px-4 py-3">
                      {r.offers.length === 0 ? (
                        <p className="text-sm text-secondary-text">No offers yet.</p>
                      ) : (
                        <div className="space-y-2">
                          {r.offers.map((o) => (
                            <div key={o.id} className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-2">
                              <span className="text-sm text-ink">
                                {o.currency} {o.nightly_price.toLocaleString()}/night · v{o.version} · property {o.property_id.slice(0, 8)}
                              </span>
                              <StatusBadge label={o.status.replace(/_/g, ' ')} tone={offerStatusTone(o.status)} />
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
