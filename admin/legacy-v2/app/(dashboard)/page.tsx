'use client';

import { useEffect, useState } from 'react';

import { Card } from '@/components/ui/Card';
import { api } from '@/lib/api';

type Counts = {
  activeRequests: number;
  openOffers: number;
  confirmedBookings: number;
  activeHosts: number;
  pendingVerification: number;
  openSupportCases: number;
};

export default function OverviewPage() {
  const [counts, setCounts] = useState<Counts | null>(null);

  useEffect(() => {
    (async () => {
      setCounts(await api<Counts>('GET', '/admin/overview'));
    })();
  }, []);

  const tiles: { label: string; value: number | undefined; href: string }[] = [
    { label: 'Active requests', value: counts?.activeRequests, href: '/requests' },
    { label: 'Open offers', value: counts?.openOffers, href: '/requests' },
    { label: 'Confirmed bookings', value: counts?.confirmedBookings, href: '/bookings' },
    { label: 'Active hosts', value: counts?.activeHosts, href: '/users' },
    { label: 'Pending verification', value: counts?.pendingVerification, href: '/verification' },
    { label: 'Open support cases', value: counts?.openSupportCases, href: '/support' },
  ];

  return (
    <div>
      <h1 className="text-2xl font-bold text-ink">Overview</h1>
      <p className="mt-1 text-sm text-secondary-text">Where the marketplace stands right now.</p>

      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
        {tiles.map((tile) => (
          <a key={tile.label} href={tile.href}>
            <Card className="transition hover:border-primary">
              <p className="text-sm text-secondary-text">{tile.label}</p>
              <p className="mt-1 text-3xl font-bold text-ink">{tile.value ?? '—'}</p>
            </Card>
          </a>
        ))}
      </div>
    </div>
  );
}
