// Train cars built from simple lofted sections. Shapes and colours are our own simplifications, keyed to the legend colours.
import { BufferAttribute, BufferGeometry, Color } from 'three';
export type ModelName = 'emu3000' | 'tilting' | 'pushpull' | 'coach' | 'commuter' | 'dmu';
export type Part = 'head' | 'mid' | 'loco';
interface Paint { roof: string; upper: string; window: string; belt: string; lower: string; nose: number; front: string }
const GLASS = '#24323a';
const PAINT: Record<ModelName, Paint> = {
  emu3000: { roof: '#b4122f', upper: '#f6f7f6', window: GLASS, belt: '#f6f7f6', lower: '#dfe4e3', nose: 4.5, front: '#1a2328' },
  tilting: { roof: '#7d2a8c', upper: '#f6f7f6', window: GLASS, belt: '#f6f7f6', lower: '#c9482f', nose: 5.5, front: '#f6f7f6' },
  pushpull: { roof: '#d9580d', upper: '#f0ece2', window: GLASS, belt: '#f0ece2', lower: '#d9580d', nose: 1.6, front: '#3a464c' },
  coach: { roof: '#8a6400', upper: '#d98a2b', window: GLASS, belt: '#d98a2b', lower: '#b56a1c', nose: 0.3, front: '#b56a1c' },
  commuter: { roof: '#1c63ad', upper: '#eef2f3', window: GLASS, belt: '#f0c33c', lower: '#eef2f3', nose: 1.1, front: '#24323a' },
  dmu: { roof: '#1c63ad', upper: '#f3efe4', window: GLASS, belt: '#e5862f', lower: '#f3efe4', nose: 0.5, front: '#3a464c' },
};
/** Car along +X, centred on the origin, standing on z = 0 (rail top). `roof` overrides the roof colour with the type's legend colour. */
export function carGeometry(model: ModelName, part: Part, len: number, roof?: string): BufferGeometry {
  const c = PAINT[model], L = len - 0.5, half = L / 2, pos: number[] = [], nor: number[] = [], col: number[] = [], color = new Color();
  // half profile from sill to roof centre: [width, height, colour of the band above this point]
  const prof: [number, number, string][] = [[1.4, 0.75, part === 'loco' ? c.lower : c.lower], [1.45, 1.75, part === 'loco' ? c.lower : c.window], [1.45, 2.55, c.belt], [1.45, 2.95, c.upper], [1.3, 3.45, roof ?? c.roof], [0.75, 3.78, roof ?? c.roof], [0, 3.85, '']];
  const ring: [number, number, string][] = [...prof.slice(0, -1).map(([w, z, k]): [number, number, string] => [w, z, k]), [0, 3.85, roof ?? c.roof], ...prof.slice(1, -1).reverse().map(([w, z], i): [number, number, string] => [-w, z, prof[prof.length - 3 - i][2]]), [-prof[0][0], prof[0][1], '#2b363b']];
  const nose = part === 'mid' ? 0 : part === 'loco' ? 1.2 : c.nose;
  // [x, width factor, height factor]
  const cuts: [number, number, number][] = nose > 3 ? [[-half, 1, 1], [half - nose, 1, 1], [half - nose * 0.55, 0.97, 0.9], [half - nose * 0.22, 0.86, 0.68], [half, 0.6, 0.42]] : nose > 0 ? [[-half, 1, 1], [half - nose, 1, 1], [half, 0.9, 0.93]] : [[-half, 1, 1], [half, 1, 1]];
  const at = (k: number, j: number): [number, number, number] => { const [x, w, h] = cuts[k], [y, z] = ring[j]; return [x, y * w, 0.75 + (z - 0.75) * h]; };
  const tri = (a: number[], b: number[], d: number[], hex: string) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    color.set(hex);
    for (const p of [a, b, d]) { pos.push(p[0], p[1], p[2]); nor.push(n[0] / l, n[1] / l, n[2] / l); col.push(color.r, color.g, color.b); }
  };
  for (let k = 0; k < cuts.length - 1; k++) for (let j = 0; j < ring.length; j++) {
    const m = (j + 1) % ring.length, a = at(k, j), b = at(k + 1, j), d = at(k + 1, m), e = at(k, m), windscreen = nose > 3 && k === cuts.length - 3 && j >= 3 && j <= ring.length - 5, hex = windscreen ? GLASS : nose > 3 && k === cuts.length - 2 ? c.front : ring[j][2];
    tri(a, d, b, hex); tri(a, e, d, hex);
  }
  for (const [k, dir] of [[0, -1], [cuts.length - 1, 1]] as const) for (let j = 1; j < ring.length - 1; j++) { const a = at(k, 0), b = at(k, j), d = at(k, j + 1); if (dir > 0) tri(a, b, d, part === 'mid' ? '#39464c' : c.front); else tri(a, d, b, '#39464c'); }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  return g;
}
/** Which part goes in which position of the train. */
export function partAt(model: ModelName, i: number, n: number): { part: Part; flip: boolean } {
  if (model === 'coach') return { part: i === 0 ? 'loco' : 'mid', flip: false };
  if (model === 'pushpull') return i === 0 ? { part: 'loco', flip: false } : i === n - 1 ? { part: 'loco', flip: true } : { part: 'mid', flip: false };
  return i === 0 ? { part: 'head', flip: false } : i === n - 1 ? { part: 'head', flip: true } : { part: 'mid', flip: false };
}
