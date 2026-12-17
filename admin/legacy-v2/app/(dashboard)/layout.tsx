'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { Sidebar } from '@/components/Sidebar';
import { useAdminAuth } from '@/context/AdminAuthContext';

export default function DashboardLayout({ children }: LayoutProps<'/'>) {
  const { session, isAdmin } = useAdminAuth();
  const router = useRouter();

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  if (session === undefined || (session && isAdmin === null)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <p className="text-sm text-secondary-text">Loading…</p>
      </div>
    );
  }

  if (!session || !isAdmin) {
    return null; // redirecting to /login
  }

  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar />
      <main className="flex-1 overflow-y-auto p-8">{children}</main>
    </div>
  );
}
