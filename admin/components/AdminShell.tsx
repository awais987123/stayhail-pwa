'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { useOverview } from '@/lib/api/hooks';
import { useAuth } from '@/lib/auth';
import { BrandMark, Icon, type IconName } from './Icon';
import { Avatar } from './ui';

type Item = { href: string; label: string; icon?: IconName; count?: 'verify' | 'reels' | 'support' | 'payments'; sub?: boolean };
const NAV: { group: string | null; items: Item[] }[] = [
  { group: null, items: [{ href: '/overview', label: 'Overview', icon: 'grid' }] },
  { group: 'Review', items: [
    { href: '/verification', label: 'Verification', icon: 'shield', count: 'verify' },
    { href: '/reels', label: 'Reels moderation', icon: 'videos', count: 'reels' },
    { href: '/reels/published', label: 'All reels', sub: true },
  ] },
  { group: 'Marketplace', items: [
    { href: '/requests', label: 'Requests', icon: 'message' },
    { href: '/bookings', label: 'Bookings & payments', icon: 'bookings', count: 'payments' },
  ] },
  { group: 'People', items: [
    { href: '/users', label: 'Users', icon: 'users' },
    { href: '/support', label: 'Support', icon: 'help', count: 'support' },
  ] },
  { group: 'System', items: [
    { href: '/analytics', label: 'Analytics', icon: 'chart' },
    { href: '/configuration', label: 'Configuration', icon: 'sliders' },
    { href: '/audit', label: 'Audit logs', icon: 'doc' },
  ] },
];

export function AdminShell({ children }: { children: ReactNode }) {
  const { status, user, reconnecting, signOut } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const overview = useOverview(status === 'signedIn');

  useEffect(() => { if (status === 'signedOut') router.replace('/login'); }, [status, router]);
  // On narrow screens the nav is a horizontal strip: keep the current page in view.
  useEffect(() => {
    document.querySelector('.adm-side a[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [path, status]);

  if (status !== 'signedIn') {
    return (
      <main className="state" style={{ minHeight: '60vh' }} aria-busy="true">
        <span className="spin dark" />
        {reconnecting ? <p className="t-small t-muted" role="status" style={{ marginTop: 14 }}>Can&apos;t reach the StayHail API. Retrying…</p> : null}
      </main>
    );
  }

  const counts = {
    verify: overview.data?.pendingVerifications,
    reels: overview.data?.pendingReels,
    support: overview.data?.openSupport,
    payments: overview.data?.paymentsToConfirm,
  };

  return (
    <div className="admin">
      <aside className="adm-side" aria-label="Admin navigation">
        <Link href="/overview" className="brand"><BrandMark /><b>StayHail</b><span className="tag">Admin</span></Link>
        <nav>
          {NAV.map((g, gi) => (
            <div key={gi} style={{ display: 'contents' }}>
              {g.group ? <div className="grp">{g.group}</div> : null}
              {g.items.map((it) => {
                const active = path === it.href;
                const n = it.count ? counts[it.count] : undefined;
                return (
                  <Link key={it.href} href={it.href} className={it.sub ? 'sub' : undefined} aria-current={active ? 'page' : undefined}>
                    {it.icon ? <Icon name={it.icon} /> : null}
                    {it.label}
                    {n ? <span className="count" aria-label={`${n} waiting`}>{n}</span> : null}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="who">
          <Avatar name={user?.name} size="sm" />
          <div className="grow">
            <div className="t-small t-strong">{user?.name ?? 'Admin'}</div>
            <div className="t-caption">{user?.email ?? 'Admin'}</div>
          </div>
          <button type="button" className="signout" onClick={signOut}>Sign out</button>
        </div>
      </aside>
      <main className="adm-main" id="main">
        <div className="adm-wrap">{children}</div>
      </main>
    </div>
  );
}

/** Page header: serif title, short subline and optional tools on the right. */
export function PageHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <header className="adm-head">
      <div>
        <h1 className="t-title">{title}</h1>
        {sub ? <p className="adm-sub">{sub}</p> : null}
      </div>
      {children ? <div className="adm-tools">{children}</div> : null}
    </header>
  );
}
