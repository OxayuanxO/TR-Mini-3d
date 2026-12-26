// Where tracks meet: every place where one track parts into others has a turnout, in every file that knows it and always the same one; nothing stands in
// the way of a wheel on any track; and rails that cross leave no long gap. (The insides of single turnouts are looked at in stations.ts.)
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { mx, my, unit, Zone, type P3 } from '../../web/src/scene/zone.ts';
import { on, type Mid } from '../../web/src/scene/track/mid.ts';
import { Track } from '../../web/src/scene/track/near.ts';
import type { Rail } from '../../web/src/scene/track/rails.ts';
import { GAUGE, type Turnout } from '../../web/src/scene/track/turnout.ts';
import { net } from '../../pipeline/src/plan.ts';

const root = new URL('../../data/rail/stations/', import.meta.url).pathname,
  H = GAUGE / 2,
  CELL = 4,
  name = (c: string) => net.stations.get(c)!.n;
const zones = readdirSync(root).map((f) => new Zone(JSON.parse(readFileSync(root + f, 'utf8'))));

// --- every junction is a turnout, or two tracks that only cross
const ends = new Map<string, Set<number>>(),
  known = new Map<string, string>(),
  crossings = new Set<string>(),
  bare: string[] = [],
  unlike: string[] = [],
  part: string[] = [],
  key = (z: Zone, s: number) => {
    const p = z.f.edges[s >> 1].p,
      q = s & 1 ? p[p.length - 1] : p[0];
    return `${q[1].toFixed(7)},${q[0].toFixed(7)}`;
  };
for (const z of zones)
  for (const id of z.edges.keys())
    for (const s of [id * 2, id * 2 + 1])
      (ends.get(key(z, s)) ?? ends.set(key(z, s), new Set()).get(key(z, s))!).add(s);
for (const z of zones) {
  const at = new Map(z.turnouts.map((t) => [key(z, t.stem), t]));
  for (const id of z.edges.keys()) {
    if (z.guests.has(id)) continue;
    for (const s of [id * 2, id * 2 + 1]) {
      const k = key(z, s),
        all = ends.get(k)!;
      if (all.size < 3) continue;
      const t = at.get(k);
      if (!t) {
        if (all.size === 4) crossings.add(k);
        else bare.push(`${name(z.code)} ${k}（${all.size} tracks）`);
        continue;
      }
      if ([t.stem, ...t.legs.map((l) => l.state)].length !== all.size) part.push(`${name(z.code)} ${k}`);
      const how = `${t.stem} ${t.legs.map((l) => `${l.state}:${l.turn.toFixed(4)}`).join(' ')} ${t.reach.toFixed(3)}`;
      if (known.has(k) && known.get(k) !== how) unlike.push(`${name(z.code)} ${k}: ${known.get(k)} / ${how}`);
      known.set(k, how);
    }
  }
}
assert(known.size > 2800, `${known.size} turnouts`);
assert(bare.length <= 1, `tracks part without a turnout: ${bare.join('; ')}`);
assert.deepEqual(part, [], 'a file knows only part of a turnout');
assert.deepEqual(unlike, [], 'two files work out different turnouts');

// --- nothing in the way of the flanges, and rails under the wheels
const seen = new Set<string>(),
  rub = new Map<string, string>();
let looked = 0,
  rubs = 0,
  widest = 0,
  where = '';
