// Where things stand on a platform. Roofs, stairs and footbridges come from OpenStreetMap where they are mapped (data/scene.json); the rest is laid
// out from the shape of the platform and is an estimate: how much of it is roofed, where the name boards, benches and lamps are.
import type { Face } from '../platform.ts';
import type { StationFile } from '../zone.ts';

export type P3 = [number, number, number];
type V = [number, number];
/** A place on a platform: a point of its edge, the way along it, the way in from the edge, and how wide it is there. */
export interface Row { s: number; p: P3; u: V; inn: V; w: number }
export interface Plan { plat: number; /** The edge everything is measured from, and the one across, if trains stop there too. */ a: Face; b: Face | null; rows: Row[]; len: number; roof: [number, number][]; /** True where the map data shows a roof. */ mapped: boolean; boards: number[]; columns: number[]; benches: number[]; lamps: number[]; kind: 'ground' | 'high' | 'low' }
export interface Scene { roofs: V[][]; bridges: { p: V[]; w: number; roof: 0 | 1 }[]; stairs: { p: V[]; w: number; roof: 0 | 1 }[]; lifts: V[]; benches: V[]; trees: V[]; shelter: number[] }
export const inside = (ring: number[][], x: number, y: number) => { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, ay] = ring[i], [bx, by] = ring[j]; if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit; } return hit; };
const across = (ring: number[][], x: number, y: number, n: V) => { let d = Infinity; for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length], ex = q[0] - p[0], ey = q[1] - p[1], c = n[0] * ey - n[1] * ex; if (Math.abs(c) < 1e-9) continue; const w = ((p[0] - x) * n[1] - (p[1] - y) * n[0]) / c, f = ((p[0] - x) * ey - (p[1] - y) * ex) / c; if (w >= 0 && w <= 1 && f > 0.05 && f < d) d = f; } return d; };

export const COLUMN = 9;
/** The place `s` metres along a platform. */
export function on(plan: { rows: Row[] }, s: number): Row {
  const r = plan.rows; let i = 1; while (i < r.length - 1 && r[i].s < s) i++; const a = r[i - 1], b = r[i], t = (s - a.s) / (b.s - a.s || 1), h = Math.max(0, Math.min(1, t)), m = (p: V, q: V): V => { const x = p[0] + (q[0] - p[0]) * h, y = p[1] + (q[1] - p[1]) * h, l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
  return { s, p: [a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t, a.p[2]], u: m(a.u, b.u), inn: m(a.inn, b.inn), w: a.w + (b.w - a.w) * h };
}
/** The point `y` metres in from the edge and `x` further along. */
export const spot = (r: Row, y: number, x = 0, up = 0): P3 => [r.p[0] + r.inn[0] * y + r.u[0] * x, r.p[1] + r.inn[1] * y + r.u[1] * x, r.p[2] + up];

export function plans(f: StationFile, faces: Face[], rings: number[][][], staffed: boolean, scene: { roofs: number[][][]; shelter: number[] } | null): Plan[] {
  const out: Plan[] = [];
  f.platforms.forEach((p, plat) => {
    const own = faces.filter((x) => x.plat === plat).sort((x, y) => y.spots.length - x.spots.length), a = own[0]; if (!a || a.spots.length < 4) return; const ring = rings[plat], rows: Row[] = []; let s = 0;
    a.spots.forEach((q, i) => {
      const e = a.spots[Math.max(0, i - 1)], g = a.spots[Math.min(a.spots.length - 1, i + 1)], l = Math.hypot(g[0] - e[0], g[1] - e[1]) || 1, u: V = [(g[0] - e[0]) / l, (g[1] - e[1]) / l], inn: V = [-u[1] * a.side, u[0] * a.side]; if (i) s += Math.hypot(q[0] - a.spots[i - 1][0], q[1] - a.spots[i - 1][1]);
      const w = 0.5 + across(ring, q[0], q[1], inn); rows.push({ s, p: [q[0] - inn[0] * 0.5, q[1] - inn[1] * 0.5, q[2]], u, inn, w: Math.min(w, 24) });
    });
    // at a slanting end the line across can run along the platform: such a width is not believed
    const seen = rows.map((r) => r.w); rows.forEach((r, i) => { const near = seen.slice(Math.max(0, i - 4), i + 5).sort((x, y) => x - y), usual = near[near.length >> 1]; if (r.w > usual * 1.35 + 0.8) r.w = usual; });
    const len = s, middle = rows[rows.length >> 1], b = own.slice(1).find((x) => { const q = x.spots[x.spots.length >> 1], y = (q[0] - middle.p[0]) * middle.inn[0] + (q[1] - middle.p[1]) * middle.inn[1]; return x.track !== a.track && y > middle.w * 0.5; }) ?? null, kind = p.z < -2 ? 'low' : p.z > 2 ? 'high' : 'ground', plan = { plat, a, b, rows, len, kind } as Plan;
    // roofed where the map data shows a roof over the platform; else a part in the middle that depends on the size of the station
    const roof: [number, number][] = []; let mapped = false; if (kind !== 'low') {
      if (scene?.roofs.length) { let from = -1; for (let x = 2; x <= len + 3; x += 3) { const r = on(plan, Math.min(x, len)), c = spot(r, Math.min(r.w / 2, 3)), hit = x <= len - 1 && scene.roofs.some((q) => inside(q, c[0], c[1])); if (hit && from < 0) from = x; if (!hit && from >= 0) { if (x - from > 8) roof.push([from, x - 3]); from = -1; } } }
      mapped = roof.length > 0; if (!mapped) { const part = scene?.shelter.includes(plat) ? 0.6 : kind === 'high' ? 0.75 : staffed ? 0.5 : 0, l = part ? Math.max(Math.min(24, len * 0.8), len * part) : Math.min(12, len * 0.4); roof.push([(len - l) / 2, (len + l) / 2]); }
    }
    const columns = roof.flatMap(([x, y]) => { const n = Math.max(1, Math.round((y - x) / COLUMN)), d = (y - x) / n; return Array.from({ length: n }, (_, i) => x + d * (i + 0.5)); });
    // boards: one about every 75 m, between columns
    const n = Math.max(1, Math.min(5, Math.round(len / 75))), clear = (x: number) => { let v = x; for (let i = 0; i < 6; i++) { const c = columns.find((q) => Math.abs(q - v) < 1.9); if (c === undefined) break; v = c + (v >= c ? 2.2 : -2.2) * (1 + i * 0.4); } return Math.max(1.6, Math.min(len - 1.6, v)); }, boards = Array.from({ length: n }, (_, i) => clear((len * (i + 0.5)) / n));
    const free = (x: number, d: number) => !boards.some((q) => Math.abs(q - x) < d) && !columns.some((q) => Math.abs(q - x) < 1.6), benches: number[] = [], lamps: number[] = [];
    for (const [x, y] of roof) for (let q = x + 2.6; q < y - 1.5; q += COLUMN * 2) if (free(q, 3.4)) benches.push(q); for (let x = 8; x < len - 3; x += 22) if (!roof.some(([p0, p1]) => x > p0 - 3 && x < p1 + 3) && !boards.some((q) => Math.abs(q - x) < 1.8)) lamps.push(x);
    out.push({ ...plan, roof, mapped, columns, boards, benches, lamps: kind === 'low' ? [] : lamps });
  });
  return out;
}
/** How far in from the edge the things in the middle stand: halfway across an island, near the back of a side platform. */
export const back = (pl: Plan, r: Row) => (pl.b ? r.w / 2 : Math.max(Math.min(1.35, r.w - 0.3), Math.min(r.w - 0.5, 3.4)));
