/**
 * Browser client for the self-hosted StayHail API (backend/). Replaces the
 * Supabase JS client. The session is kept in localStorage (as supabase-js
 * did), shared between tabs, and the short-lived access token is refreshed
 * automatically. Only the public API URL is configured here — no secrets.
 */

const rawUrl = process.env.NEXT_PUBLIC_API_URL;
if (!rawUrl) {
  throw new Error('Missing NEXT_PUBLIC_API_URL. Copy admin/.env.example to admin/.env.local and set it to your StayHail API URL.');
}
export const API_URL = rawUrl.replace(/\/+$/, '');

export type User = { id: string; email: string | null; phone: string | null; email_confirmed_at: string | null; created_at: string };
export type Session = {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  expires_at: number;
  user: User;
};

export class ApiError extends Error {
  constructor(message: string, public code: string, public status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

const KEY = 'stayhail.admin.session';
const listeners = new Set<(s: Session | null) => void>();

function read(): Session | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

function write(next: Session | null) {
  try {
    if (next) window.localStorage.setItem(KEY, JSON.stringify(next));
    else window.localStorage.removeItem(KEY);
  } catch {
    // storage unavailable: session lives for this page only
  }
  listeners.forEach((fn) => fn(next));
}

if (typeof window !== 'undefined') {
  // Another tab signed in/out or rotated the refresh token.
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) listeners.forEach((fn) => fn(read()));
  });
}

let refreshing: Promise<Session | null> | null = null;

/** One refresh at a time across tabs, so two tabs never present the same refresh token (the API would treat that as reuse and revoke the session). */
function withRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  return locks ? (locks.request('stayhail.admin.refresh', fn) as Promise<T>) : fn();
}

/** A stalled server or network must end in an error the page can show, not an endless spinner. */
const REQUEST_TIMEOUT_MS = 30_000;
async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch (e) {
    if ((e as Error)?.name === 'TimeoutError') throw new ApiError('StayHail is taking too long to respond. Please try again.', 'timeout', 0);
    throw new ApiError("Can't reach the StayHail API. Check your connection and try again.", 'offline', 0);
  }
}

function refresh(): Promise<Session | null> {
  refreshing ??= withRefreshLock(async () => {
    const s = read(); // re-read: another tab may already have rotated it
    if (!s) return null;
    if (s.expires_at - 60 > Date.now() / 1000) return s;
    try {
      const res = await fetchWithTimeout(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: s.refresh_token }),
      });
      if (res.status === 401) {
        write(null);
        return null;
      }
      if (!res.ok) return s;
      const { session } = (await res.json()) as { session: Session };
      write(session);
      return session;
    } catch {
      return s;
    }
  }).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

export async function api<T = unknown>(method: string, path: string, body?: unknown, opts: { auth?: boolean } = {}): Promise<T> {
  const send = (token: string | null) =>
    fetchWithTimeout(`${API_URL}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

  const token = opts.auth === false ? null : (await refresh())?.access_token ?? null;
  let res = await send(token);
  if (res.status === 401 && token) {
    const s = read();
    if (s) write({ ...s, expires_at: 0 }); // force a refresh
    const renewed = await refresh();
    if (renewed && renewed.access_token !== token) res = await send(renewed.access_token);
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (data as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiError(err?.message ?? `Request failed (${res.status})`, err?.code ?? 'request_failed', res.status);
  }
  return data as T;
}

export const auth = {
  getSession: () => read(),
  onChange(fn: (s: Session | null) => void) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
  setSession: (s: Session | null) => write(s),
  async sendEmailOtp(email: string) {
    await api('POST', '/auth/otp', { email }, { auth: false });
  },
  async verifyEmailOtp(email: string, code: string) {
    const { session } = await api<{ session: Session }>('POST', '/auth/otp/verify', { email, code }, { auth: false });
    write(session);
  },
  async signOut() {
    const s = read();
    write(null);
    if (s) {
      await fetch(`${API_URL}/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: s.refresh_token }),
      }).catch(() => undefined);
    }
  },
};
