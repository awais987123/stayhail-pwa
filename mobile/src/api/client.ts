import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { ApiError } from './types';

/**
 * HTTP client for the self-hosted StayHail API (backend/).
 *
 * - Base URL comes from EXPO_PUBLIC_API_URL (mobile/.env); nothing is hardcoded.
 * - The session (short-lived access token + rotating refresh token) is kept in
 *   SecureStore on devices and localStorage on web. The access token is
 *   refreshed shortly before it expires and once more after a 401; if the
 *   refresh token is revoked the app signs out.
 * - Backend errors arrive as { error: { code, message } } and become ApiError.
 */

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '');

/** The integrated app always talks to the real API (the V3 demo-data mode was removed). */
export const API_MODE = 'live' as const;

export interface Session {
  access_token: string;
  refresh_token: string;
  expires_at: number; // epoch seconds
  user: { id: string; email: string | null; phone: string | null; created_at: string };
}

const SESSION_KEY = 'stayhail.session';
let current: Session | null = null;
let loading: Promise<void> | null = null;

async function readStored(): Promise<string | null> {
  if (Platform.OS === 'web') {
    try { return globalThis.localStorage?.getItem(SESSION_KEY) ?? null; } catch { return null; }
  }
  return SecureStore.getItemAsync(SESSION_KEY);
}

async function writeStored(value: string | null) {
  if (Platform.OS === 'web') {
    try {
      if (value) globalThis.localStorage?.setItem(SESSION_KEY, value);
      else globalThis.localStorage?.removeItem(SESSION_KEY);
    } catch { /* storage unavailable */ }
    return;
  }
  if (value) await SecureStore.setItemAsync(SESSION_KEY, value);
  else await SecureStore.deleteItemAsync(SESSION_KEY);
}

export const sessionStore = {
  async get(): Promise<Session | null> {
    // One shared read: concurrent callers at startup must all wait for the stored session.
    loading ??= readStored()
      .then((raw) => { current = raw ? (JSON.parse(raw) as Session) : null; })
      .catch(() => { current = null; });
    await loading;
    return current;
  },
  async set(next: Session | null) {
    loading ??= Promise.resolve();
    current = next;
    await writeStored(next ? JSON.stringify(next) : null);
  },
};

/** Kept for the V3 AuthProvider: "is there a stored sign-in?" */
export const tokenStore = {
  async get() { return (await sessionStore.get())?.access_token ?? null; },
  async set(token: string | null) { if (!token) await sessionStore.set(null); },
};

let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

// Web: several tabs share one stored session. Keep this tab's copy in step with the others,
// otherwise it would later present a refresh token another tab already rotated, which the
// API treats as token theft and answers by revoking every session of the account.
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== SESSION_KEY) return;
    try { current = e.newValue ? (JSON.parse(e.newValue) as Session) : null; } catch { current = null; }
    if (!current) onUnauthorized?.();
  });
}

/** Web: one refresh at a time across all tabs (Web Locks API); elsewhere just run. */
function withRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = Platform.OS === 'web' ? (globalThis.navigator as { locks?: { request: (name: string, cb: () => Promise<T>) => Promise<T> } } | undefined)?.locks : undefined;
  return locks ? locks.request('stayhail.session.refresh', fn) : fn();
}

/** Requests that hang (server or network stalled, not failed) must end, or the screen spins forever. */
const REQUEST_TIMEOUT_MS = 30_000;
const UPLOAD_TIMEOUT_MS = 5 * 60_000; // a 30 MB reel on a slow mobile connection
class TimeoutError extends Error {}
async function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } catch (e) {
    throw timedOut ? new TimeoutError() : e;
  } finally {
    clearTimeout(timer);
  }
}

let refreshing: Promise<Session | null> | null = null;
function refresh(): Promise<Session | null> {
  const stale = current?.refresh_token;
  refreshing ??= withRefreshLock(async () => {
    let s = await sessionStore.get();
    if (Platform.OS === 'web') {
      // Inside the lock: another tab may have refreshed while we waited. Use its result.
      const raw = await readStored();
      s = raw ? (JSON.parse(raw) as Session) : null;
      current = s;
      if (!s) return null;
      if (s.refresh_token !== stale && s.expires_at - 60 > Date.now() / 1000) return s;
    }
    if (!s) return null;
    try {
      const res = await fetchWithTimeout(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ refresh_token: s.refresh_token }),
      }, REQUEST_TIMEOUT_MS);
      if (res.status === 401) {
        await sessionStore.set(null); // revoked, expired or reused
        return null;
      }
      if (!res.ok) return s;
      const { session } = (await res.json()) as { session: Session };
      await sessionStore.set(session);
      return session;
    } catch {
      return s; // offline: keep the session; the request fails normally
    }
  }).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function accessToken() {
  let s = await sessionStore.get();
  if (s && s.expires_at - 60 < Date.now() / 1000) s = await refresh();
  return s?.access_token ?? null;
}

