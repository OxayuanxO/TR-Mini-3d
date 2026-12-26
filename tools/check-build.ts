// The last look at web/dist before it goes out: is everything there, does it fit into Cloudflare's free plan with room to spare, and is it whole?
// node tools/check-build.ts [folder]
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { LIMITS } from '../shared/config.ts';

const dir = process.argv[2] ?? new URL('../web/dist/', import.meta.url).pathname,
  walk = (d: string): string[] =>
    readdirSync(d, { withFileTypes: true }).flatMap((f) =>
      f.isDirectory() ? walk(join(d, f.name)) : [join(d, f.name)],
    ),
  files = walk(dir).map((f) => ({ name: relative(dir, f), size: statSync(f).size })),
  mb = (n: number) => `${(n / 2 ** 20).toFixed(1)} MiB`,
  big = files.reduce((a, b) => (b.size > a.size ? b : a)),
  all = files.reduce((n, f) => n + f.size, 0);
for (const f of [
  'index.html',
  '404.html',
  'sw.js',
  'version.json',
  '_headers',
  'manifest.webmanifest',
  'data/timetable.json',
  'data/hub.json',
])
  assert(existsSync(join(dir, f)), `${f} is missing`);
assert(files.length < LIMITS.files, `${files.length} files, at most ${LIMITS.files} may go out`);
assert(big.size < LIMITS.file, `${big.name} has ${mb(big.size)}, at most ${mb(LIMITS.file)} may go out`);
const empty = files.filter((f) => !f.size);
assert(!empty.length, `empty: ${empty.map((f) => f.name).join(', ')}`);
// what the first page asks for is there
for (const [, src] of readFileSync(join(dir, 'index.html'), 'utf8').matchAll(/(?:src|href)="\/([^"#?]+)"/g))
  assert(existsSync(join(dir, src)), `index.html asks for ${src}`);
assert(!files.some((f) => /\.map$|\.env|\.dev\.vars/.test(f.name)), 'something that is not for visitors');
console.log(`build fit to publish: ${files.length} files, ${mb(all)}, the largest ${big.name} with ${mb(big.size)}`);
