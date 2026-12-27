// Makes the page that stays at the old address and sends visitors on: node tools/moved/make.ts <new address> <folder>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SETTINGS } from '../../shared/moved.ts';

const [to, dir] = process.argv.slice(2),
  site = new URL(to).href,
  read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
if (!dir || !/^https:\/\/[\w.-]+\/$|^http:\/\/localhost:\d+\/$/.test(site))
  throw new Error('node tools/moved/make.ts https://… folder');
const page = read('index.html')
  .replaceAll('NEW_SITE', site)
  .replace('SETTING_NAMES', JSON.stringify(Object.keys(SETTINGS)));
mkdirSync(dir, { recursive: true });
// GitHub Pages answers every other address with 404.html: old links to parts of the site lead on as well
for (const [f, x] of [
  ['index.html', page],
  ['404.html', page],
  ['sw.js', read('sw.js')],
])
  writeFileSync(join(dir, f), x);
console.log(`${dir} sends on to ${site}`);
