import { readFileSync } from 'node:fs';
import path from 'node:path';

import { NextResponse } from 'next/server';

/**
 * Content-Security-Policy for the admin console (production only).
 *
 * - Scripts: only our own files ('self') plus the exact inline bootstrap scripts of this build, by hash
 *   (scripts/csp-hashes.mjs writes them after `next build`). No 'unsafe-inline', no 'unsafe-eval'.
 * - Network, images and video: only this site and the StayHail API (NEXT_PUBLIC_API_URL).
 * - Styles keep 'unsafe-inline': prerendered pages contain React `style` attributes, which cannot be
 *   allowed by nonce on static pages. Injected CSS cannot run code; it is the documented exception.
 * - `next dev` (hot reload uses eval and websockets) gets no CSP.
 */
const API_ORIGIN = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_API_URL ?? '').origin;
  } catch {
    return '';
  }
})();

let policy: string | null = null;

function buildPolicy(): string {
  let hashes: string[] = [];
  try {
    hashes = JSON.parse(readFileSync(path.join(process.cwd(), '.next', 'csp-inline-scripts.json'), 'utf8')).hashes;
  } catch {
    // Fail closed: without the hash list the pages cannot start. The Docker build refuses to ship an
    // image without it, so this only happens if the build step was skipped.
    console.error('CSP: .next/csp-inline-scripts.json is missing; run `npm run build` (it generates the list)');
  }
  const api = API_ORIGIN ? ` ${API_ORIGIN}` : '';
  return [
    "default-src 'self'",
    `script-src 'self' ${hashes.join(' ')}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${api}`,
    `media-src 'self' blob:${api}`,
    "font-src 'self' data:",
    `connect-src 'self'${api}`,
    "object-src 'none'",
    "frame-src 'none'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(API_ORIGIN.startsWith('https://') ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}

export function proxy() {
  const response = NextResponse.next();
  if (process.env.NODE_ENV !== 'production') return response;
  policy ??= buildPolicy();
  response.headers.set('Content-Security-Policy', policy);
  return response;
}

export const config = {
  // Pages only: static files, images and the favicon do not need a policy.
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
