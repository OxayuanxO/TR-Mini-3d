// Where things stand on a platform. Roofs, stairs and footbridges come from OpenStreetMap where they are mapped (data/scene.json); the rest is laid
// out from the shape of the platform and is an estimate: how much of it is roofed, where the name boards, benches and lamps are.
import type { Face } from '../platform.ts';
import type { StationFile } from '../zone.ts';
import { below, hit, type Box } from './stand.ts';

export type P3 = [number, number, number];
type V = [number, number];
/** A place on a platform: a point of its edge, the way along it, the way in from the edge, and how wide it is there. */
export interface Row { s: number; p: P3; u: V; inn: V; w: number }
export interface Plan { plat: number; /** The edge everything is measured from, and the one across, if trains stop there too. */ a: Face; b: Face | null; rows: Row[]; len: number; roof: [number, number][]; /** True where the map data shows a roof. */ mapped: boolean; /** Name boards; at each place there are `abreast` of them side by side. */ boards: number[]; abreast: number; columns: number[]; benches: number[]; bins: number[]; vending: number[]; lamps: number[]; /** All of it as pieces of floor. */ floor: { what: 'column' | 'board' | 'bench' | 'bins' | 'vending' | 'lamp'; s: number; box: Box }[]; kind: 'ground' | 'high' | 'low' }
export interface Scene { roofs: V[][]; bridges: { p: V[]; w: number; roof: 0 | 1 }[]; stairs: { p: V[]; w: number; roof: 0 | 1 }[]; lifts: V[]; benches: V[]; trees: V[]; shelter: number[] }
export const inside = (ring: number[][], x: number, y: number) => { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, ay] = ring[i], [bx, by] = ring[j]; if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit; } return hit; };
const across = (ring: number[][], x: number, y: number, n: V) => { let d = Infinity; for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length], ex = q[0] - p[0], ey = q[1] - p[1], c = n[0] * ey - n[1] * ex; if (Math.abs(c) < 1e-9) continue; const w = ((p[0] - x) * n[1] - (p[1] - y) * n[0]) / c, f = ((p[0] - x) * ey - (p[1] - y) * ex) / c; if (w >= 0 && w <= 1 && f > 0.05 && f < d) d = f; } return d; };

