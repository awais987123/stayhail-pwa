'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';

export default function Root() {
  const { status } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (status === 'signedIn') router.replace('/overview');
    if (status === 'signedOut') router.replace('/login');
  }, [status, router]);
  return <main className="state" style={{ minHeight: '60vh' }} aria-busy="true"><span className="spin dark" /></main>;
}
