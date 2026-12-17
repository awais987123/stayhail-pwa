import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, tokenStore, type User } from '@/api';
import { setUnauthorizedHandler } from '@/api/client';

type Mode = 'traveller' | 'host';

interface AuthState {
  status: 'loading' | 'signedOut' | 'signedIn';
  user: User | null;
  mode: Mode;
  pendingPhone: string | null;
  setPendingPhone: (p: string | null) => void;
  signIn: (token: string, user: User) => Promise<void>;
  signOut: () => Promise<void>;
  setMode: (m: Mode) => void;
  setUser: (u: User) => void;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<AuthState['status']>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [mode, setMode] = useState<Mode>('traveller');
  const [pendingPhone, setPendingPhone] = useState<string | null>(null);

  const signOut = useCallback(async () => {
    try { await api.logout(); } catch { /* the token is dropped either way */ }
    await tokenStore.set(null);
    qc.clear();
    setUser(null);
    setMode('traveller');
    setStatus('signedOut');
  }, [qc]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      tokenStore.set(null);
      setUser(null);
      setStatus('signedOut');
    });
    (async () => {
      const token = await tokenStore.get();
      if (!token) return setStatus('signedOut');
      try {
        setUser(await api.me());
        setStatus('signedIn');
      } catch {
        await tokenStore.set(null);
        setStatus('signedOut');
      }
    })();
  }, []);

  const signIn = useCallback(async (token: string, u: User) => {
    await tokenStore.set(token);
    setUser(u);
    setStatus('signedIn');
  }, []);

  const value = useMemo(
    () => ({ status, user, mode, pendingPhone, setPendingPhone, signIn, signOut, setMode, setUser }),
    [status, user, mode, pendingPhone, signIn, signOut],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
