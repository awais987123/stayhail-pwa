import { endpoints, type EndpointName } from './endpoints';
import { ApiError } from './types';

/** Base URL of the StayHail API, e.g. https://api.stayhail.pk */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');

/**
 * "live" (default) talks to the API. "demo" uses built-in sample data so the
 * dashboard can be previewed before the API is connected; every page then
 * shows a "Demo data" banner.
 */
export const API_MODE: 'live' | 'demo' = process.env.NEXT_PUBLIC_API_MODE === 'demo' ? 'demo' : 'live';

const TOKEN_KEY = 'stayhail.admin.token';

export const tokenStore = {
  get(): string | null {
    try { return globalThis.localStorage?.getItem(TOKEN_KEY) ?? null; } catch { return null; }
  },
  set(token: string | null) {
    try {
      if (token) globalThis.localStorage?.setItem(TOKEN_KEY, token);
      else globalThis.localStorage?.removeItem(TOKEN_KEY);
    } catch { /* storage unavailable */ }
  },
};

let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

type Params = Record<string, string | number>;
type Query = Record<string, string | number | boolean | null | undefined>;

function buildPath(path: string, params?: Params, query?: Query) {
  let p = path.replace(/:([A-Za-z]+)/g, (_, k) => encodeURIComponent(String(params?.[k] ?? '')));
  const q = Object.entries(query ?? {}).filter(([, v]) => v !== undefined && v !== null && v !== '');
  if (q.length) p += '?' + q.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&');
  return p;
}

/**
 * Optional hook to translate your API's field names into the shapes in types.ts.
 * Leave as-is when the API already returns those shapes.
 */
export function adapt<T>(_name: EndpointName, data: unknown): T {
  return data as T;
}

export async function call<T>(name: EndpointName, opts: { params?: Params; query?: Query; body?: unknown } = {}): Promise<T> {
  if (!API_URL) throw new ApiError('NEXT_PUBLIC_API_URL is not set. Add it to admin/.env.local.', 0, 'no_api_url');
  const ep = endpoints[name];
  const token = tokenStore.get();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(API_URL + buildPath(ep.path, opts.params, opts.query), {
      method: ep.method,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError("Can't reach the StayHail API. Check the server and try again.", 0, 'offline');
  }
  if (res.status === 401) onUnauthorized?.();
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let json: { message?: string; error?: string; code?: string } | null = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  if (!res.ok) {
    const msg = json?.message || json?.error || 'Something went wrong. Please try again.';
    throw new ApiError(String(msg), res.status, json?.code ?? null);
  }
  return adapt<T>(name, json);
}
