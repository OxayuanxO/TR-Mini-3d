// Platforms: which lights exist, when they show, when doors open, and that the doors of every passenger car can.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { locate, type Call } from '../../shared/engine.ts';
import { applyPlan } from '../../shared/dispatch.ts';
import { faces, facesOf, hasLights, hasStaff, SPACING, stand, standAt, standing, wallAt, warns } from '../../web/src/platform.ts';
import { mx, my, unit, Zone } from '../../web/src/zone.ts';
import { isEngine, rawCar, STOCK, type Lod } from '../../web/src/cars/stock.ts';
import { loadDays } from './archive.ts';
import { net, planOf, trainsOf, yards } from './plan.ts';
import { assign } from '../../shared/yard.ts';
import { Rolling } from '../../web/src/rolling.ts';

const root = new URL('../../', import.meta.url).pathname, signs = JSON.parse(readFileSync(`${root}data/platform-signs.json`, 'utf8')), code = (n: string) => net.data.stations.find((s) => s.n === n)!.c;
// the lists name stations that exist; 福隆 has the lights on platform 1 only
assert.equal(signs.lights.stations.length, 130); for (const c of [...signs.lights.stations, ...signs.staffed.stations, ...Object.keys(signs.lights.only)]) assert(net.stations.has(c), `no station ${c}`);
assert(hasLights(code('臺北'), '3A')); assert(hasLights(code('福隆'), '1')); assert(hasLights(code('福隆'), '1B')); assert(!hasLights(code('福隆'), '2A')); assert(!hasLights(code('宜蘭'), '1')); assert(hasStaff(code('臺中'))); assert(!hasStaff(code('永靖'))); assert(!hasStaff(code('大慶')));

// every track with a platform finds its edge, on one side, next to the rails
let edges = 0, lost = 0, spots = 0; const zoneAt = new Map<string, Zone>();
for (const f of readdirSync(`${root}data/rail/stations`)) {
  const z = new Zone(JSON.parse(readFileSync(`${root}data/rail/stations/${f}`, 'utf8'))), u = unit(z.f.base[1]), x = mx(z.f.base[0]), y = my(z.f.base[1]), got = faces(z, (p) => [(p[0] - x) / u, -(p[1] - y) / u, p[2]]);
  zoneAt.set(z.code, z);
  for (const t of z.f.tracks) for (const [pi] of t.plats) { edges++; if (!got.some((g) => g.track === t.id && g.plat === pi)) lost++; }
  for (const g of got) { spots += g.spots.length; for (let i = 1; i < g.spots.length; i++) assert(Math.hypot(g.spots[i][0] - g.spots[i - 1][0], g.spots[i][1] - g.spots[i - 1][1]) >= SPACING * 0.6, `lamps of ${z.code} crowd together`); assert(g.reach[0] + g.reach[1] >= 0); }
}
assert(lost <= edges * 0.01, `${lost} of ${edges} platform edges were not found`);

// platforms are as long as they were measured on aerial photographs (data/platform-measured.json); lengths are estimated only where those show nothing
{
  type P = [number, number]; const m = JSON.parse(readFileSync(`${root}data/platform-measured.json`, 'utf8')) as { stations: Record<string, { ends: [P, P]; m: number }[]>; missing: Record<string, unknown[]>; unseen: Record<string, string> }, off: string[] = []; let n = 0, est = 0;
  for (const [c, l] of Object.entries(m.stations)) for (const { ends: [a, b], m: long } of l) {
    const k = Math.cos((a[1] * Math.PI) / 180) * 111320, u = [(b[0] - a[0]) * k, (b[1] - a[1]) * 110800], d = Math.hypot(u[0], u[1]), at = (q: P) => [((q[0] - a[0]) * k * u[0] + (q[1] - a[1]) * 110800 * u[1]) / d, Math.abs((q[0] - a[0]) * k * u[1] - (q[1] - a[1]) * 110800 * u[0]) / d];
    const by = Math.min(...zoneAt.get(c)!.f.platforms.filter((p) => p.fix !== undefined && Math.min(...p.p.map((q) => at(q)[1])) < 14).map((p) => { const s = p.p.map((q) => at(q)[0]); return Math.max(Math.abs(Math.min(...s)), Math.abs(Math.max(...s) - d)); })); n++;
    if (!(by < 9)) off.push(`${net.stations.get(c)!.n} ${long} m 差 ${by.toFixed(0)} m`);
  }
  for (const [c, z] of zoneAt) for (const p of z.f.platforms) if (p.add) { est++; assert(m.unseen[c] || p.z < -5, `${net.stations.get(c)!.n}: the length of a platform that can be measured is an estimate`); }
  console.log(`platform lengths: ${n} measured, ${est} estimated; ends other than measured: ${off.join('、') || 'none'}`);
  assert(off.length <= 2, 'platforms are not as long as they were measured');
}

