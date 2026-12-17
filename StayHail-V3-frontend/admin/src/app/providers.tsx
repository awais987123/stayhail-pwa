'use client';

import { useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/lib/auth';
import { DemoBanner, ToastProvider } from '@/components/ui';

export function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(() => new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 20_000,
        refetchOnWindowFocus: true,
        retry: (count, err) => {
          const s = (err as { status?: number })?.status ?? 0;
          return s !== 401 && s !== 403 && s !== 404 && count < 2;
        },
      },
    },
  }));
  return (
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <ToastProvider>
          <DemoBanner />
          {children}
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
