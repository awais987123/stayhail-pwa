'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { auth } from './api/client';
import type { User } from './api/types';

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthState {
  status: Status;
  user: User | null;
  /** The sign-in check could not reach the API and is being retried. */
  reconnecting: boolean;
  /** Called after a successful code check; non-admins are signed straight out again. */
  signIn: (user: User) => void;
  signOut: () => void;
}

const Ctx = createContext<AuthState | null>(null);

export const isAdmin = (u: User | null) => !!u?.roles.includes('admin');

/**
 * Admin session: the existing email + one-time-code sign-in and the session
 * kept by ./api/client (localStorage key "stayhail.admin.session", refreshed
 * automatically). Access is decided by the API's GET /admin/me.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [reconnecting, setReconnecting] = useState(false);

  const signOut = useCallback(() => {
    auth.signOut().catch(() => undefined);
    setUser(null);
    setStatus('signedOut');
    qc.clear();
  }, [qc]);

  useEffect(() => {
    let lastId = auth.getSession()?.user.id ?? null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const check = (attempt = 0) => {
      clearTimeout(retry);
      if (!auth.getSession()) { setUser(null); setStatus('signedOut'); return; }
      api.me()
        .then((u) => {
          setReconnecting(false);
          if (isAdmin(u)) { setUser(u); setStatus('signedIn'); }
          else { auth.signOut().catch(() => undefined); setUser(null); setStatus('signedOut'); }
        })
        .catch((e: { status?: number } | null) => {
          // Only "not signed in" (401) means signed out; a rate limit or outage is retried (1 s ... 15 s).
          if (e?.status === 401) { setReconnecting(false); setUser(null); setStatus('signedOut'); return; }
          setReconnecting(true);
          retry = setTimeout(() => check(attempt + 1), Math.min(15_000, 1000 * 2 ** attempt));
        });
    };
    check();
    // Token refreshes also fire this; only re-check when the signed-in user changes (or signs out in another tab).
    const unsubscribe = auth.onChange((s) => {
      const id = s?.user.id ?? null;
      if (id !== lastId) { lastId = id; check(); }
    });
    return () => { clearTimeout(retry); unsubscribe(); };
  }, []);

  const signIn = useCallback((u: User) => {
    setUser(u);
    setStatus('signedIn');
  }, []);

  const value = useMemo(() => ({ status, user, reconnecting, signIn, signOut }), [status, user, reconnecting, signIn, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
