// Notes from where to where each train number in the duties of data/formations.json runs now. When TRA gives a number to another train some
// day, the duty written down here no longer speaks for it, and its cars go back to being drawn by the general rules. Run after changing the duties.
import { readFileSync, writeFileSync } from 'node:fs';
import { loadDays } from './archive.ts';
import { trainOf } from './plan.ts';
const root = new URL('../../', import.meta.url).pathname,
  f = JSON.parse(readFileSync(`${root}data/formations.json`, 'utf8')) as Record<
    'tones' | 'duties',
    { periods: { duties: { runs: string; among?: [string, number][] }[] }[] }
  >,
  days = loadDays(),
  went: Record<string, string[]> = {};
const nos = new Set(
  [f.tones, f.duties].flatMap((t) => t.periods.flatMap((p) => p.duties.flatMap((d) => d.runs.split(/[-=]/)))),
);
nos.delete('0');
for (const id of new Set(days.flatMap((d) => d.versions.flatMap((v) => v.trains)))) {
  const t = trainOf(id);
  if (!t || !nos.has(t.no)) continue;
  const od = `${t.calls[0].c}>${t.calls.at(-1)!.c}`,
    l = (went[t.no] ??= []);
  if (!l.includes(od)) l.push(od);
}
// What the trains on the duties have in common with others: which cars run from and to each station, and under each hundred of numbers. Trains TRA adds or renumbers later are judged by it.
const like: {
    ends: Record<string, Record<string, number>>;
    nos: Record<string, Record<string, number>>;
    all: Record<string, number>;
  } = { ends: {}, nos: {}, all: {} },
  add = (o: Record<string, number>, k: string, w: number) => {
    o[k] = +((o[k] ?? 0) + w).toFixed(3);
  };
for (const d of f.duties.periods.at(-1)!.duties) {
  const sum = d.among!.reduce((n, [, w]) => n + w, 0);
  for (const no of d.runs.split(/[-=]/))
    for (const od of went[no]?.slice(0, 1) ?? [])
      for (const [set, w] of d.among!) {
        add(like.all, set, w / sum);
        for (const c of od.split('>')) add((like.ends[c] ??= {}), set, w / sum);
        add((like.nos[Math.floor(+no / 100)] ??= {}), set, w / sum);
      }
}
writeFileSync(
  `${root}data/duty-trains.json`,
  `${JSON.stringify({ note: '編組運用表裡每個車次在當時的起訖站，由 npm run duties 產生。日後車次改給別的列車用，就不再套用舊的運用表。like 是運用表裡各起訖站、各百位車次用哪些車，運用表沒有的車次依它推估。', from: days[0].date, to: days.at(-1)!.date, like, went }).replace(/\],"/g, '],\n"')}\n`,
);
console.log(
  `${Object.keys(went).length} of ${nos.size} train numbers in the duties, ${Object.values(went).filter((l) => l.length > 1).length} with more than one route`,
);
