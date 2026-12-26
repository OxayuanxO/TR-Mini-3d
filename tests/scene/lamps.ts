// Headlights: off while running in to a stop, standing, and meeting a train; on again after leaving, once that train is past. Runs a busy part of a real day.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { hms, locate } from '../../shared/model/engine.ts';
import { atStop, BESIDE, endsOf, headlights, meeting, SIGHT, type End } from '../../web/src/scene/headlamp.ts';
import { rawCar, STOCK } from '../../web/src/scene/cars/stock.ts';
import { Rolling } from '../../web/src/core/rolling.ts';
import { wayOf, type Way } from '../../web/src/scene/way.ts';
import { Origin, Zone, Zones, type P3 } from '../../web/src/scene/zone.ts';
import { loadDays } from '../../pipeline/src/archive.ts';
import { net, solve, stock, yards } from '../../pipeline/src/plan.ts';

// on a straight track: a train coming the other way counts from SIGHT metres until its last car is past, and only on a track close by
{
  const own = {
      s: 0,
      roof: () => 0,
      cant: () => 0,
      legs: [],
      at: (s: number, o: P3) => {
        o[0] = s;
        o[1] = 0;
        o[2] = 0;
        return o;
      },
    } as Way,
    same = (p: P3) => p,
    len = 100;
  const other = (nose: number, y: number, dir: 1 | -1, z = 0): [End, End] => [
      { p: [nose, y, z], u: [dir, 0] },
      { p: [nose - dir * 200, y, z], u: [dir, 0] },
    ],
    met = (...o: [End, End][]) => meeting(own, len, o, same);
  assert(!met());
  assert(!met(other(50 + SIGHT + 10, 4, -1)));
  assert(met(other(50 + SIGHT - 10, 4, -1)));
  assert(met(other(40, 4, -1)), 'its nose is past, its cars are not');
  assert(met(other(-140, 4, -1)));
  assert(!met(other(-160, 4, -1)), 'all of it is past');
  assert(!met(other(300, 4, 1)), 'a train ahead going the same way');
  assert(!met(other(300, BESIDE + 5, -1)));
  assert(!met(other(300, 4, -1, 9)), 'on a bridge over the line');
  assert(met(other(300, 4, 1), other(400, -4, -1)));
}

// every train can be seen to switch them off: whatever leads it has headlights at its front
const formations = JSON.parse(readFileSync(new URL('../../data/formations.json', import.meta.url), 'utf8')),
  kinds = new Map<string, Set<number>>();
const lampsOf = (id: string) => {
  let k = kinds.get(id);
  if (!k) {
    const g = rawCar(id, 0) as unknown as { fx: Uint8Array };
    k = new Set();
    for (let i = 2; i < g.fx.length; i += 4) k.add(Math.round(g.fx[i] / 40));
    kinds.set(id, k);
  }
  return k;
};
for (const [name, set] of Object.entries(formations.sets as Record<string, { cars: string[] }>)) {
  const c = set.cars[0],
    flip = c[0] === '!',
    id = c.replace('!', ''),
    k = lampsOf(id);
  assert(k.has(flip ? 4 : 1), `${name}: ${id} has no headlights that can go off`);
  assert.equal(
    k.has(3) || k.has(6),
    id.startsWith('ed3') || id.startsWith('emu3000') || !!STOCK[id].bar,
    `${name}: lights of ${id} that are white in front and red behind`,
  );
}

const zones = new Zones(),
  dir = new URL('../../data/rail/stations/', import.meta.url);
for (const f of readdirSync(dir)) {
  const z = new Zone(JSON.parse(readFileSync(new URL(f, dir), 'utf8')));
  zones.all.set(z.code, z);
}
const day = loadDays().at(-1)!,
  v = day.versions.at(-1)!,
  { trains, got } = solve(v, day.date),
  raw = JSON.parse(readFileSync(new URL('../../data/rail/network.json', import.meta.url), 'utf8'));
const rolling = new Rolling(
    { net: { data: raw, stations: new Map(raw.stations.map((s: { c: string }) => [s.c, s])) } } as never,
    formations,
  ),
  len = trains.map((t) =>
    (formations.sets[rolling.of({ date: day.date, train: t } as never).id].cars as string[]).reduce(
      (n, c) => n + STOCK[c.replace('!', '')].len,
      0,
    ),
  );
