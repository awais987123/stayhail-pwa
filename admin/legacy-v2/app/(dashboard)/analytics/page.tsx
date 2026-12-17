'use client';

import { useEffect, useState } from 'react';

import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { api } from '@/lib/api';
import type { FunnelMetrics } from '@/types/database';

function isoDaysAgo(days: number) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function pct(value: number | null) {
  return value === null ? '—' : `${Math.round(value * 100)}%`;
}

export default function AnalyticsPage() {
  const [since, setSince] = useState(isoDaysAgo(30));
  const [metrics, setMetrics] = useState<FunnelMetrics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api<FunnelMetrics>('GET', `/admin/analytics?since=${encodeURIComponent(new Date(since).toISOString())}`)
      .then((data) => setMetrics(data ?? null))
      .catch(() => setMetrics(null))
      .finally(() => setLoading(false));
  }, [since]);

  const tiles: { label: string; value: string }[] = metrics
    ? [
        { label: 'Published requests', value: String(metrics.published_requests) },
        { label: 'Match coverage', value: pct(metrics.match_coverage) },
        { label: 'Offer coverage', value: pct(metrics.offer_coverage) },
        { label: 'Multi-offer rate', value: pct(metrics.multi_offer_rate) },
        { label: 'Avg. time to first offer', value: metrics.avg_minutes_to_first_offer === null ? '—' : `${metrics.avg_minutes_to_first_offer} min` },
        { label: 'Offer → booking conversion', value: pct(metrics.offer_to_booking_conversion) },
        { label: 'Host response rate', value: pct(metrics.host_response_rate) },
        { label: 'Repeat hosts', value: String(metrics.repeat_host_count) },
        { label: 'Cancellation rate', value: pct(metrics.cancellation_rate) },
      ]
    : [];

  return (
    <div>
      <h1 className="text-2xl font-bold text-ink">Analytics</h1>
      <p className="mt-1 text-sm text-secondary-text">
        The MVP success measures from the product spec, computed live from the database (section 12).
      </p>
      <p className="mt-1 text-sm text-premium-accent">
        Not tracked: request publish rate (published ÷ started forms) — there&apos;s no client-side &quot;form started&quot; event
        yet, so it can&apos;t be computed honestly. Everything below comes straight from existing rows, not a separate events log —
        see the comments in backend/db/migrations/0008_analytics.sql for two metrics (repeat hosts, cancellation rate) that are
        documented approximations rather than exact spec wording.
      </p>

      <div className="mt-4 max-w-xs">
        <Input type="date" label="Since" value={since} onChange={(e) => setSince(e.target.value)} />
      </div>

      {loading ? (
        <p className="mt-6 text-sm text-secondary-text">Loading…</p>
      ) : (
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
          {tiles.map((t) => (
            <Card key={t.label}>
              <p className="text-sm text-secondary-text">{t.label}</p>
              <p className="mt-1 text-2xl font-bold text-ink">{t.value}</p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
