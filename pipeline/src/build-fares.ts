// Splits the official fare table (one 171 MB file) into one small file per origin: { destination: [km, 自強級, 莒光, 區間級, 普快, km, …] } for 順行 then 逆行.
// `--fresh` fetches the table again: the daily job does so once a week. Nothing is written unless the whole table makes sense.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { OPEN_FILES } from '../../shared/config.ts';
import { fitRates } from '../../shared/fare.ts';
import { openData } from './open-data.ts';
const root = new URL('../../', import.meta.url).pathname,
  raw = `${root}raw/fare.json`,
  out = `${root}data/fares/`;
if (!existsSync(raw) || process.argv.includes('--fresh')) {
  console.log('下載票價表（約 171 MB）');
  const table = await openData(`/${OPEN_FILES.fares}`, 600_000);
  mkdirSync(`${root}raw`, { recursive: true });
  writeFileSync(raw, table);
}
interface Row {
  startStaCode: string;
  endStaCode: string;
  directionCode: 1 | 2;
  mileage: number;
  details: { trnclassCode: number; adultTktPrice: number }[];
}
const rows = JSON.parse(readFileSync(raw, 'utf8').replace(/^﻿/, '')) as Row[],
  by = new Map<string, Record<string, number[]>>(),
  GROUPS = [[11, 1, 2, 3], [4], [5, 10, 6], [7]];
for (const r of rows) {
  const price = new Map(r.details.map((d) => [d.trnclassCode, d.adultTktPrice])),
    four = GROUPS.map((g) => {
      const v = new Set(g.map((c) => price.get(c)));
      if (v.size !== 1 || v.has(undefined)) throw new Error(`同級車種票價不一致：${r.startStaCode}→${r.endStaCode}`);
      return [...v][0]!;
    });
  const e = ((by.get(r.startStaCode) ?? by.set(r.startStaCode, {}).get(r.startStaCode)!)[r.endStaCode] ??=
    Array(10).fill(0));
  e.splice((r.directionCode - 1) * 5, 5, r.mileage, ...four);
}
for (const [c, v] of by)
  if (Object.values(v).some((e) => e.length !== 10 || !(e[1] || e[6]))) throw new Error(`${c} 缺票價`);
if (by.size < 230) throw new Error(`票價表只有 ${by.size} 個車站`);
const files = new Map([...by].map(([c, v]) => [`${c}.json`, JSON.stringify(v)])),
  was = (f: string) => (existsSync(`${out}${f}`) ? readFileSync(`${out}${f}`, 'utf8') : ''),
  changed = [...files].filter(([f, s]) => was(f) !== s).length;
// the rates per kilometre behind the table, which the price with a card is worked out from
const { rates } = JSON.parse(readFileSync(`${root}data/ticket-rules.json`, 'utf8')) as { rates: { steps: number[] } },
  pairs = (col: number) =>
    [...by.values()].flatMap((v) =>
      Object.values(v).flatMap((e): [number, number][] => (e[col] ? [[e[0], e[col]]] : [])),
    ),
  local = fitRates(pairs(3), rates.steps),
  express = fitRates(pairs(1), rates.steps);
mkdirSync(out, { recursive: true });
for (const f of readdirSync(out)) if (!files.has(f)) rmSync(`${out}${f}`);
for (const [f, s] of files) writeFileSync(`${out}${f}`, s);
writeFileSync(
  `${root}data/fare-rates.json`,
  `${JSON.stringify({ note: '由票價表反推的每公里票價，npm run fares 產生；null 代表票價表不再照這種方式計算', checked: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(new Date()), local, express })}\n`,
);
console.log(
  `fares: ${by.size} origins, ${rows.length} rows, ${changed} files changed, rates ${JSON.stringify({ local, express })}`,
);
