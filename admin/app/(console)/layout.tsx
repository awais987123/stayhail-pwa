import type { ReactNode } from 'react';
import { AdminShell } from '@/components/AdminShell';

// Every console page is a client page behind admin sign-in that loads its data
// from the API at runtime, so there is no static shell to validate for instant navigation.
export const instant = false;

export default function ConsoleLayout({ children }: { children: ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
