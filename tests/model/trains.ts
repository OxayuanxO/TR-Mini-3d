// Runs every archived train through the movement engine and looks for impossible results.
import { readFileSync } from 'node:fs';
import { loadPatterns, loadDays } from '../../pipeline/src/archive.ts';
import { Net, makeTrain, locate, covered, timeAt, hms } from '../../shared/model/engine.ts';
const net = new Net(JSON.parse(readFileSync(new URL('../../data/rail/network.json', import.meta.url), 'utf8'))),
  nm = (c: string) => net.stations.get(c)?.n ?? c;
const pats = loadPatterns();
let lost = 0,
  legs = 0,
  inv = 0,
  jump = 0,
  back = 0;
const fast: string[] = [],
  slow: string[] = [];
const trains = pats.map((p, i) => makeTrain(net, i, p));
for (const t of trains) {
  if (!t) {
    lost++;
    continue;
  }
  for (const l of t.legs) {
    legs++;
    const kmh = ((l.m1 - l.m0) / (l.t1 - l.t0)) * 3.6;
    if (l.v * 3.6 > 150)
      fast.push(
        `${t.no} ${nm(t.calls[l.from].c)}→${nm(t.calls[l.to].c)} ${((l.m1 - l.m0) / 1000).toFixed(1)}km ${hms(l.t0, true)}-${hms(l.t1, true)} 需${(l.v * 3.6).toFixed(0)}km/h`,
      );
    if (kmh < 12 && l.m1 - l.m0 > 1500)
      slow.push(`${t.no} ${nm(t.calls[l.from].c)}→${nm(t.calls[l.to].c)} ${kmh.toFixed(0)}km/h`);
    for (const f of [0.1, 0.5, 0.9])
      if (Math.abs(covered(l, timeAt(l, f * (l.m1 - l.m0))) - f * (l.m1 - l.m0)) > 1) inv++;
  }
  let last = -1;
  for (let s = t.start; s <= t.end; s += 20) {
    // position must move forward smoothly
    const w = locate(t, s)!,
      m =
        w.kind === 'stop' ? t.calls[w.at].m : t.calls[w.from].m + w.frac * (t.calls[w.from + 1].m - t.calls[w.from].m);
    if (last >= 0 && m < last - 1) back++;
    if (last >= 0 && m - last > 20 * 60) jump++;
    last = m;
  }
}
console.log({ patterns: pats.length, lost, legs, inverseErrors: inv, jumps: jump, backwards: back });
console.log(`需超過 150 km/h：${fast.length}`, [...new Set(fast)].slice(0, 12));
console.log(`過慢：${slow.length}`, [...new Set(slow)].slice(0, 8));
const day = loadDays().find((d) => d.date === '20261214')!,
  today = day.versions.at(-1)!.trains.map((i) => trains[i]!);
console.log(
  '12/14 同時行駛：',
  [5, 7, 8, 10, 12, 15, 18, 20, 23].map((h) => `${h}時${today.filter((t) => locate(t, h * 3600)).length}`).join(' '),
);
if (lost || inv || jump || back) process.exitCode = 1;
