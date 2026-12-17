'use client';

import { useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/lib/auth';
import { ToastProvider } from '@/components/ui';

export function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(() => new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 20_000,
        refetchOnWindowFocus: true,
        retry: (count, err) => {
          const s = (err as { status?: number })?.status ?? 0;
          // A timeout already waited 30 s; retrying would leave the page loading for minutes.
          if ((err as { code?: string })?.code === 'timeout') return false;
          return s !== 401 && s !== 403 && s !== 404 && count < 2;
        },
      },
    },
  }));
  return (
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <ToastProvider>
          {children}
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
