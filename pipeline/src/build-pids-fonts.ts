// Cuts the dot fonts of TR-PIDS-Onboard-Simulator down to the characters the displays here can need: every station name, every fixed sentence, and all Latin letters.
// The displays on the platforms have a font of their own, from TR-PIDS-Simulator.
// Usage: node pipeline/src/build-pids-fonts.ts <TR-PIDS-Onboard-Simulator>/data/fonts, or <TR-PIDS-Simulator>/led-font.js
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { FACES } from '../../web/src/scene/pids/faces.ts';
import type { FontFile } from '../../web/src/scene/pids/led.ts';

const root = new URL('../../', import.meta.url),
  out = new URL('web/src/scene/pids/fonts/', root),
  read = (p: string) => readFileSync(new URL(p, root), 'utf8');
/** Every character that may be written on a display. */
export const needed = (): Set<string> => {
  const names = (
      JSON.parse(read('data/rail/network.json')) as { stations: { n: string; en: string }[] }
    ).stations.flatMap((s) => [s.n.replaceAll('臺', '台'), s.en]),
    ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
  return new Set(
    [
      ...names.join(''),
      ...ascii,
      ...read('web/src/scene/pids/faces.ts').replace(/\/\/.*$/gm, ''),
      ...read('web/src/scene/pids/words.ts').replace(/\/\/.*$/gm, ''),
    ].filter((c) => c >= ' '),
  );
};
/** Every character the displays on the platforms may light up, apart from what an announcement brings. */
export const neededOnPlatforms = (): Set<string> =>
  new Set(
    [
      ...(JSON.parse(read('data/rail/network.json')) as { stations: { n: string }[] }).stations
        .map((s) => s.n.replaceAll('臺', '台'))
        .join(''),
      ...read('web/src/scene/station/words.ts').replace(/\/\/.*$/gm, ''),
      ...'一二三四五六七八九十上下左右大小中外東西南北往受阻恢復正常電車線斷裂故障單雙線不通接駁公路客運請改搭誤點延誤影響列車區間旅客留意廣播因天候地震豪雨颱風落石邊坡工程事故人身平交道號誌異常搶修中目前暫停行駛至時分起日月年',
      ...Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)),
    ].filter((c) => c >= ' '),
  );
/** Digits as on the display itself, read off a photograph of 社頭: 6 by 12 lamps, one lamp thick, a stroke through the zero. From TR-PIDS-Simulator. */
const DIGITS: Record<string, string> = {
  '0': '30488c8c9494a4a4c4c44830',
  '1': '2060a02020202020202020f8',
  '2': '7088040404081020408080fc',
  '3': '708804040870080404848870',
  '4': '1828284848888888fc080808',
  '5': 'fc808080f088040404848870',
  '6': '0810204040f0888484844830',
  '7': 'fc8404080808101010202020',
  '8': '708884848870888484848870',
  '9': '70888484848c740808102040',
  ':': '000030300000000000303000',
};
if (process.argv[2]?.endsWith('.js')) {
  const src = readFileSync(process.argv[2], 'utf8'),
    part = (k: string) => {
      const m = new RegExp(`[{,\\s]${k}:'((?:[^'\\\\]|\\\\.)*)'`).exec(src);
      if (!m) throw new Error(`no ${k} in the font`);
      return m[1].replace(/\\(.)/g, '$1');
    },
    want = neededOnPlatforms(),
    chars = [' ', '\u3000'],
    widths = [8, 16],
    parts: Buffer[] = [Buffer.alloc(16), Buffer.alloc(32)];
  for (const [names, data, w] of [
    ['w8', 'd8', 8],
    ['w16', 'd16', 16],
  ] as const) {
    const raw = Buffer.from(part(data), 'base64'),
      n = w * 2;
    [...part(names)].forEach((ch, i) => {
      if (!want.has(ch) || chars.includes(ch)) return;
      const own = DIGITS[ch];
      chars.push(ch);
      widths.push(w);
      parts.push(
        own
          ? Buffer.concat([Buffer.alloc(3), Buffer.from(own, 'hex'), Buffer.alloc(1)])
          : raw.subarray(i * n, i * n + n),
      );
    });
  }
  const text = JSON.stringify({
    name: 'platform',
    h: 16,
    w: widths,
    chars: chars.join(''),
    data: Buffer.concat(parts).toString('base64'),
  });
  writeFileSync(new URL('platform.json', out), `${text}\n`);
  console.log(
    'platform.json',
    chars.length,
    'characters,',
    text.length,
    'bytes; missing:',
    [...want].filter((c) => !chars.includes(c)).join(''),
  );
} else if (process.argv[2]) {
  const want = needed(),
    used = new Set(Object.values(FACES).flatMap((f) => f.fonts));
  for (const f of readdirSync(process.argv[2]).filter((x) => x.endsWith('.json') && used.has(x.slice(0, -5)))) {
    const doc = JSON.parse(readFileSync(`${process.argv[2]}/${f}`, 'utf8')) as FontFile,
      raw = Buffer.from(doc.data, 'base64'),
      chars: string[] = [],
      widths: number[] = [],
      parts: Buffer[] = [];
    let off = 0;
    [...doc.chars].forEach((ch, i) => {
      const w = typeof doc.w === 'number' ? doc.w : doc.w[i],
        n = ((w + 7) >> 3) * doc.h;
      if (want.has(ch)) {
        chars.push(ch);
        widths.push(w);
        parts.push(raw.subarray(off, off + n));
      }
      off += n;
    });
    const text = JSON.stringify({
      name: doc.name,
      h: doc.h,
      w: typeof doc.w === 'number' ? doc.w : widths,
      chars: chars.join(''),
      data: Buffer.concat(parts).toString('base64'),
    });
    writeFileSync(new URL(f, out), `${text}\n`);
    console.log(f, chars.length, 'characters,', text.length, 'bytes');
  }
}
