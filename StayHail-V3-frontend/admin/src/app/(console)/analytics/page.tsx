'use client';

import { useState } from 'react';
import { useAnalytics } from '@/lib/api/hooks';
import type { AnalyticsRange } from '@/lib/api/types';
import { day, pct } from '@/lib/format';
import { PageHead } from '@/components/AdminShell';
import { ErrorState, Seg, Skeleton } from '@/components/ui';

const LABEL: Record<AnalyticsRange, string> = { '6w': 'Last 6 weeks', '3m': 'Last 3 months', all: 'All time' };

function Bars({ data, soft, label }: { data: { label: string; value: number }[]; soft?: boolean; label: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="bars" role="img" aria-label={`${label}: ${data.map((d) => `${d.label} ${d.value}`).join(', ')}`}>
      {data.map((d) => (
        <span key={d.label} title={`${d.label}: ${d.value}`}>
          <b>{d.value}</b>
          <i className={soft ? 'soft' : undefined} style={{ height: `${Math.max(4, (d.value / max) * 100)}%` }} />
          {d.label}
        </span>
      ))}
    </div>
  );
}

/** A09 · Analytics: counted from StayHail's own database. No paid analytics service. */
export default function AnalyticsPage() {
  const [range, setRange] = useState<AnalyticsRange>('6w');
  const a = useAnalytics(range);
  const d = a.data;
  const change = d && d.requestsSentPrevious ? (d.requestsSent - d.requestsSentPrevious) / d.requestsSentPrevious : null;

  return (
    <>
      <PageHead title="Analytics" sub={`${LABEL[range]} · all cities`}>
        <Seg label="Period" value={range} onChange={setRange} options={[{ value: '6w', label: '6 weeks' }, { value: '3m', label: '3 months' }, { value: 'all', label: 'All time' }]} />
      </PageHead>
      {a.isError ? <div className="adm-card adm-section"><ErrorState error={a.error} onRetry={() => a.refetch()} /></div> : !d ? <div className="adm-section"><Skeleton rows={6} /></div> : (
        <>
          <section className="kpis adm-section">
            <div className="kpi"><span className="t-caption">Requests sent</span><b>{d.requestsSent.toLocaleString('en-US')}</b>
              <span className="t-caption">{change !== null ? `${change >= 0 ? '+' : ''}${Math.round(change * 100)}% on the period before` : 'No earlier period to compare'}</span></div>
            <div className="kpi"><span className="t-caption">Requests that got an offer</span><b>{d.requestsSent ? pct(d.requestsWithOffer / d.requestsSent) : '–'}</b><span className="t-caption">{d.requestsWithOffer} of {d.requestsSent}</span></div>
            <div className="kpi"><span className="t-caption">Offers per request</span><b>{d.offersPerRequestAvg.toFixed(1)}</b><span className="t-caption">median {d.offersPerRequestMedian}</span></div>
            <div className="kpi"><span className="t-caption">Requests that became bookings</span><b>{d.requestsSent ? pct(d.requestsBooked / d.requestsSent) : '–'}</b><span className="t-caption">{d.requestsBooked} bookings</span></div>
          </section>
          <section className="adm-grid adm-section">
            <div className="adm-card"><h2 className="t-section">Requests a week</h2><Bars label="Requests a week" data={d.weekly.map((w) => ({ label: day(w.weekStart), value: w.requests }))} /></div>
            <div className="adm-card"><h2 className="t-section">Requests with at least one offer</h2><Bars soft label="Requests with an offer" data={d.weekly.map((w) => ({ label: day(w.weekStart), value: w.withOffer }))} /></div>
          </section>
          <section className="adm-grid adm-section">
            <div className="adm-card">
              <h2 className="t-section">By city</h2>
              <div style={{ marginTop: 8 }}>
                {d.byCity.map((c) => (
                  <div key={c.city} className="city-row"><span className="t-strong">{c.city}</span><span className="t-muted">{c.requests} requests · {c.offersPerRequest.toFixed(1)} offers each</span></div>
                ))}
              </div>
            </div>
            <div className="adm-card">
              <h2 className="t-section">Videos</h2>
              <div style={{ marginTop: 8 }}>
                <div className="city-row"><span>Live on Explore</span><b>{d.reels.live}</b></div>
                <div className="city-row"><span>Approved first time</span><b>{d.reels.approvedFirstTimeRate !== null ? pct(d.reels.approvedFirstTimeRate) : 'Not tracked'}</b></div>
                <div className="city-row"><span>Requests started from a video</span><b>{d.reels.requestsFromReelRate !== null ? pct(d.reels.requestsFromReelRate) : 'Not tracked'}</b></div>
              </div>
            </div>
          </section>
          <p className="foot-note">Counted from the app's own database, so no paid analytics service is needed.</p>
        </>
      )}
    </>
  );
}