/**
 * Access token for the live-notification stream (which cannot go through `http`).
 * `afterRejection`: the API refused the token, so refresh it first (same lock as every other refresh).
 */
export async function streamAccessToken(afterRejection = false) {
  if (!afterRejection) return accessToken();
  return (await refresh())?.access_token ?? null;
}

type Query = Record<string, string | number | boolean | null | undefined>;
export interface HttpOptions {
  body?: unknown;
  form?: FormData;
  query?: Query;
  /** false = never send the token (sign-in endpoints) */
  auth?: boolean;
}

function withQuery(path: string, query?: Query) {
  const q = Object.entries(query ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return q.length ? `${path}?${q.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&')}` : path;
}

export async function http<T>(method: string, path: string, opts: HttpOptions = {}): Promise<T> {
  if (!API_URL) throw new ApiError('EXPO_PUBLIC_API_URL is not set. Add it to mobile/.env.', 0, 'no_api_url');
  const url = API_URL + withQuery(path, opts.query);
  const send = async (token: string | null) => {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    let payload: BodyInit | undefined;
    if (opts.form) payload = opts.form as unknown as BodyInit;
    else if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(opts.body);
    }
    return fetchWithTimeout(url, { method, headers, body: payload }, opts.form ? UPLOAD_TIMEOUT_MS : REQUEST_TIMEOUT_MS);
  };

  let res: Response;
  try {
    const useAuth = opts.auth !== false;
    res = await send(useAuth ? await accessToken() : null);
    if (res.status === 401 && useAuth && (await sessionStore.get())) {
      const s = await refresh();
      if (s) res = await send(s.access_token);
    }
  } catch (e) {
    if (e instanceof TimeoutError) throw new ApiError('StayHail is taking too long to respond. Please try again.', 0, 'timeout');
    throw new ApiError("Can't reach StayHail. Check your connection and try again.", 0, 'offline');
  }

  if (res.status === 401 && opts.auth !== false) onUnauthorized?.();
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  if (!res.ok) {
    const err = json?.error;
    const code: string | null = (typeof err === 'object' ? err?.code : null) ?? json?.code ?? null;
    const message: string = (typeof err === 'object' ? err?.message : null) ?? json?.message ?? friendly(code, res.status);
    throw new ApiError(humanise(code, message), res.status, code);
  }
  return json as T;
}

/** Friendlier wording for the backend's machine codes the screens can hit. */
function humanise(code: string | null, message: string) {
  switch (code) {
    case 'invalid_code': return "That code doesn't match. Please check it and try again.";
    case 'host_or_property_not_verified': return 'This host or place is still being verified by StayHail, so it cannot be booked yet.';
    case 'contact_locked': return 'Contact details are shared once the booking is confirmed.';
    case 'offer_not_open': return 'This offer is no longer available.';
    case 'offer_changed': return 'The host changed this offer. The new price is shown now. Please check it before accepting.';
    case 'reel_upload_quota_reached': return message;
    case 'offer_not_negotiable': return 'This offer can no longer be changed.';
    case 'negotiation_limit_reached': return 'You have reached the limit of price suggestions for this offer. You can accept the current price.';
    case 'booking_not_awaiting_payment': return 'This booking is not waiting for payment.';
    case 'booking_not_pending_host_confirmation': return 'This booking no longer needs confirmation.';
    case 'request_not_open': return 'This request is no longer open.';
    case 'account_suspended': return 'Your account is suspended. Please contact StayHail support.';
    case 'sms_not_configured': return 'Phone sign-in is not available yet. Please use your email.';
    default: return message;
  }
}
function friendly(_code: string | null, status: number) {
  return status >= 500 ? 'Something went wrong on our side. Please try again.' : 'Something went wrong. Please try again.';
}
