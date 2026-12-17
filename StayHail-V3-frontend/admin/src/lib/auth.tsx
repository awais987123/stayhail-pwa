'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { setUnauthorizedHandler, tokenStore } from './api/client';
import type { User } from './api/types';

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthState {
  status: Status;
  user: User | null;
  signIn: (token: string, user: User) => void;
  signOut: () => void;
}

const Ctx = createContext<AuthState | null>(null);

export const isAdmin = (u: User | null) => !!u?.roles.includes('admin');

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<User | null>(null);

  const signOut = useCallback(() => {
    api.logout().catch(() => undefined);
    tokenStore.set(null);
    setUser(null);
    setStatus('signedOut');
    qc.clear();
  }, [qc]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      tokenStore.set(null);
      setUser(null);
      setStatus('signedOut');
    });
    const token = tokenStore.get();
    (token ? api.me() : Promise.reject(new Error('No saved session')))
      .then((u) => {
        if (isAdmin(u)) { setUser(u); setStatus('signedIn'); }
        else { tokenStore.set(null); setStatus('signedOut'); }
      })
      .catch(() => setStatus('signedOut'));
    return () => setUnauthorizedHandler(null);
  }, []);

  const signIn = useCallback((token: string, u: User) => {
    tokenStore.set(token);
    setUser(u);
    setStatus('signedIn');
  }, []);

  const value = useMemo(() => ({ status, user, signIn, signOut }), [status, user, signIn, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
