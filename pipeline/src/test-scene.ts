// What stands around the railway: name boards and the rest of the platforms, turnouts, trees.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { faces, hasStaff } from '../../web/src/platform.ts';
import { mx, my, unit, Zone, type P3 } from '../../web/src/zone.ts';
import { says, Ways, type Say } from '../../web/src/station/boards.ts';
import { back, COLUMN, on, plans, type Scene } from '../../web/src/station/layout.ts';
import { Mids } from '../../web/src/track/mid.ts';
import { points } from '../../web/src/track/rails.ts';
import { GAUGE } from '../../web/src/track/turnout.ts';
import { patch, plant } from '../../web/src/trees.ts';
import { net } from './plan.ts';

const root = new URL('../../', import.meta.url).pathname, load = (f: string) => JSON.parse(readFileSync(`${root}data/${f}`, 'utf8')), code = (n: string) => net.data.stations.find((s) => s.n === n)!.c, name = (c: string | null) => (c ? net.stations.get(c)!.n : '－');
const names = load('station-names.json').stations as Record<string, { ja: string; ko: string; at?: string[] }>, use = load('boards.json').stations as Record<string, Record<string, [0 | 1, string | null, string | null][]>>, scene = load('scene.json') as Record<string, Scene>, ways = new Ways(net.data as never);

// every station has its Japanese and Korean name and its district
for (const s of net.data.stations) { const n = names[s.c]; assert(n?.ja && n.ko, `${s.n} has no Japanese or Korean name`); assert(n.at?.length === 2, `${s.n} has no district`); }
// south is away from Keelung by the west, and on round the island; the boards are green that way and blue the other
for (const [a, b] of [['臺北', '萬華'], ['臺南', '保安'], ['新左營', '左營'], ['八堵', '七堵'], ['花蓮', '吉安'], ['宜蘭', '二結'], ['枋寮', '加祿']]) { assert.equal(ways.south(code(a), code(b)), true, `${a} to ${b} is south`); assert.equal(ways.south(code(b), code(a)), false, `${b} to ${a} is north`); }
assert.equal(ways.bound(code('臺南'), code('保安'), code('仁德')), true); assert.equal(ways.bound(code('仁德'), code('保安'), code('臺南')), false);
assert(ways.main.has(code('保安')) && ways.main.has(code('花蓮')) && ways.main.has(code('大武')) && !ways.main.has(code('望古')) && !ways.main.has(code('源泉')));

