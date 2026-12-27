// Runs a whole day through the same geometry the 3D view uses: legs must join, trains must not overlap, switches must not be asked for two positions at once.
import { readFileSync, readdirSync } from 'node:fs';
import { Zone, Zones, at, roofAt, type Leg, type StationFile } from '../../web/src/scene/zone.ts';
import { loadDays } from '../../pipeline/src/archive.ts';
import { net, solve, yards } from '../../pipeline/src/plan.ts';
import { timeInSection } from '../../shared/model/dispatch.ts';
import { hms, locate } from '../../shared/model/engine.ts';
const dir = new URL('../../data/rail/stations/', import.meta.url).pathname,
  zones = new Zones(),
  nm = (c: string) => net.stations.get(c)!.n,
  date = process.argv[2] ?? '20261214';
for (const f of readdirSync(dir)) {
  const z = new Zone(JSON.parse(readFileSync(dir + f, 'utf8')) as StationFile);
  zones.all.set(z.code, z);
}
const v = loadDays()
    .find((d) => d.date === date)!
    .versions.at(-1)!,
  { trains, got } = solve(v, date);
type P3 = [number, number, number];
const U = 1 / (40075016.686 * Math.cos((23.7 * Math.PI) / 180)),
  gap = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[1] - b[1]) / U;
const jointAt = new Map<string, number>();
const halfRoof = new Set<string>();
let legs = 0,
  missing = 0,
  joint = 0,
  stopGap = 0;
const ratio: string[] = [],
  path = new Map<string, Leg>();
const uses = new Map<string, { t0: number; t1: number; leg: number; no: string }[]>();
trains.forEach((t, ti) => {
  let end: P3 | null = null;
  for (let i = 1; i < t.calls.length; i++) {
    const a = t.calls[i - 1],
      b = t.calls[i],
      l = zones.leg(a.c, b.c, got[ti].k[i - 1], got[ti].k[i], !!b.alt);
    legs++;
    if (!l) {
      missing++;
      end = null;
      continue;
    }
    path.set(`${ti}/${i}`, l);
    if (gap(at(l.a, l.a.len, [0, 0, 0]), at(l.b, 0, [0, 0, 0])) > 1.5) {
      joint++;
      const g = `${nm(a.c)}→${nm(b.c)}${b.alt ? '~' : ''} 股${got[ti].k[i - 1]}→${got[ti].k[i]} ${gap(at(l.a, l.a.len, [0, 0, 0]), at(l.b, 0, [0, 0, 0])).toFixed(0)}m`;
      jointAt.set(g, (jointAt.get(g) ?? 0) + 1);
    }
    // a tunnel goes on across the hand-over point half way between two stations: roofed on one side only means the cab sees daylight flash up there
    if ((roofAt(l.a, l.a.len - 0.3) === 0) !== (roofAt(l.b, 0.3) === 0)) halfRoof.add(`${nm(a.c)}→${nm(b.c)}`);
    const s = at(l.a, 0, [0, 0, 0]);
    if (end && gap(end, s) > 1.5) stopGap++;
    end = at(l.b, l.b.len, [0, 0, 0]);
    const m = net.section.get(`${a.c}>${b.c}`)!.s.m;
    if (Math.abs(l.len / m - 1) > 0.12 && Math.abs(l.len - m) > 150)
      ratio.push(`${nm(a.c)}→${nm(b.c)} ${Math.round(l.len)}/${m}`);
    for (const [h, off] of [
      [l.a, 0],
      [l.b, l.a.len],
    ] as const)
      for (const x of h.sw) {
        const f = (off + x.at) / l.len,
          w = timeInSection(t, i, f),
          key = `${h.zone.code}/${x.i}`;
        (uses.get(key) ?? uses.set(key, []).get(key)!).push({ t0: w - 8, t1: w + 8, leg: x.leg, no: t.no });
      }
  }
});
let both = 0;
const bothAt = new Map<string, number>();
for (const [k, l] of uses) {
  l.sort((p, q) => p.t0 - q.t0);
  for (let i = 1; i < l.length; i++)
    if (l[i].t0 < l[i - 1].t1 && l[i].leg !== l[i - 1].leg) {
      both++;
      const n = nm(k.split('/')[0]);
      bothAt.set(n, (bothAt.get(n) ?? 0) + 1);
    }
}
// three points on every train every 10 s; two trains may not be in the same place
let hits = 0;
const hitAt = new Map<string, number>();
for (let s = 4 * 3600 + 1800; s < 24.5 * 3600; s += 10) {
  const cell = new Map<string, { ti: number; p: P3 }[]>();
  trains.forEach((t, ti) => {
    const w = locate(t, s);
    if (!w) return;
    const i = w.kind === 'run' ? w.from + 1 : Math.min(w.at + 1, t.calls.length - 1),
      l = path.get(`${ti}/${i}`);
    if (!l) return;
    const x = w.kind === 'run' ? w.frac * l.len : w.at === t.calls.length - 1 ? l.len : 0;
    for (const d of [-60, 0, 60]) {
      const q = x + d;
      if (q < 0 || q > l.len) continue;
      const p: P3 = q <= l.a.len ? at(l.a, q, [0, 0, 0]) : at(l.b, q - l.a.len, [0, 0, 0]),
        cx = Math.round(p[0] / U / 8),
        cy = Math.round(p[1] / U / 8);
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (const o of cell.get(`${cx + a},${cy + b}`) ?? [])
            if (o.ti !== ti && gap(o.p, p) < 2 && Math.abs(o.p[2] - p[2]) < 3) {
              hits++;
              const k = `${nm(t.calls[Math.max(0, i - 1)].c)} ${trains[o.ti].no}/${t.no}`;
              hitAt.set(k, (hitAt.get(k) ?? 0) + 1);
            }
      const k = `${cx},${cy}`;
      (cell.get(k) ?? cell.set(k, []).get(k)!).push({ ti, p });
    }
  });
}
console.log(date, {
  legs,
  missing,
  jointGaps: joint,
  roofHoles: halfRoof.size,
  stopGaps: stopGap,
  lengthOff: new Set(ratio).size,
  switchConflicts: both,
  switchUses: [...uses.values()].reduce((t, l) => t + l.length, 0),
  overlapSamples: hits,
  overlapPairs: hitAt.size,
});
if (jointAt.size)
  console.log(
    '  接點不連續：',
    [...jointAt]
      .slice(0, 10)
      .map(([k, n]) => `${k}×${n}`)
      .join('；'),
  );
if (ratio.length) console.log('  長度差異：', [...new Set(ratio)].slice(0, 10).join('；'));
console.log(
  '  道岔同時需要兩個方向：',
  [...bothAt]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([n, c]) => `${n}${c}`)
    .join('、'),
);
console.log(
  '  車體重疊：',
  [...hitAt]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 24)
    .map(([n, c]) => `${n}×${c}`)
    .join('；'),
);
void hms;
if (halfRoof.size) console.log('  隧道中間少了屋頂：', [...halfRoof].slice(0, 12).join('、'));
if (missing || joint || stopGap || halfRoof.size) process.exitCode = 1;