// trains stand on them
const day = loadDays().at(-1)!, v = day.versions.at(-1)!, trains = applyPlan(trainsOf(v), planOf(v)), formations = JSON.parse(readFileSync(`${root}data/formations.json`, 'utf8')), raw = JSON.parse(readFileSync(`${root}data/rail/network.json`, 'utf8'));
{
  const rolling = new Rolling({ net: { data: raw, stations: new Map(raw.stations.map((s: { c: string }) => [s.c, s])) } } as never, formations), got = assign(yards, trains), over = new Map<string, number>(); let stood = 0, out = 0, wall = 0;
  trains.forEach((t, ti) => {
    const len = formations.sets[rolling.of({ date: day.date, train: t } as never).id].cars.reduce((n: number, c: string) => n + STOCK[c.replace('!', '')].len, 0), half = len / 2, k = got[ti].k;
    t.calls.forEach((c, i) => {
      const z = zoneAt.get(c.c), f = z && facesOf(z).find((x) => x.track === k[i]); if (c.pass || !z || !f) return;
      const out_ = i < t.calls.length - 1, way = out_ ? 'out' : 'in', nb = out_ ? t.calls[i + 1].c + (t.calls[i + 1].alt ? '~' : '') : t.calls[i - 1].c + (c.alt ? '~' : ''), r = z.f[way][nb]?.[k[i]], h = r && z.half(way, nb, k[i]); if (!h) return;
      const [behind, ahead] = f.dir === r[0] ? f.reach : [f.reach[1], f.reach[0]], o = standAt(z, k[i], way, nb, len); stood++;
      const w = wallAt(z, k[i], way, nb); if (out_ ? half - o > w : o + half > w) wall++;
      const by = Math.max(o + half - ahead, half - o - behind); if (by > 10) { out++; const key = `${net.stations.get(c.c)!.n}股${k[i]}`; over.set(key, Math.max(over.get(key) ?? 0, Math.round(by))); }
    });
  });
  assert.equal(stand(100, [80, 80]), 0); assert.equal(stand(200, [60, 140]), 40); assert.equal(stand(200, [150, 150], 90), -14); assert.equal(stand(200, [150, 150], Infinity, 90), 14);
  console.log(`trains past the end of their platform by over 10 m: ${out} of ${stood} stops${over.size ? `, at ${[...over].map(([k, m]) => `${k} ${m} m`).join('、')}` : ''}`);
  assert.equal(wall, 0, `${wall} stops leave a train past a buffer stop`);
  assert(out <= stood * 0.01, `${out} stops leave cars past the end of the platform`);
}

// one stop, second by second
const run = (arr: number, dep: number): Call => ({ c: '', arr, dep, pass: false, m: 0 }), seen = (c: Call, first = false, last = false) => { const s: string[] = []; for (let t = c.arr - 1; t <= c.dep; t += 0.5) { const v = standing(c, t, first, last), k = v.open ? 'open' : v.go ? 'go' : 'shut'; if (s.at(-1) !== k) s.push(k); } return s.join(); };
for (const d of [20, 30, 60, 120, 900]) assert.equal(seen(run(1000, 1000 + d)), 'shut,open,shut,go', `a stop of ${d} s`);
assert.equal(seen(run(1000, 1060), true), 'open,shut,go'); assert.equal(seen(run(1000, 1060), false, true), 'shut,open'); assert.deepEqual(standing({ ...run(1000, 1060), hold: true }, 1030, false, false), { open: false, go: false }); assert.deepEqual(standing(run(1000, 1060), 1058, false, false, true), { open: true, go: false });

// a whole day: the red lights show before every arrival and run-through and never for a train that is leaving; doors are shut whenever it moves
let stops = 0, through = 0, short = 0;
for (const tr of trains) for (let i = 1; i < tr.calls.length - 1; i++) {
  const c = tr.calls[i], at = (t: number) => { const w = locate(tr, t)!; return warns(tr.calls, w, t, i, 260); };
  assert(at(c.arr - 20), `${tr.no} comes in to ${c.c} without a warning`); assert(!at(c.arr - 60), `${tr.no} warns too early at ${c.c}`);
  if (c.pass && !c.hold) { through++; continue; } if (c.hold) continue;
  stops++; const dwell = c.dep - c.arr; if (dwell < 20) { short++; continue; }
  assert(!at(c.arr + 4) && !at(c.dep - 1) && !at(c.dep + 5), `${tr.no} warns while it stands or leaves at ${c.c}`); let open = 0; for (let t = c.arr; t <= c.dep; t++) open += +standing(c, t, false, false).open; assert(open >= Math.min(8, dwell * 0.3), `${tr.no} hardly opens its doors at ${c.c}`); assert(!standing(c, c.dep - 4, false, false).open);
}
// doors: every car that carries passengers has some on both sides, and they have room to move
let doors = 0;
for (const id of Object.keys(STOCK)) for (const lod of [0, 1, 2] as Lod[]) {
  const r = rawCar(id, lod), side = [0, 0]; for (let i = 3; i < r.fx.length; i += 4) if (r.fx[i]) { side[r.fx[i] > 120 ? 1 : 0]++; assert(r.uv[((i - 3) / 4) * 2] > 0 || r.fx[i] === 120 || r.fx[i] === 240, `${id} has a door that does not move`); }
  const none = lod === 2 || isEngine(id) || id.startsWith('van-'); assert(none ? !side[0] && !side[1] : side[0] > 0 && side[1] > 0, `${id}/${lod} doors: ${side}`); if (lod === 0 && side[0]) doors++;
}
console.log(`platforms: ${edges - lost} of ${edges} edges, ${spots} lamp places; ${stops} stops and ${through} run-throughs light and open in the right order (${short} stops under 20 s); ${doors} car types with doors that open`);
