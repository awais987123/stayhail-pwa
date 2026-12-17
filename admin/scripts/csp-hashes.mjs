// Runs after `next build` (npm "postbuild"). Every admin page is prerendered as static HTML, and that HTML
// carries a few inline bootstrap scripts (Turbopack chunk list, React Server Component payload). Nonces
// cannot be used on static pages, so instead of allowing every inline script ('unsafe-inline'), we hash
// exactly the inline scripts this build produced. proxy.ts allows only these hashes.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.join(process.cwd(), '.next', 'server', 'app');
const out = path.join(process.cwd(), '.next', 'csp-inline-scripts.json');

function* htmlFiles(dir) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) yield* htmlFiles(p);
    else if (name.endsWith('.html')) yield p;
  }
}

// Inline = a <script> element without a src attribute. The browser hashes the element's text exactly as
// it appears in the document (script content is raw text: no entity decoding), encoded as UTF-8.
const INLINE = /<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/gi;
const hashes = new Set();
const pages = {};
for (const file of htmlFiles(root)) {
  const html = readFileSync(file, 'utf8');
  let n = 0;
  for (const m of html.matchAll(INLINE)) {
    if (!m[1]) continue;
    hashes.add(`'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
    n++;
  }
  pages[path.relative(root, file).replaceAll('\\', '/')] = n;
}
if (Object.keys(pages).length === 0) {
  console.error('csp-hashes: no prerendered HTML found under .next/server/app');
  process.exit(1);
}
writeFileSync(out, JSON.stringify({ generatedAt: new Date().toISOString(), pages, hashes: [...hashes].sort() }, null, 2));
console.log(`csp-hashes: ${hashes.size} inline script hashes from ${Object.keys(pages).length} pages → .next/csp-inline-scripts.json`);
