'use client';

import Link from 'next/link';
import { useAudit, useOverview } from '@/lib/api/hooks';
import { useAuth } from '@/lib/auth';
import { ago, longToday, plural, when } from '@/lib/format';
import { PageHead } from '@/components/AdminShell';
import { Icon, type IconName } from '@/components/Icon';
import { ErrorState, Skeleton } from '@/components/ui';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/** A00 · Overview: what needs attention today. Every number is a count from the API. */
export default function OverviewPage() {
  const { user } = useAuth();
  const o = useOverview();
  const activity = useAudit('', '', 5);
  const first = user?.name?.split(' ')[0];

  const d = o.data;
  type Item = { icon: IconName; title: string; sub: string; href: string; action: string };
  const attention: Item[] = d ? ([
    d.paymentsToConfirm ? { icon: 'bookings', title: `${plural(d.paymentsToConfirm, 'payment')} reported by travellers`, sub: 'Check the reference, then confirm so the booking is confirmed', href: '/bookings?status=payment_reported', action: 'Check' } : null,
    d.pendingVerifications ? { icon: 'shield', title: `${plural(d.pendingVerifications, 'document')} waiting for verification`, sub: d.oldestPendingVerificationAt ? `Oldest sent ${ago(d.oldestPendingVerificationAt).toLowerCase()}` : '', href: '/verification', action: 'Review' } : null,
    d.pendingReels ? { icon: 'videos', title: `${plural(d.pendingReels, 'video')} waiting for review`, sub: d.oldestPendingReelAt ? `Oldest sent ${ago(d.oldestPendingReelAt).toLowerCase()}` : '', href: '/reels', action: 'Review' } : null,
    d.openSupport ? { icon: 'help', title: `${d.openSupport} open support ${d.openSupport === 1 ? 'case' : 'cases'}`, sub: d.unassignedSupport ? `${d.unassignedSupport} not picked up yet` : 'All assigned', href: '/support', action: 'Open' } : null,
    d.bookingsAwaitingHost ? { icon: 'bookings', title: `${plural(d.bookingsAwaitingHost, 'booking')} waiting for the host to confirm`, sub: 'Hosts confirm in the app; nothing to do unless it takes too long', href: '/bookings?status=pending_host_confirmation', action: 'See them' } : null,
    d.requestsNoOffers24h ? { icon: 'message', title: `${plural(d.requestsNoOffers24h, 'request')} with no offers`, sub: d.requestsNoOffersCities.length ? `Mostly ${d.requestsNoOffersCities.join(' and ')}` : 'Open for over 24 hours', href: '/requests', action: 'See them' } : null,
  ] as (Item | null)[]).filter((x): x is Item => !!x) : [];

  return (
    <>
      <PageHead title={`${greeting()}${first ? `, ${first}` : ''}`} sub={`${longToday()} · here's what needs you today.`} />

      {o.isError ? <div className="adm-card adm-section"><ErrorState error={o.error} onRetry={() => o.refetch()} /></div> : (
        <section className="kpis adm-section" aria-label="Today">
          {!d ? [0, 1, 2, 3].map((i) => <div key={i} className="kpi"><div className="skel" style={{ height: 70 }} /></div>) : (
            <>
              <Link href="/requests" className="kpi"><span className="t-caption">Open requests</span><b>{d.openRequests}</b><span className="t-caption">{d.openRequestsWithoutOffers} have no offers yet</span></Link>
              <div className="kpi"><span className="t-caption">Offers sent today</span><b>{d.offersToday}</b><span className="t-caption">from {plural(d.offersTodayHosts, 'host')}</span></div>
              <Link href="/bookings" className="kpi"><span className="t-caption">Bookings this week</span><b>{d.bookingsThisWeek}</b><span className="t-caption">{d.confirmedBookings} confirmed in total · {d.bookingsStartingToday} starting today</span></Link>
              <Link href="/users" className="kpi"><span className="t-caption">New users this week</span><b>{d.newUsersThisWeek}</b><span className="t-caption">{plural(d.newTravellersThisWeek, 'traveller')} · {plural(d.newHostsThisWeek, 'host')}</span></Link>
            </>
          )}
        </section>
      )}

      <section className="adm-grid adm-section">
        <div className="adm-card">
          <h2 className="t-section">Needs your attention</h2>
          {o.isLoading ? <Skeleton rows={3} /> : attention.length === 0 ? (
            <p className="t-small t-muted" style={{ marginTop: 12 }}>Nothing is waiting. Reported payments, documents, videos and support cases appear here.</p>
          ) : (
            <ul style={{ marginTop: 6 }}>
              {attention.map((a) => (
                <li key={a.title} className="kv" style={{ alignItems: 'center' }}>
                  <span className="list-ico" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'var(--c-pale)', color: 'var(--c-forest)' }}><Icon name={a.icon} /></span>
                  <div className="grow">
                    <div className="t-small t-strong">{a.title}</div>
                    {a.sub ? <div className="t-caption">{a.sub}</div> : null}
                  </div>
                  <Link href={a.href} className="btn btn-secondary btn-sm">{a.action}</Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="adm-card">
          <div className="row between">
            <h2 className="t-section">Recent activity</h2>
            <Link href="/audit" className="link" style={{ minHeight: 0, fontSize: 14 }}>Audit logs</Link>
          </div>
          {activity.isLoading ? <Skeleton rows={4} /> : activity.isError ? <ErrorState error={activity.error} /> : (activity.data?.items.length ?? 0) === 0 ? (
            <p className="t-small t-muted" style={{ marginTop: 12 }}>No admin actions yet.</p>
          ) : (
            <ul style={{ marginTop: 6 }}>
              {activity.data!.items.map((a) => (
                <li key={a.id} className="kv" style={{ alignItems: 'baseline' }}>
                  <span className="t-caption" style={{ width: 92, flex: 'none', fontVariantNumeric: 'tabular-nums' }}>{when(a.at)}</span>
                  <span className="t-small">{a.actor.kind === 'system' ? 'StayHail' : a.actor.name} {a.action.charAt(0).toLowerCase() + a.action.slice(1)}{a.details ? `: ${a.details}` : ''}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      <p className="foot-note">Every number here is a count from StayHail&apos;s own database. Nothing is estimated.</p>
    </>
  );
}
