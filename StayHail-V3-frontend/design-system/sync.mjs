#!/usr/bin/env node
/**
 * Keeps the apps in step with the design system.
 *
 *   node design-system/sync.mjs          copy tokens + CSS into the apps, rebuild tokens.json
 *   node design-system/sync.mjs --check  exit 1 if an app copy has drifted (for CI)
 *
 * - design-system/tokens.ts        -> mobile/src/theme/tokens.ts
 * - design-system/web/stayhail.css -> admin/src/styles/stayhail.css
 * - design-system/tokens.ts        -> design-system/tokens.json (for other tools)
 * It also warns when a colour in tokens.ts and its CSS variable disagree.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const check = process.argv.includes('--check');

const pairs = [
  [join(here, 'tokens.ts'), join(root, 'mobile/src/theme/tokens.ts')],
  [join(here, 'web/stayhail.css'), join(root, 'admin/src/styles/stayhail.css')],
];

let drift = 0;
for (const [src, dest] of pairs) {
  const a = readFileSync(src, 'utf8');
  const b = existsSync(dest) ? readFileSync(dest, 'utf8') : null;
  if (a === b) continue;
  if (check) { console.error(`out of date: ${dest}`); drift++; continue; }
  writeFileSync(dest, a);
  console.log(`updated ${dest.replace(root + '/', '')}`);
}

// tokens.ts -> plain object (the file is data only: strip TS syntax and evaluate)
const ts = readFileSync(join(here, 'tokens.ts'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '')
  .replace(/ as const/g, '')
  .replace(/^export default .*$/m, '')
  .replace(/^export const /gm, 'const ');
const tokens = new Function(`${ts}\nreturn tokens;`)();
const json = JSON.stringify(tokens, null, 2) + '\n';
const jsonPath = join(here, 'tokens.json');
if (!existsSync(jsonPath) || readFileSync(jsonPath, 'utf8') !== json) {
  if (check) { console.error('out of date: design-system/tokens.json'); drift++; }
  else { writeFileSync(jsonPath, json); console.log('updated design-system/tokens.json'); }
}

// colours: tokens.ts vs CSS variables
const css = readFileSync(join(here, 'web/stayhail.css'), 'utf8');
const kebab = (k) => k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
for (const [k, v] of Object.entries(tokens.colors)) {
  const m = css.match(new RegExp(`--c-${kebab(k)}:\\s*([^;]+);`));
  if (m && m[1].trim().toLowerCase() !== String(v).toLowerCase()) console.warn(`colour mismatch: colors.${k} = ${v} but --c-${kebab(k)} = ${m[1].trim()}`);
}

if (check && drift) process.exit(1);
if (!check) console.log('design system in sync');