const files = readdirSync(`${root}data/rail/stations`), local = (z: Zone) => { const u = unit(z.f.base[1]), x = mx(z.f.base[0]), y = my(z.f.base[1]); return (p: P3): P3 => [(p[0] - x) / u, -(p[1] - y) / u, p[2]]; };
let boards = 0, sides = 0, columns = 0, turns = 0, spots = 0, rub = 0; const odd: string[] = [], tight: string[] = [];
for (const f of files) {
  const z = new Zone(load(`rail/stations/${f}`)), at = local(z), edges = faces(z, at), rings = z.f.platforms.map((p) => p.p.map(([a, b]) => at([mx(a), my(b), 0]))), s = scene[z.code], place = ([a, b]: number[]): [number, number] => { const p = at([mx(a), my(b), 0]); return [p[0], p[1]]; };
  // each edge has a board, or two when trains use it both ways; the stations it names are the ones next along the line
  for (const e of edges) {
    const u = use[z.code]?.[e.track], say: Say[] = u?.length ? u.map(([dir, prev, next]) => ({ dir, prev, next, south: ways.bound(prev, z.code, next) })) : says(z.f, e.track, ways); assert(say.length <= 2, `${name(z.code)} track ${e.track} has ${say.length} boards`); if (say.length) sides++; else odd.push(`${name(z.code)} ${e.track}`);
    for (const q of say) { assert(q.prev || q.next, 'a board without neighbours'); assert(q.prev !== q.next, `${name(z.code)}: the same station on both sides`); for (const [a, b] of [[q.prev, z.code], [z.code, q.next]]) if (a && b) { const km = ways.km(a, b); assert(km !== null && km > 0 && km < 40, `${name(a)} and ${name(b)} are not next to each other`); } }
    if (say.length === 2) assert(say[0].dir !== say[1].dir, `${name(z.code)}: two boards for one direction`);
  }
  for (const p of plans(z.f, edges, rings, hasStaff(z.code), s ? { roofs: s.roofs.map((r) => r.map(place)), shelter: s.shelter } : null)) {
    boards += p.boards.length; columns += p.columns.length; assert(p.boards.length > 0); const usual = p.rows.map((r) => r.w).sort((a, b) => a - b)[p.rows.length >> 1];
    for (const r of p.rows) assert(r.w > 0.5 && r.w <= Math.max(24, usual * 3) && r.p.every(Number.isFinite), `${name(z.code)}: a platform ${r.w} m wide`);
    for (const x of [...p.boards, ...p.columns, ...p.benches, ...p.lamps]) assert(x >= 0 && x <= p.len, `${name(z.code)}: something stands off the platform`);
    for (const x of p.boards) { const r = on(p, x), y = back(p, r); if (r.w > 2.6) assert(y >= 1.2 && r.w - y > 0.25, `${name(z.code)}: a board ${y.toFixed(1)} m from the edge`); if (p.len > 40 && p.columns.some((c) => Math.abs(c - x) < 1.2)) tight.push(`${name(z.code)} ${p.plat}`); }
    for (let i = 1; i < p.columns.length; i++) assert(p.columns[i] - p.columns[i - 1] > COLUMN * 0.6);
  }
  // turnouts: rails where the wheels run, room for the flanges, no broken numbers. Every fourth is looked at.
  const m = new Mids(z, { local: at } as never); z.turnouts.forEach((t, i) => {
    if (i % 4) return; let hit = false; const g = points(z, m, t); turns++; const legs = t.legs.map((_, k) => { const q = []; for (let v = -t.reach; v <= g.end + 0.01; v += 0.2) q.push(m.leg(t, k, v)); return q; });
    for (const r of [...g.rails, ...g.tongues.map((x) => x.rail)]) for (const q of r.spots) { spots++; assert([...q.p, ...q.d, q.w].every(Number.isFinite) && q.w > 0, `${name(z.code)}: a turnout with broken numbers`); }
    for (const l of legs) for (const r of g.rails) for (const q of r.spots) {
      let near = l[0], d = Infinity; for (const c of l) { const v = Math.hypot(c.p[0] - q.p[0], c.p[1] - q.p[1]); if (v < d) { d = v; near = c; } } if (d > 0.8 || near === l[0] || near === l.at(-1)) continue;
      const y = (q.p[0] - near.p[0]) * near.n[0] + (q.p[1] - near.p[1]) * near.n[1], out = y + (q.d[0] * near.n[0] + q.d[1] * near.n[1]) * q.w, lo = Math.min(y, out), hi = Math.max(y, out);
      for (const [a, b] of [[GAUGE / 2 - 0.032, GAUGE / 2 - 0.014], [-GAUGE / 2 + 0.014, -GAUGE / 2 + 0.032]]) if (hi >= a && lo <= b) hit = true;
    }
    if (hit) rub++;
  });
}
assert(sides > 600 && boards > 1200); assert(odd.length <= 4, `edges without a board: ${odd}`); assert(tight.length <= 6, `boards against columns: ${tight}`); assert(turns > 600); assert(rub <= turns * 0.025, `${rub} of ${turns} turnouts have a rail in the way of the wheels`);

// what comes from the map stands at its station
for (const [c, s] of Object.entries(scene)) { if (!net.stations.has(c)) continue; const [lon, lat] = net.stations.get(c)!.p, far = ([a, b]: number[]) => Math.hypot((a - lon) * 101900, (b - lat) * 110800); for (const p of [...s.roofs.flat(), ...s.bridges.flatMap((b) => b.p), ...s.stairs.flatMap((b) => b.p), ...s.lifts, ...s.benches, ...s.trees]) assert(far(p) < 1500, `${name(c)}: something from the map ${far(p).toFixed(0)} m away`); }

// trees: always the same ones, only in the wood, clear of tracks and houses
{
  const M = 1 / (40075016.686 * Math.cos((23.7 * Math.PI) / 180)), i = 5000, x = i * 120 * M, box = (a: number, b: number, c: number, d: number) => patch([[[x + a * M, x + b * M], [x + c * M, x + b * M], [x + c * M, x + d * M], [x + a * M, x + d * M]]]), wood = box(0, 0, 90, 120), house = box(20, 20, 40, 40), rail = { a: [x, x + 60 * M] as [number, number], b: [x + 120 * M, x + 60 * M] as [number, number], w: 13 * M };
  const t = plant(i, i, [wood], [rail], [house]); assert.deepEqual(t, plant(i, i, [wood], [rail], [house])); assert(t.length / 4 > 50 && t.length / 4 < 110, `${t.length / 4} trees`); assert.equal(plant(i, i, [], [rail], []).length, 0);
  for (let k = 0; k < t.length; k += 4) { const a = (t[k] - x) / M, b = (t[k + 1] - x) / M; assert(a > 0 && a < 90 && b > 0 && b < 120 && Math.abs(b - 60) >= 13 && !(a > 20 && a < 40 && b > 20 && b < 40), `a tree at ${a.toFixed(0)}, ${b.toFixed(0)}`); }
}
console.log(`scene ok: ${sides} platform edges with boards (without: ${odd.join('、') || 'none'}), ${boards} places for boards, ${columns} columns, ${turns} turnouts with ${spots} points of rail, a flange would touch in ${rub}; boards near columns: ${tight.join('、') || 'none'}`);
