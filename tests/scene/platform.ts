// Platforms: which lights exist, when they show, when doors open, and that the doors of every passenger car can.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { locate, type Call } from '../../shared/model/engine.ts';
import {
  DOOR_TIME,
  faces,
  facesOf,
  hasLights,
  hasStaff,
  ropesUp,
  SPACING,
  stand,
  standAt,
  standing,
  wallAt,
  warns,
} from '../../web/src/scene/platform.ts';
import { OPEN, PLANE, POST, RopeDoor, SHUT, type Spec } from '../../web/src/scene/station/rope.ts';
import { mx, my, unit, Zone } from '../../web/src/scene/zone.ts';
import { isEngine, rawCar, STOCK, type Lod } from '../../web/src/scene/cars/stock.ts';
import { loadDays } from '../../pipeline/src/archive.ts';
import { net, solve, stock, yards } from '../../pipeline/src/plan.ts';
import { Rolling } from '../../web/src/core/rolling.ts';

const root = new URL('../../', import.meta.url).pathname,
  signs = JSON.parse(readFileSync(`${root}data/platform-signs.json`, 'utf8')),
  code = (n: string) => net.data.stations.find((s) => s.n === n)!.c;
// the lists name stations that exist; 福隆 has the lights on platform 1 only
assert.equal(signs.lights.stations.length, 130);
for (const c of [...signs.lights.stations, ...signs.staffed.stations, ...Object.keys(signs.lights.only)])
  assert(net.stations.has(c), `no station ${c}`);
assert(hasLights(code('臺北'), '3A'));
assert(hasLights(code('福隆'), '1'));
assert(hasLights(code('福隆'), '1B'));
assert(!hasLights(code('福隆'), '2A'));
assert(!hasLights(code('宜蘭'), '1'));
assert(hasStaff(code('臺中')));
assert(!hasStaff(code('永靖')));
assert(!hasStaff(code('大慶')));

// every track with a platform finds its edge, on one side, next to the rails
let edges = 0,
  lost = 0,
  spots = 0;
const zoneAt = new Map<string, Zone>();
for (const f of readdirSync(`${root}data/rail/stations`)) {
  const z = new Zone(JSON.parse(readFileSync(`${root}data/rail/stations/${f}`, 'utf8'))),
    u = unit(z.f.base[1]),
    x = mx(z.f.base[0]),
    y = my(z.f.base[1]),
    got = faces(z, (p) => [(p[0] - x) / u, -(p[1] - y) / u, p[2]]);
  zoneAt.set(z.code, z);
  for (const t of z.f.tracks)
    for (const [pi] of t.plats) {
      edges++;
      if (!got.some((g) => g.track === t.id && g.plat === pi)) lost++;
    }
  for (const g of got) {
    spots += g.spots.length;
    for (let i = 1; i < g.spots.length; i++)
      assert(
        Math.hypot(g.spots[i][0] - g.spots[i - 1][0], g.spots[i][1] - g.spots[i - 1][1]) >= SPACING * 0.6,
        `lamps of ${z.code} crowd together`,
      );
    assert(g.reach[0] + g.reach[1] >= 0);
  }
}
assert(lost <= edges * 0.01, `${lost} of ${edges} platform edges were not found`);

// platforms are as long as they were measured on aerial photographs (data/platform-measured.json); lengths are estimated only where those show nothing
{
  type P = [number, number];
  const m = JSON.parse(readFileSync(`${root}data/platform-measured.json`, 'utf8')) as {
      stations: Record<string, { ends: [P, P]; m: number }[]>;
      missing: Record<string, unknown[]>;
      unseen: Record<string, string>;
    },
    off: string[] = [];
  let n = 0,
    est = 0;
  for (const [c, l] of Object.entries(m.stations))
    for (const {
      ends: [a, b],
      m: long,
    } of l) {
      const k = Math.cos((a[1] * Math.PI) / 180) * 111320,
        u = [(b[0] - a[0]) * k, (b[1] - a[1]) * 110800],
        d = Math.hypot(u[0], u[1]),
        at = (q: P) => [
          ((q[0] - a[0]) * k * u[0] + (q[1] - a[1]) * 110800 * u[1]) / d,
          Math.abs((q[0] - a[0]) * k * u[1] - (q[1] - a[1]) * 110800 * u[0]) / d,
        ];
      const by = Math.min(
        ...zoneAt
          .get(c)!
          .f.platforms.filter((p) => p.fix !== undefined && Math.min(...p.p.map((q) => at(q)[1])) < 14)
          .map((p) => {
            const s = p.p.map((q) => at(q)[0]);
            return Math.max(Math.abs(Math.min(...s)), Math.abs(Math.max(...s) - d));
          }),
      );
      n++;
      if (!(by < 9)) off.push(`${net.stations.get(c)!.n} ${long} m 差 ${by.toFixed(0)} m`);
    }
  for (const [c, z] of zoneAt)
    for (const p of z.f.platforms)
      if (p.add) {
        est++;
        assert(
          m.unseen[c] || p.z < -5,
          `${net.stations.get(c)!.n}: the length of a platform that can be measured is an estimate`,
        );
      }
  console.log(
    `platform lengths: ${n} measured, ${est} estimated; ends other than measured: ${off.join('、') || 'none'}`,
  );
  assert(off.length <= 2, 'platforms are not as long as they were measured');
}

