import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, tokenStore, type User } from '@/api';
import { setUnauthorizedHandler } from '@/api/client';

type Mode = 'traveller' | 'host';

interface AuthState {
  status: 'loading' | 'signedOut' | 'signedIn';
  user: User | null;
  /** The start-up session check could not reach the API and is being retried. */
  reconnecting: boolean;
  mode: Mode;
  pendingEmail: string | null;
  setPendingEmail: (p: string | null) => void;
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
  const [reconnecting, setReconnecting] = useState(false);
  const [mode, setMode] = useState<Mode>('traveller');
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);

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
    let cancelled = false;
    (async () => {
      const token = await tokenStore.get();
      if (!token) return setStatus('signedOut');
      // Only the server saying "not signed in" (401) ends the session. A rate limit, an
      // outage or no connection at launch must not sign the user out: keep the stored
      // session and try again (1 s, 2 s, 4 s ... at most 15 s apart) while the start screen shows.
      for (let attempt = 0; !cancelled; attempt++) {
        try {
          const u = await api.me();
          if (cancelled) return;
          setReconnecting(false);
          setUser(u);
          setStatus('signedIn');
          return;
        } catch (e) {
          if ((e as { status?: number } | null)?.status === 401) {
            setReconnecting(false);
            await tokenStore.set(null);
            if (!cancelled) setStatus('signedOut');
            return;
          }
          if (!cancelled) setReconnecting(true);
          await new Promise((r) => setTimeout(r, Math.min(15_000, 1000 * 2 ** attempt)));
        }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const signIn = useCallback(async (token: string, u: User) => {
    await tokenStore.set(token);
    setUser(u);
    setStatus('signedIn');
  }, []);

  const value = useMemo(
    () => ({ status, user, reconnecting, mode, pendingEmail, setPendingEmail, signIn, signOut, setMode, setUser }),
    [status, user, reconnecting, mode, pendingEmail, signIn, signOut],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