export const COLUMN = 9;
/** Boards side by side stand this far apart. */
export const ABREAST = 2.15;
/** Half of what each thing takes, along the platform and across it. */
const SIZE = { column: [0.24, 0.24], bench: [0.82, 0.62], bins: [0.71, 0.23], vending: [1.04, 0.38], lamp: [0.12, 0.12] } as const, board = (n: number): readonly [number, number] => [((n - 1) / 2) * ABREAST + 0.98, 0.09];
/** The place `s` metres along a platform. */
export function on(plan: { rows: Row[] }, s: number): Row {
  const r = plan.rows; let i = 1; while (i < r.length - 1 && r[i].s < s) i++; const a = r[i - 1], b = r[i], t = (s - a.s) / (b.s - a.s || 1), h = Math.max(0, Math.min(1, t)), m = (p: V, q: V): V => { const x = p[0] + (q[0] - p[0]) * h, y = p[1] + (q[1] - p[1]) * h, l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
  return { s, p: [a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t, a.p[2]], u: m(a.u, b.u), inn: m(a.inn, b.inn), w: a.w + (b.w - a.w) * h };
}
/** The point `y` metres in from the edge and `x` further along. */
export const spot = (r: Row, y: number, x = 0, up = 0): P3 => [r.p[0] + r.inn[0] * y + r.u[0] * x, r.p[1] + r.inn[1] * y + r.u[1] * x, r.p[2] + up];

/** The edge of a platform every few metres, as wide as `width` says there. */
export function rowsOf(a: Face, width: (q: P3, inn: V) => number = () => 0): Row[] {
  let s = 0; return a.spots.map((q, i) => {
    const e = a.spots[Math.max(0, i - 1)], g = a.spots[Math.min(a.spots.length - 1, i + 1)], l = Math.hypot(g[0] - e[0], g[1] - e[1]) || 1, u: V = [(g[0] - e[0]) / l, (g[1] - e[1]) / l], inn: V = [-u[1] * a.side, u[0] * a.side]; if (i) s += Math.hypot(q[0] - a.spots[i - 1][0], q[1] - a.spots[i - 1][1]);
    return { s, p: [q[0] - inn[0] * 0.5, q[1] - inn[1] * 0.5, q[2]], u, inn, w: width(q, inn) };
  });
}
/** `stands` is what already stands there (stand.ts), `signs` how many boards an edge pair needs side by side. */
export function plans(f: StationFile, faces: Face[], rings: number[][][], staffed: boolean, scene: { roofs: number[][][]; shelter: number[] } | null, stands: Box[], signs: (a: Face, b: Face | null) => number): Plan[] {
  const out: Plan[] = [];
  f.platforms.forEach((p, plat) => {
    const own = faces.filter((x) => x.plat === plat).sort((x, y) => y.spots.length - x.spots.length), a = own[0]; if (!a || a.spots.length < 4) return; const ring = rings[plat], rows = rowsOf(a, (q, inn) => Math.min(0.5 + across(ring, q[0], q[1], inn), 24));
    // at a slanting end the line across can run along the platform: such a width is not believed
    const seen = rows.map((r) => r.w); rows.forEach((r, i) => { const near = seen.slice(Math.max(0, i - 4), i + 5).sort((x, y) => x - y), usual = near[near.length >> 1]; if (r.w > usual * 1.35 + 0.8) r.w = usual; });
    const len = rows[rows.length - 1].s, middle = rows[rows.length >> 1], b = own.slice(1).find((x) => { const q = x.spots[x.spots.length >> 1], y = (q[0] - middle.p[0]) * middle.inn[0] + (q[1] - middle.p[1]) * middle.inn[1]; return x.track !== a.track && y > middle.w * 0.5; }) ?? null, kind = p.z < -2 ? 'low' : p.z > 2 ? 'high' : 'ground', plan = { plat, a, b, rows, len, kind } as Plan;
    // roofed where the map data shows a roof over the platform; else a part in the middle that depends on the size of the station
    const roof: [number, number][] = []; let mapped = false; if (kind !== 'low') {
      if (scene?.roofs.length) { let from = -1; for (let x = 2; x <= len + 3; x += 3) { const r = on(plan, Math.min(x, len)), c = spot(r, Math.min(r.w / 2, 3)), hit = x <= len - 1 && scene.roofs.some((q) => inside(q, c[0], c[1])); if (hit && from < 0) from = x; if (!hit && from >= 0) { if (x - from > 8) roof.push([from, x - 3]); from = -1; } } }
      mapped = roof.length > 0; if (!mapped) { const part = scene?.shelter.includes(plat) ? 0.6 : kind === 'high' ? 0.75 : staffed ? 0.5 : 0, l = part ? Math.max(Math.min(24, len * 0.8), len * part) : Math.min(12, len * 0.4); roof.push([(len - l) / 2, (len + l) / 2]); }
    }
    const floor: Plan['floor'] = [], there = kind === 'low' ? below(ring, f.axis) : stands, mid = (r: Row) => back(plan, r), row = (s: number) => on(plan, s), bench = (r: Row) => (b ? r.w / 2 : mid(r) + 0.2);
    // the floor something takes at `x`, if it can stand there with `gap` to spare
    const fits = (x: number, gap: number, [hx, hy]: readonly [number, number], y: (r: Row) => number): Box | null => { if (x < hx + 0.45 || x > len - hx - 0.45) return null; const r = row(x), c = spot(r, y(r)), box: Box = { c: [c[0], c[1]], u: r.u, x: hx, y: hy }; return there.some((q) => hit(box, q, gap)) || floor.some((q) => hit(box, q.box, gap)) ? null : box; };
    const put = (what: Plan['floor'][number]['what'], x: number, box: Box) => { floor.push({ what, s: x, box }); return x; };
    // columns of the roof stand in an even row; where a stair or a lift comes up, that carries the roof
    const columns = roof.flatMap(([x, y]) => { const n = Math.max(1, Math.round((y - x) / COLUMN)), d = (y - x) / n; return Array.from({ length: n }, (_, i) => x + d * (i + 0.5)); }).filter((x) => { const box = fits(x, 0, SIZE.column, mid); if (box) put('column', x, box); return !!box; });
    // boards: one place about every 75 m, moved along to where nothing else stands
    const n = Math.max(1, Math.min(5, Math.round(len / 75))), abreast = signs(a, b), size = board(abreast), boards: number[] = [];
    for (let i = 0; i < n; i++) { const want = (len * (i + 0.5)) / n; let got: [number, Box] | null = null; for (const gap of [0.5, 0.2, 0.02]) { for (let d = 0; d <= len / n / 2 && !got; d += 0.25) for (const x of d ? [want + d, want - d] : [want]) { const box = fits(x, gap, size, mid); if (box) { got = [x, box]; break; } } if (got) break; } if (got) boards.push(put('board', ...got)); }
    if (!boards.length) { const x = len / 2, r = row(x), c = spot(r, mid(r)); boards.push(put('board', x, { c: [c[0], c[1]], u: r.u, x: Math.min(size[0], len / 2), y: size[1] })); } // a platform so short or so full still says where one is
    const benches: number[] = [], bins: number[] = [], vending: number[] = [], lamps: number[] = [];
    for (const [x, y] of roof) for (let q = x + 2.6; q < y - 1.5; q += COLUMN * 2) { const box = fits(q, 0.4, SIZE.bench, bench); if (box) benches.push(put('bench', q, box)); }
    benches.forEach((q, i) => { if (i % 3 === 1) { const box = fits(q + 2.6, 0.2, SIZE.bins, bench); if (box) bins.push(put('bins', q + 2.6, box)); } if (staffed && i === 1) { const box = fits(q - 3.43, 0.2, SIZE.vending, bench); if (box) vending.push(put('vending', q - 3.43, box)); } });
    if (kind !== 'low') for (let x = 8; x < len - 3; x += 22) if (!roof.some(([p0, p1]) => x > p0 - 3 && x < p1 + 3)) for (const d of [0, 1.5, -1.5, 3, -3]) { const box = fits(x + d, 0.3, SIZE.lamp, mid); if (box) { lamps.push(put('lamp', x + d, box)); break; } }
    out.push({ ...plan, roof, mapped, columns, boards, abreast, benches, bins, vending, lamps, floor });
  });
  return out;
}
/** How far in from the edge the things in the middle stand: halfway across an island, near the back of a side platform. */
export const back = (pl: { b: Face | null }, r: Row) => (pl.b ? r.w / 2 : Math.max(Math.min(1.35, r.w - 0.3), Math.min(r.w - 0.5, 3.4)));