// trains stand on them
const day = loadDays().at(-1)!,
  v = day.versions.at(-1)!,
  { trains, got: tracks } = solve(v, day.date),
  formations = stock(),
  raw = JSON.parse(readFileSync(`${root}data/rail/network.json`, 'utf8'));
{
  const rolling = new Rolling(
      { net: { data: raw, stations: new Map(raw.stations.map((s: { c: string }) => [s.c, s])) } } as never,
      formations,
    ),
    got = tracks,
    over = new Map<string, number>();
  let stood = 0,
    out = 0,
    wall = 0;
  trains.forEach((t, ti) => {
    const len = formations.sets[rolling.of({ date: day.date, train: t } as never).id].cars.reduce(
        (n: number, c: string) => n + STOCK[c.replace('!', '')].len,
        0,
      ),
      half = len / 2,
      k = got[ti].k;
    t.calls.forEach((c, i) => {
      const z = zoneAt.get(c.c),
        f = z && facesOf(z).find((x) => x.track === k[i]);
      if (c.pass || !z || !f) return;
      const out_ = i < t.calls.length - 1,
        way = out_ ? 'out' : 'in',
        nb = out_ ? t.calls[i + 1].c + (t.calls[i + 1].alt ? '~' : '') : t.calls[i - 1].c + (c.alt ? '~' : ''),
        r = z.f[way][nb]?.[k[i]],
        h = r && z.half(way, nb, k[i]);
      if (!h) return;
      const [behind, ahead] = f.dir === r[0] ? f.reach : [f.reach[1], f.reach[0]],
        o = standAt(z, k[i], way, nb, len);
      stood++;
      const w = wallAt(z, k[i], way, nb);
      if (out_ ? half - o > w : o + half > w) wall++;
      const by = Math.max(o + half - ahead, half - o - behind);
      if (by > 10) {
        out++;
        const key = `${net.stations.get(c.c)!.n}股${k[i]}`;
        over.set(key, Math.max(over.get(key) ?? 0, Math.round(by)));
      }
    });
  });
  assert.equal(stand(100, [80, 80]), 0);
  assert.equal(stand(200, [60, 140]), 40);
  assert.equal(stand(200, [150, 150], 90), -14);
  assert.equal(stand(200, [150, 150], Infinity, 90), 14);
  console.log(
    `trains past the end of their platform by over 10 m: ${out} of ${stood} stops${over.size ? `, at ${[...over].map(([k, m]) => `${k} ${m} m`).join('、')}` : ''}`,
  );
  assert.equal(wall, 0, `${wall} stops leave a train past a buffer stop`);
  assert(out <= stood * 0.01, `${out} stops leave cars past the end of the platform`);
}

// one stop, second by second
const run = (arr: number, dep: number): Call => ({ c: '', arr, dep, pass: false, m: 0 }),
  seen = (c: Call, first = false, last = false) => {
    const s: string[] = [];
    for (let t = c.arr - 1; t <= c.dep; t += 0.5) {
      const v = standing(c, t, first, last),
        k = v.open ? 'open' : v.go ? 'go' : 'shut';
      if (s.at(-1) !== k) s.push(k);
    }
    return s.join();
  };
for (const d of [20, 30, 60, 120, 900])
  assert.equal(seen(run(1000, 1000 + d)), 'shut,open,shut,go', `a stop of ${d} s`);
