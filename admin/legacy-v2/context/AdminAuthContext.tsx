'use client';

import { createContext, PropsWithChildren, useContext, useEffect, useState } from 'react';

import { api, auth, type Session } from '@/lib/api';

type AdminAuthValue = {
  /** undefined = still checking, null = signed out */
  session: Session | null | undefined;
  isAdmin: boolean | null;
  signOut: () => Promise<void>;
};

const AdminAuthContext = createContext<AdminAuthValue | null>(null);

export function AdminAuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  const checkAdmin = async (nextSession: Session | null) => {
    setSession(nextSession);
    if (!nextSession) {
      setIsAdmin(null);
      return;
    }
    const result = await api<{ is_admin: boolean }>('GET', '/admin/me').catch(() => null);
    if (!result?.is_admin) {
      setIsAdmin(false);
      await auth.signOut();
      setSession(null);
      return;
    }
    setIsAdmin(true);
  };

  useEffect(() => {
    checkAdmin(auth.getSession());

    let lastUserId = auth.getSession()?.user.id ?? null;
    return auth.onChange((nextSession) => {
      // Token refreshes also fire this; only re-check when the signed-in user changes.
      const nextId = nextSession?.user.id ?? null;
      if (nextId !== lastUserId) checkAdmin(nextSession);
      else setSession(nextSession);
      lastUserId = nextId;
    });
  }, []);

  const signOut = async () => {
    await auth.signOut();
    setSession(null);
    setIsAdmin(null);
  };

  return <AdminAuthContext.Provider value={{ session, isAdmin, signOut }}>{children}</AdminAuthContext.Provider>;
}

export function useAdminAuth() {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error('useAdminAuth must be used within an AdminAuthProvider');
  return ctx;
}