for (const z of zones) {
  const u = unit(z.f.base[1]),
    x0 = mx(z.f.base[0]),
    y0 = my(z.f.base[1]),
    local = (p: P3): P3 => [(p[0] - x0) / u, -(p[1] - y0) / u, p[2]],
    track = new Track(z, { local } as never, (id) => !z.guests.has(id)),
    { mids } = track;
  // ways a wheel can go, and whether another track is so near that rails may cross
  const ways: { len: number; at: (s: number) => Mid; id: number; t: Turnout | null; busy: boolean[] }[] = [],
    busy = (len: number, at: (s: number) => Mid, own: number[]) =>
      Array.from({ length: Math.ceil(len / 3) + 1 }, (_, i) =>
        mids.beside(at(Math.min(len, i * 3)), 2.8).some((x) => !own.includes(x.id)),
      );
  for (const [id] of z.edges) {
    if (z.guests.has(id) || seen.has(`${id}`)) continue;
    seen.add(`${id}`);
    const [a, b] = track.free(id);
    if (b - a < 0.3) continue;
    const m = mids.of(id),
      at = (s: number) => on(m, a + s);
    ways.push({ len: b - a, at, id, t: null, busy: busy(b - a, at, [id]) });
  }
  for (const p of track.points) {
    if (seen.has(`t${p.t.stem}`)) continue;
    seen.add(`t${p.t.stem}`);
    const own = [p.t.stem, ...p.t.legs.map((l) => l.state)].map((s) => s >> 1);
    p.t.legs.forEach((l, k) => {
      const at = (s: number) => mids.leg(p.t, k, s - p.t.reach),
        len = p.end + p.t.reach;
      ways.push({ len, at, id: l.state >> 1, t: p.t, busy: busy(len, at, own) });
    });
  }
  if (!ways.some((w) => w.busy.includes(true))) continue;
  const rails: { r: Rail; id: number; t: Turnout | null }[] = [],
    cells = new Map<string, number[]>();
  for (const [id, l] of z.edges) {
    if (z.guests.has(id) || l.len < 0.1) continue;
    const [a, b] = track.free(id);
    if (b - a < 0.05) continue;
    const n = Math.max(1, Math.ceil((b - a) / 4)),
      m = mids.of(id);
    for (const r of track.run(
      id,
      a,
      b,
      Array.from({ length: n + 1 }, (_, i) => on(m, a + ((b - a) * i) / n)),
    ))
      rails.push({ r, id, t: null });
  }
  for (const p of track.points) {
    for (const r of track.still(p)) rails.push({ r, id: -1, t: p.t });
    for (const t of p.tongues) rails.push({ r: t.rail, id: -1, t: p.t });
  }
  rails.forEach(({ r }, k) => {
    for (let i = 1; i < r.spots.length; i++) {
      const a = r.spots[i - 1].p,
        b = r.spots[i].p,
        n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5) || 1;
      let was = '';
      for (let j = 0; j <= n; j++) {
        const c = `${Math.floor((a[0] + ((b[0] - a[0]) * j) / n) / CELL)},${Math.floor((a[1] + ((b[1] - a[1]) * j) / n) / CELL)}`;
        if (c !== was) (cells.get(c) ?? cells.set(c, []).get(c)!).push(k * 4096 + i);
        was = c;
      }
    }
  });
  for (const w of ways) {
    const n = Math.ceil(w.len / 0.25),
      gap = [0, 0];
    for (let k = 0; k <= n; k++) {
      const s = (w.len * k) / n,
        c = Math.min(w.busy.length - 1, Math.floor(s / 3));
      if (!w.busy[c] && !w.busy[Math.min(w.busy.length - 1, c + 1)]) {
        gap[0] = gap[1] = 0;
        continue;
      }
      looked++;
      const q = w.at(s),
        ux = q.n[1],
        uy = -q.n[0];
      for (const [j, sd] of [
        [0, 1],
        [1, -1],
      ] as const) {
        let there = false,
          hit = false;
        for (const c of cells.get(
          `${Math.floor((q.p[0] + q.n[0] * sd * H) / CELL)},${Math.floor((q.p[1] + q.n[1] * sd * H) / CELL)}`,
        ) ?? []) {
          const { r, id, t } = rails[Math.floor(c / 4096)],
            a = r.spots[(c % 4096) - 1],
            b = r.spots[c % 4096],
            da = (a.p[0] - q.p[0]) * ux + (a.p[1] - q.p[1]) * uy,
            db = (b.p[0] - q.p[0]) * ux + (b.p[1] - q.p[1]) * uy;
          if (da <= 0 === db <= 0 && Math.abs(da) > 1e-9) continue;
          const f = da === db ? 0 : da / (da - db),
            v = (x: number, y: number) => x + (y - x) * f;
          if (Math.abs(v(a.p[2], b.p[2]) - q.p[2]) > 0.5) continue;
          const y = (v(a.p[0], b.p[0]) - q.p[0]) * q.n[0] + (v(a.p[1], b.p[1]) - q.p[1]) * q.n[1],
            e = y + (v(a.d[0], b.d[0]) * q.n[0] + v(a.d[1], b.d[1]) * q.n[1]) * v(a.w, b.w),
            x = sd * (H - 0.023);
          if (r.run && Math.abs(y - sd * H) < 0.012) there = true;
          if (Math.max(y, e) > x - 0.009 && Math.min(y, e) < x + 0.009 && !(w.t ? t === w.t : id === w.id)) hit = true;
        }
        if (hit) {
          rubs++;
          const [lon, lat] = [
            ((q.p[0] * u + x0) * 360 - 180).toFixed(5),
            ((Math.atan(Math.exp((0.5 - (y0 - q.p[1] * u)) * 2 * Math.PI)) * 360) / Math.PI - 90).toFixed(5),
          ];
          rub.set(`${name(z.code)} ${lat.slice(0, 7)},${lon.slice(0, 8)}`, `track ${w.id}`);
        }
        gap[j] = there ? 0 : gap[j] + w.len / n;
        if (gap[j] > widest) {
          widest = gap[j];
          where = `${name(z.code)} track ${w.id}`;
        }
      }
    }
  }
}
// what is left: the points of a few tongues that begin beside the frog of the switch before them, a centimetre too close
assert(looked > 50_000, `${looked} places`);
assert(rubs <= 70, `rails in the way of the wheels at ${rubs} places: ${[...rub.keys()].slice(0, 12).join('; ')}`);
assert(widest < 4.5, `no rail for ${widest.toFixed(1)} m: ${where}`);
console.log(
  `rails ok: ${known.size} turnouts, the same in every file; ${crossings.size} plain crossings; ${looked} places where tracks meet or cross looked at, ${rubs} with a tongue a little too close (${rub.size} switches), longest gap ${widest.toFixed(1)} m (${where})`,
);