assert.equal(seen(run(1000, 1060), true), 'open,shut,go');
assert.equal(seen(run(1000, 1060), false, true), 'shut,open');
assert.deepEqual(standing({ ...run(1000, 1060), hold: true }, 1030, false, false), { open: false, go: false });
assert.deepEqual(standing(run(1000, 1060), 1058, false, false, true), { open: true, go: false });

// a whole day: the red lights show before every arrival and run-through and never for a train that is leaving; doors are shut whenever it moves
let stops = 0,
  through = 0,
  short = 0;
for (const tr of trains)
  for (let i = 1; i < tr.calls.length - 1; i++) {
    const c = tr.calls[i],
      at = (t: number) => {
        const w = locate(tr, t)!;
        return warns(tr.calls, w, t, i, 260);
      };
    assert(at(c.arr - 20), `${tr.no} comes in to ${c.c} without a warning`);
    assert(!at(c.arr - 60), `${tr.no} warns too early at ${c.c}`);
    if (c.pass && !c.hold) {
      through++;
      continue;
    }
    if (c.hold) continue;
    stops++;
    const dwell = c.dep - c.arr;
    if (dwell < 20) {
      short++;
      continue;
    }
    assert(!at(c.arr + 4) && !at(c.dep - 1) && !at(c.dep + 5), `${tr.no} warns while it stands or leaves at ${c.c}`);
    let open = 0;
    for (let t = c.arr; t <= c.dep; t++) open += +standing(c, t, false, false).open;
    assert(open >= Math.min(8, dwell * 0.3), `${tr.no} hardly opens its doors at ${c.c}`);
    assert(!standing(c, c.dep - 4, false, false).open);
  }
// doors: every car that carries passengers has some on both sides, and they have room to move
let doors = 0;
for (const id of Object.keys(STOCK))
  for (const lod of [0, 1, 2] as Lod[]) {
    const r = rawCar(id, lod),
      side = [0, 0];
    for (let i = 3; i < r.fx.length; i += 4)
      if (r.fx[i]) {
        side[r.fx[i] > 120 ? 1 : 0]++;
        assert(
          r.uv[((i - 3) / 4) * 2] > 0 || r.fx[i] === 120 || r.fx[i] === 240,
          `${id} has a door that does not move`,
        );
      }
    const none = lod === 2 || isEngine(id) || id.startsWith('van-');
    assert(none ? !side[0] && !side[1] : side[0] > 0 && side[1] > 0, `${id}/${lod} doors: ${side}`);
    if (lod === 0 && side[0]) doors++;
  }
// platform doors made of ropes: they stand on the platform the notice names, clear of the lamps in the floor and of the trains, and move in the right order
let gates = 0,
  served = 0;
