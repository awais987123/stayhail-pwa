/**
 * Live in-app notifications: one Server-Sent Events stream from our own API
 * (GET /v1/notifications/stream). No third-party push service.
 *
 * - Uses `fetch` with a streamed body (expo/fetch on iOS/Android, the browser's fetch on web)
 *   so the access token travels in the Authorization header, never in the URL.
 * - Reconnects with backoff; every (re)connect starts with a `ready` event, on which the app
 *   reloads the list, so anything that arrived while disconnected is recovered from the database.
 * - While the stream is down the screens fall back to polling (see `fallbackInterval`).
 * - In-app only: when the app is closed nothing is delivered; notifications wait in the database.
 */
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { fetch as expoFetch } from 'expo/fetch';
import { API_URL, streamAccessToken } from './client';

export type LiveState = 'off' | 'connecting' | 'live' | 'offline';
export type LiveMessage = { event: string; data: any };

/* ---------- status store (read by polling hooks and the UI) ---------- */

let state: LiveState = 'off';
const watchers = new Set<() => void>();
function setState(next: LiveState) {
  if (next === state) return;
  state = next;
  watchers.forEach((w) => w());
}
export const liveState = () => state;
export function useLiveState() {
  return useSyncExternalStore((cb) => (watchers.add(cb), () => void watchers.delete(cb)), liveState, liveState);
}
/** Polling interval for data the stream keeps fresh: slow safety net while live, `offlineMs` otherwise. */
export const fallbackInterval = (offlineMs: number) => (state === 'live' ? Math.max(offlineMs, 120_000) : offlineMs);

/* ---------- SSE parsing ---------- */

/** Minimal streaming UTF-8 decoder, for runtimes without TextDecoder. */
function utf8Decoder() {
  if (typeof TextDecoder !== 'undefined') {
    const d = new TextDecoder();
    return (bytes: Uint8Array) => d.decode(bytes, { stream: true });
  }
  let pending: number[] = [];
  return (bytes: Uint8Array) => {
    const all = pending.concat(Array.from(bytes));
    let out = '';
    let i = 0;
    while (i < all.length) {
      const b = all[i];
      const len = b < 0x80 ? 1 : b >= 0xf0 ? 4 : b >= 0xe0 ? 3 : b >= 0xc0 ? 2 : 1;
      if (i + len > all.length) break; // incomplete character: wait for the next chunk
      let cp = len === 1 ? b : b & (0xff >> (len + 1));
      for (let k = 1; k < len; k++) cp = (cp << 6) | (all[i + k] & 0x3f);
      out += String.fromCodePoint(cp);
      i += len;
    }
    pending = all.slice(i);
    return out;
  };
}

function parseBlock(block: string): LiveMessage | null {
  let event = 'message';
  const data: string[] = [];
  for (const line of block.split('\n')) {
    if (!line || line.startsWith(':')) continue; // heartbeat comment
    const at = line.indexOf(':');
    const field = at < 0 ? line : line.slice(0, at);
    const value = at < 0 ? '' : line.slice(at + 1).replace(/^ /, '');
    if (field === 'event') event = value;
    else if (field === 'data') data.push(value);
  }
  if (!data.length) return null;
  try {
    return { event, data: JSON.parse(data.join('\n')) };
  } catch {
    return null;
  }
}

/* ---------- connection loop ---------- */

const BACKOFF_MS = [1_000, 2_000, 5_000, 10_000, 20_000, 30_000];

/**
 * Keeps one stream open until `stop()` is called. `onMessage` receives `ready`, `notification`,
 * `read`, `resync` and `bye`. `reconnectNow()` skips the current wait (app back online / foreground).
 */
export function startLive(onMessage: (m: LiveMessage) => void) {
  let stopped = false;
  let paused = false;
  let abort: AbortController | null = null;
  let wake: (() => void) | null = null;
  let failures = 0;

  const sleep = (ms: number) =>
    new Promise<void>((resolve) => {
      const t = setTimeout(done, ms);
      function done() {
        clearTimeout(t);
        wake = null;
        resolve();
      }
      wake = done;
    });

  async function once(): Promise<{ retryInMs?: number }> {
    let token = await streamAccessToken();
    if (!token) return { retryInMs: 30_000 }; // signed out or offline; the caller stops us on sign-out
    for (let attempt = 0; attempt < 2; attempt++) {
      abort = new AbortController();
      const doFetch = (Platform.OS === 'web' ? globalThis.fetch : expoFetch) as typeof globalThis.fetch;
      const res = await doFetch(`${API_URL}/v1/notifications/stream`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
        signal: abort.signal,
      });
      if (res.status === 401 && attempt === 0) {
        token = await streamAccessToken(true); // expired between check and use: refresh once
        if (!token) return { retryInMs: 30_000 };
        continue;
      }
      if (!res.ok || !res.body) return {};
      const reader = res.body.getReader();
      const decode = utf8Decoder();
      let buf = '';
      let bye: string | null = null;
      // The server sends a heartbeat every 25 s; silence for 70 s means the connection is dead
      // (e.g. the phone switched networks without closing it), so drop it and reconnect.
      let lastByte = Date.now();
      const ctl = abort;
      const watchdog = setInterval(() => {
        if (Date.now() - lastByte > 70_000) ctl.abort();
      }, 15_000);
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          lastByte = Date.now();
          // JSON never contains a raw CR, so dropping them turns CRLF into LF even across chunks.
          buf += decode(value).replace(/\r/g, '');
          let cut: number;
          while ((cut = buf.indexOf('\n\n')) >= 0) {
            const msg = parseBlock(buf.slice(0, cut));
            buf = buf.slice(cut + 2);
            if (!msg) continue;
            if (msg.event === 'ready') {
              failures = 0;
              setState('live');
            }
            if (msg.event === 'bye') bye = msg.data?.reason ?? null;
            onMessage(msg);
          }
        }
      } finally {
        clearInterval(watchdog);
      }
      // Server closed the stream on purpose: token expiry and restarts reconnect at once;
      // "replaced" (too many devices open) backs off.
      if (bye === 'token_expired') return { retryInMs: 0 };
      if (bye === 'shutdown') return { retryInMs: 2_000 };
      if (bye === 'replaced') return { retryInMs: 60_000 };
      return {};
    }
    return {};
  }

  (async () => {
    while (!stopped) {
      if (state !== 'live') setState('connecting');
      let retryInMs: number | undefined;
      try {
        ({ retryInMs } = await once());
      } catch {
        // network error or aborted
      }
      if (stopped) break;
      setState('offline');
      if (paused) {
        await sleep(24 * 3600_000); // until restart()
        continue;
      }
      const wait = retryInMs ?? BACKOFF_MS[Math.min(failures++, BACKOFF_MS.length - 1)];
      await sleep(wait);
    }
  })();

  return {
    stop() {
      stopped = true;
      abort?.abort();
      wake?.();
      setState('off');
    },
    /** Drop the current wait (or a stalled stream) and connect again now. */
    reconnectNow() {
      if (stopped) return;
      if (state === 'live') return;
      failures = 0;
      abort?.abort();
      wake?.();
    },
    /** Close the stream (app sent to background on a phone); `restart` reopens it. */
    pause() {
      paused = true;
      abort?.abort();
    },
    /** Open a fresh stream now, whatever the current state (app back in the foreground). */
    restart() {
      if (stopped) return;
      paused = false;
      failures = 0;
      abort?.abort();
      wake?.();
    },
  };
}
