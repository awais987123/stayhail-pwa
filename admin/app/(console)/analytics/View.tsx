'use client';

import { useState } from 'react';
import { useAnalytics, useReelStorage, useReels } from '@/lib/api/hooks';
import type { AnalyticsRange } from '@/lib/api/types';
import { bytes, day, pct } from '@/lib/format';
import { PageHead } from '@/components/AdminShell';
import { ErrorState, Seg, Skeleton } from '@/components/ui';

const LABEL: Record<AnalyticsRange, string> = { '30d': 'Last 30 days', '6w': 'Last 6 weeks', '3m': 'Last 3 months', all: 'All time' };
const rate = (x: number | null) => (x === null ? '–' : pct(x));

/** A09 · Analytics: the marketplace funnel, counted by the database function get_funnel_metrics. No paid analytics service. */
export default function AnalyticsPage() {
  const [range, setRange] = useState<AnalyticsRange>('30d');
  const a = useAnalytics(range);
  const live = useReels('approved');
  const storage = useReelStorage();
  const d = a.data;

  return (
    <>
      <PageHead title="Analytics" sub={`${LABEL[range]} · requests created in this period · all cities`}>
        <Seg label="Period" value={range} onChange={setRange} options={[{ value: '30d', label: '30 days' }, { value: '6w', label: '6 weeks' }, { value: '3m', label: '3 months' }, { value: 'all', label: 'All time' }]} />
      </PageHead>
      {a.isError ? <div className="adm-card adm-section"><ErrorState error={a.error} onRetry={() => a.refetch()} /></div> : !d ? <div className="adm-section"><Skeleton rows={6} /></div> : (
        <>
          <section className="kpis adm-section">
            <div className="kpi"><span className="t-caption">Requests sent</span><b>{d.requests.toLocaleString('en-US')}</b><span className="t-caption">{range === 'all' ? 'since launch' : `since ${day(d.since)}`}</span></div>
            <div className="kpi"><span className="t-caption">Requests that got an offer</span><b>{rate(d.offerCoverage)}</b><span className="t-caption">{rate(d.multiOfferRate)} got two or more</span></div>
            <div className="kpi"><span className="t-caption">Time to first offer</span><b>{d.avgMinutesToFirstOffer === null ? '–' : d.avgMinutesToFirstOffer < 60 ? `${Math.round(d.avgMinutesToFirstOffer)} min` : `${(d.avgMinutesToFirstOffer / 60).toFixed(1)} hr`}</b><span className="t-caption">average</span></div>
            <div className="kpi"><span className="t-caption">Offered requests that booked</span><b>{rate(d.offerToBooking)}</b><span className="t-caption">{d.confirmedBookings} confirmed or completed</span></div>
          </section>
          <section className="adm-grid adm-section">
            <div className="adm-card">
              <h2 className="t-section">Hosts</h2>
              <div style={{ marginTop: 8 }}>
                <div className="city-row"><span>Requests matched to at least one host</span><b>{rate(d.matchCoverage)}</b></div>
                <div className="city-row"><span>Matched requests a host responded to</span><b>{rate(d.hostResponseRate)}</b></div>
                <div className="city-row"><span>Hosts who offered on more than one request</span><b>{d.repeatHosts}</b></div>
              </div>
            </div>
            <div className="adm-card">
              <h2 className="t-section">Bookings</h2>
              <div style={{ marginTop: 8 }}>
                <div className="city-row"><span>Confirmed or completed</span><b>{d.confirmedBookings}</b></div>
                <div className="city-row"><span>Cancelled</span><b>{d.cancelledBookings}</b></div>
                <div className="city-row"><span>Cancellation rate</span><b>{rate(d.cancellationRate)}</b></div>
              </div>
            </div>
          </section>
          <section className="adm-grid adm-section">
            <div className="adm-card">
              <h2 className="t-section">Reels</h2>
              <div style={{ marginTop: 8 }}>
                <div className="city-row"><span>Live in the feed now</span><b>{live.data ? live.data.items.length : '–'}</b></div>
                <div className="city-row"><span>Video storage used</span><b>{storage.data ? `${bytes(storage.data.totalBytes)} of ${bytes(storage.data.quotaBytes)}` : '–'}</b></div>
              </div>
            </div>
            <div className="adm-card">
              <h2 className="t-section">Not tracked yet</h2>
              <p className="t-small t-muted" style={{ marginTop: 8 }}>Weekly trends, per-city breakdowns and requests started from a video are not recorded by the API yet, so they are not shown.</p>
            </div>
          </section>
          <p className="foot-note">Counted from StayHail&apos;s own database. Nothing is estimated.</p>
        </>
      )}
    </>
  );
}