const doorFile = JSON.parse(readFileSync(`${root}data/platform-doors.json`, 'utf8')) as {
  stations: Record<string, Spec[]>;
};
for (const [c, specs] of Object.entries(doorFile.stations))
  for (const spec of specs) {
    const z = zoneAt.get(c)!,
      f = facesOf(z).find((x) => x.track === spec.track)!,
      p = z.f.platforms[f.plat],
      here = z.f.tracks.find((t) => t.id === spec.track)!,
      name = `${net.stations.get(c)!.n} ${spec.platform}${spec.side}`;
    gates++;
    assert.equal(p.ref, spec.platform, `${name}: the track lies at platform ${p.ref}`);
    assert(
      z.f.tracks.every(
        (t) =>
          t.id === here.id ||
          t.y > here.y === z.f.tracks.find((q) => q.id !== here.id && q.plats.some(([i]) => i === f.plat))!.y > here.y,
      ),
      `${name} is not the outer side`,
    );
    const door = new RopeDoor(spec, f),
      g = door.posts,
      long = facesOf(z).find((x) => x.track === spec.track)!.spots.length * SPACING;
    assert.equal(g.length, spec.sections * 2 + 1);
    assert(
      g[0] > 0 && g.at(-1)! < long && Math.abs(g.at(-1)! - g[0] - spec.length) < 2,
      `${name}: ${g[0]} to ${g.at(-1)}`,
    );
    g.forEach((s, i) => {
      assert(Math.abs(s - Math.round(s / SPACING) * SPACING) > POST.x + 0.12, `${name}: post ${i} on a lamp`);
      if (i) assert(s - g[i - 1] > 9.4 && s - g[i - 1] < 12, `${name}: a span of ${s - g[i - 1]} m`);
    });
    assert.deepEqual(door.labels().filter((l) => l.length === 1 && l[0].endsWith('C1')).length, spec.sections);
    assert.equal(door.labels().at(-1)![0], `${spec.platform}${spec.side}-1`, 'section 1 is at the east end');
    // where every point of it is, shut, half open and open: nothing nearer to the track than 20 cm from the edge, nothing below the platform or above its ceiling
    const meshes = door.make(null as never, null as never),
      top = f.spots[0][2];
    for (const v of [0, 0.5, 1]) {
      door.lift(v);
      for (const m of meshes) {
        const at = m.geometry.getAttribute('position'),
          a = m.geometry.getAttribute('a'),
          b = m.geometry.getAttribute('b'),
          pts = a ? [a, b] : [at];
        for (const q of pts)
          for (let i = 0; i < q.count; i++) {
            const x = q.getX(i),
              y = q.getY(i),
              h = q.getZ(i) * m.scale.z + m.position.z - top;
            assert([x, y, h].every(Number.isFinite));
            assert(h > -0.02 && h < 3.0, `${name}: something ${h.toFixed(2)} m above the platform`);
            let edge = Infinity;
            for (let j = 1; j < f.spots.length; j++) {
              const A = f.spots[j - 1],
                B = f.spots[j],
                dx = B[0] - A[0],
                dy = B[1] - A[1],
                l = Math.hypot(dx, dy),
                t = ((x - A[0]) * dx + (y - A[1]) * dy) / l;
              if (t < -0.5 || t > l + 0.5) continue;
              const n = (((x - A[0]) * -dy + (y - A[1]) * dx) / l) * f.side + 0.5;
              if (Math.abs(n) < Math.abs(edge)) edge = n;
            }
            if (i % 7 === 0) assert(edge > 0.2 && edge < 1.1, `${name}: something ${edge.toFixed(2)} m from the edge`);
          }
      }
    }
    assert(Math.abs(SHUT(0) + 0.42 - 1.75) < 0.011 && OPEN > 2 && OPEN + 0.45 < POST.h);
    for (const g_ of [0, 1, 2, 3]) assert(PLANE(g_) > POST.y0 && PLANE(g_) < POST.y1);
    for (const g_ of [0, 1, 2]) assert(Math.abs(SHUT(g_) - SHUT(g_ + 1) - 0.42) < 1e-9, 'the groups leave a gap');
    trains.forEach((t, ti) =>
      t.calls.forEach((q, i) => {
        if (q.c !== c || tracks[ti].k[i] !== spec.track) return;
        if (q.pass) {
          assert.equal(ropesUp(q, q.arr, false, false), 0);
          return;
        }
        served++;
        const last = i === t.calls.length - 1,
          first = !i;
        if (last || first || q.hold) return;
        let high = 0;
        for (let x = q.arr; x <= q.dep; x += 0.5) high = Math.max(high, ropesUp(q, x, first, last));
        assert(high > 0.99, `${t.no}: the ropes only get up to ${high.toFixed(2)}`);
        assert.equal(ropesUp(q, q.dep - 1, first, last), 0, `${t.no} leaves with the ropes up`);
      }),
    );
  }
assert(gates > 0 && served > 2, `${served} trains stop at a rope door`);
for (const d of [30, 60, 120, 900]) {
  // up only when the doors of the train stand open, down before they start to close, and gently
  const c = run(1000, 1000 + d);
  let was = 0,
    opened = 0;
  for (let t = 995; t <= c.dep + 5; t += 0.1) {
    const v = ropesUp(c, t, false, false),
      train = standing(c, t, false, false).open;
    if (train) opened ||= t;
    if (v > 0) assert(train && t >= opened + DOOR_TIME - 0.11, `the ropes are up at ${t} with the doors shut`);
    assert(Math.abs(v - was) < 0.06, 'the ropes jump');
    was = v;
  }
  assert.equal(was, 0);
}
assert.equal(ropesUp({ ...run(1000, 1060), pass: true }, 1030, false, false), 0);
assert.equal(ropesUp(run(1000, 1060), 1001, false, false, true), 1);
assert.equal(ropesUp(run(1000, 1060), 990, true, false), 1);
assert.equal(ropesUp(run(1000, 1060), 1059, false, true), 1);
console.log(
  `platforms: ${edges - lost} of ${edges} edges, ${spots} lamp places; ${stops} stops and ${through} run-throughs light and open in the right order (${short} stops under 20 s); ${doors} car types with doors that open; ${gates} rope door, used by ${served} trains a day`,
);
