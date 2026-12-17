'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { useAdminAuth } from '@/context/AdminAuthContext';

const LINKS = [
  { href: '/', label: 'Overview' },
  { href: '/users', label: 'Users' },
  { href: '/verification', label: 'Verification' },
  { href: '/requests', label: 'Requests & offers' },
  { href: '/bookings', label: 'Bookings' },
  { href: '/support', label: 'Disputes & reports' },
  { href: '/config', label: 'Payments & fees' },
  { href: '/analytics', label: 'Analytics' },
  { href: '/audit', label: 'Audit log' },
];

export function Sidebar() {
  const pathname = usePathname();
  const { signOut } = useAdminAuth();

  return (
    <aside className="flex h-screen w-60 shrink-0 flex-col border-r border-border bg-surface">
      <div className="px-5 py-5">
        <span className="text-lg font-bold text-primary">StayHail</span>
        <span className="ml-1 text-sm font-medium text-secondary-text">Admin</span>
      </div>
      <nav className="flex-1 space-y-1 px-3">
        {LINKS.map((link) => {
          const active = pathname === link.href;
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`block rounded-lg px-3 py-2 text-sm font-medium transition ${
                active ? 'bg-soft-section text-primary' : 'text-ink hover:bg-soft-section'
              }`}
            >
              {link.label}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-border px-3 py-3">
        <button onClick={signOut} className="w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-error hover:bg-red-50">
          Sign out
        </button>
      </div>
    </aside>
  );
}