const o = new Origin(121, 23.7),
  local = (p: P3) => o.local(p),
  T0 = 17 * 3600,
  T1 = 18.25 * 3600,
  was = new Map<number, { on: boolean; t: number }>(),
  left = new Map<number, number>(),
  wait: number[] = [],
  brief: string[] = [];
let seen = 0,
  on = 0,
  met = 0,
  passed = 0,
  bright = 0,
  blinks = 0;
for (let t = T0; t < T1; t++) {
  const now = trains.flatMap((x, i) => {
      const w = locate(x, t),
        way = w && wayOf(zones, x.calls, w, got[i].k, len[i]);
      return way ? [{ i, x, w, way, e: endsOf(way, len[i], local) }] : [];
    }),
    cell = new Map<string, typeof now>(),
    S = SIGHT + 160 + BESIDE,
    key = (p: P3, a = 0, b = 0) => `${Math.floor(p[0] / S) + a},${Math.floor(p[1] / S) + b}`;
  for (const q of now)
    for (const k of new Set(q.e.map((e) => key(e.p)))) (cell.get(k) ?? cell.set(k, []).get(k)!).push(q);
  const lit = new Map<number, boolean>();
  for (const q of now) {
    const near = new Set<(typeof now)[0]>();
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) for (const n of cell.get(key(q.e[0].p, a, b)) ?? []) if (n !== q) near.add(n);
    const stop = atStop(q.x.calls, q.w, got[q.i].k, q.way, len[q.i]),
      now_ = headlights(
        was.get(q.i)?.on ?? true,
        q.x.calls,
        q.w,
        got[q.i].k,
        q.way,
        len[q.i],
        [...near].map((n) => n.e),
        local,
      ),
      meet = !stop && !now_;
    lit.set(q.i, now_);
    seen++;
    if (now_) on++;
    if (meet) met++;
    if (q.w.kind === 'stop') {
      assert(!now_);
      left.set(q.i, q.x.calls[q.w.at].dep);
    } else if (now_ && left.has(q.i)) {
      wait.push(t - left.get(q.i)!);
      left.delete(q.i);
    }
    const p = was.get(q.i);
    if (!p) was.set(q.i, { on: now_, t: T0 - 99 });
    else if (p.on !== now_) {
      blinks++;
      if (t - p.t < 4)
        brief.push(
          `${q.x.no} ${hms(t)} ${p.on ? '亮' : '暗'}${t - p.t}秒 ${net.stations.get(q.x.calls[q.w.kind === 'run' ? q.w.from : q.w.at].c)!.n}${stop ? '站' : ''}`,
        );
      was.set(q.i, { on: now_, t });
    }
  }
  // nose to nose on neighbouring tracks: neither may dazzle the other
  for (const l of cell.values())
    for (const a of l)
      for (const b of l)
        if (a.i < b.i) {
          const [p, q] = [a.e[0], b.e[0]];
          if (
            Math.hypot(p.p[0] - q.p[0], p.p[1] - q.p[1]) < 60 &&
            Math.abs(p.p[2] - q.p[2]) < 4 &&
            p.u[0] * q.u[0] + p.u[1] * q.u[1] < -0.8 &&
            (q.p[0] - p.p[0]) * p.u[0] + (q.p[1] - p.p[1]) * p.u[1] > 5 &&
            Math.abs((q.p[0] - p.p[0]) * p.u[1] - (q.p[1] - p.p[1]) * p.u[0]) < 12
          ) {
            passed++;
            if (lit.get(a.i) || lit.get(b.i)) bright++;
          }
        }
}
wait.sort((a, b) => a - b);
const at = (f: number) => wait[Math.floor((wait.length - 1) * f)];
console.log(
  `${day.date} ${hms(T0)}-${hms(T1)}: headlights on ${((on / seen) * 100).toFixed(0)}% of the time, off for a meeting ${((met / seen) * 100).toFixed(1)}%; ${blinks} changes, ${brief.length} of them within 4 s${brief.length ? ` (${brief.slice(0, +(process.env.LIST ?? 6)).join('、')})` : ''}`,
);
console.log(
  `on again after leaving a stop: ${at(0.5)} s (middle), ${at(0.9)} s (nine in ten), ${at(1)} s (longest) of ${wait.length}; seconds nose to nose ${passed}, with a headlight on ${bright}`,
);
assert(passed > 200);
assert.equal(bright, 0, 'a train dazzles another one it meets');
assert(on / seen > 0.35 && on / seen < 0.85);
assert(at(0.5) <= 3, 'headlights stay off after leaving');
assert(brief.length <= blinks * 0.01, 'headlights flicker');
