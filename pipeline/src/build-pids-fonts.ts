// Cuts the dot fonts of TR-PIDS-Onboard-Simulator down to the characters the displays here can need: every station name, every fixed sentence, and all Latin letters.
// Usage: node pipeline/src/build-pids-fonts.ts <that repository>/data/fonts
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { FACES } from '../../web/src/pids/faces.ts';
import type { FontFile } from '../../web/src/pids/led.ts';

const root = new URL('../../', import.meta.url), out = new URL('web/src/pids/fonts/', root), read = (p: string) => readFileSync(new URL(p, root), 'utf8');
/** Every character that may be written on a display. */
export const needed = (): Set<string> => {
  const names = (JSON.parse(read('data/rail/network.json')) as { stations: { n: string; en: string }[] }).stations.flatMap((s) => [s.n.replaceAll('臺', '台'), s.en]), ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
  return new Set([...names.join(''), ...ascii, ...read('web/src/pids/faces.ts').replace(/\/\/.*$/gm, ''), ...read('web/src/pids/words.ts').replace(/\/\/.*$/gm, '')].filter((c) => c >= ' '));
};
if (process.argv[2]) {
  const want = needed(), used = new Set(Object.values(FACES).flatMap((f) => f.fonts));
  for (const f of readdirSync(process.argv[2]).filter((x) => x.endsWith('.json') && used.has(x.slice(0, -5)))) {
    const doc = JSON.parse(readFileSync(`${process.argv[2]}/${f}`, 'utf8')) as FontFile, raw = Buffer.from(doc.data, 'base64'), chars: string[] = [], widths: number[] = [], parts: Buffer[] = []; let off = 0;
    [...doc.chars].forEach((ch, i) => { const w = typeof doc.w === 'number' ? doc.w : doc.w[i], n = ((w + 7) >> 3) * doc.h; if (want.has(ch)) { chars.push(ch); widths.push(w); parts.push(raw.subarray(off, off + n)); } off += n; });
    const text = JSON.stringify({ name: doc.name, h: doc.h, w: typeof doc.w === 'number' ? doc.w : widths, chars: chars.join(''), data: Buffer.concat(parts).toString('base64') }); writeFileSync(new URL(f, out), `${text}\n`); console.log(f, chars.length, 'characters,', text.length, 'bytes');
  }
}
