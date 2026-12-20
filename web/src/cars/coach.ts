// Hauled coaches: push-pull sets, 莒光, the blue coaches and the tourist trains.
import { flow, Kit, M, mix, oval, tint, type Paint, type Sec, type V2 } from './kit.ts';
import { cooler, door, farBogies, gangway, mirror, pane, under } from './gear.ts';

const HOOD = tint('#6d6963', 0.12), STEEL = tint('#b6b5b0', 0.42);
type Win = [number, number];
/** Openable pane: the upper third slides down behind a bright bar. */
const sash = (k: Kit, x: number, w: number, z0: number, z1: number) => { pane(k, x, w, z0, z1, 0.09, { frame: M.bright, edge: 0.04 }); if (k.fine) k.rect('S', x - w / 2, x + w / 2, z0 + (z1 - z0) * 0.6, z0 + (z1 - z0) * 0.6 + 0.03, M.bright); };
/** Slanted air conditioners at both ends of the roof. */
const hoods = (k: Kit, h: number, m: Paint, z: number) => { for (const s of [1, -1]) cooler(k, s > 0 ? h - 4.3 : -h + 0.9, s > 0 ? h - 0.9 : -h + 4.3, 1.12, z - 0.2, 0.42, m, { dx: 0.3, dy: 0.4, fans: 2 }); };
const brakes = (k: Kit, half: number) => { if (k.fine) mirror((s) => { for (const d of [1, -1]) k.pipe([[d * (half - 0.05), s * 1.43, 1.2], [d * (half - 0.05), s * 1.47, 1.3], [d * (half - 0.05), s * 1.47, 2.6], [d * (half - 0.05), s * 1.43, 2.7]], 0.016, M.bright, 5); }); };

// ---- push-pull coaches ---------------------------------------------------------------------------------------------------
const SEC_P: Sec = { w: 1.45, z0: 1.0, zs: 3.06, zt: 3.64, n: 2.6, ws: 1.41, zb: 1.35 };
/** kind: t = seat car, h = car with a wheelchair place, c = the family car with a cheerful band. */
export function ppCoach(k: Kit, kind: 't' | 'h' | 'family' = 't') {
  const h = 20.3 / 2 - 0.27, X = (d: number) => h - d, OR = tint('#ef7a2a', 0.24), RD = tint('#b5202e', 0.22);
  k.body({ back: -h, front: h, sec: SEC_P, m: STEEL, end: tint('#8f8d88', 0.3), roof: tint('#9c9a94', 0.2), cuts: [0.4, 0.7] });
  k.rect('S', -h, h, 2.0, 2.96, OR); k.rect('S', -h, h, 1.9, 1.955, RD); k.rect('S', -h, h, 1.42, 1.475, RD);
  if (kind === 'family') { // own drawing: hills, clouds and balloons in clear colours
    k.rect('S', -h, h, 1.0, 2.96, tint('#8fd3ee', 0.2)); const hill = (x: number, w: number, t: number, m: Paint) => { const top: V2[] = Array.from({ length: 13 }, (_, i): V2 => [x - w / 2 + (w * i) / 12, 1.0 + t * Math.sin((Math.PI * i) / 12)]); k.band('S', top.map(([a]): V2 => [a, 0.9]), top, m); };
    for (let i = 0; i < 6; i++) hill(-8.4 + i * 3.5, 4.6, 0.75 + (i % 3) * 0.14, [tint('#6cbf5a', 0.2), tint('#8fd06a', 0.2), tint('#f6c945', 0.2)][i % 3]); if (k.lod < 2) for (let i = 0; i < 7; i++) { const x = -8.2 + i * 2.75; k.paint('S', oval(x, 1.95, 0.4, 0.13), M.white); k.paint('S', oval(x + 0.28, 2.02, 0.24, 0.15), M.white); k.paint('S', oval(x + 1.3, 1.75, 0.15, 0.19), [M.red, M.yellow, tint('#e86fa2', 0.2)][i % 3]); }
  }
  const ends: Win[] = [[X(2.75), 0.62], [X(4.2), 0.5], [-X(2.75), 0.62], [-X(4.2), 0.5]], seats: Win[] = [X(5.95), X(7.95), X(9.95), X(11.95), X(13.95)].map((x): Win => [x, 1.5]); for (const [x, w] of ends) pane(k, x, w, 2.2, 2.82, 0.12); for (const [x, w] of seats) pane(k, x, w, 2.12, 2.84, 0.14);
  for (const s of [1, -1]) door(k, s * (h - 1.15), 0.8, 1.06, 3.02, { m: kind === 'family' ? tint('#f4f1e8', 0.2) : tint('#aaa8a3', 0.34), win: [0.42, 2.02, 2.84], half: 1.45, r: 0.04, wr: 0.1, seam: M.dark, handle: true });
  if (k.fine) { k.rect('S', 2.3, 2.95, 2.9, 3.03, M.black, 0.02); k.text('自強', [2.62, 1.462, 2.965], [-1, 0, 0], [0, 0, 1], 0.09, M.led); k.text('自強', [2.62, -1.462, 2.965], [1, 0, 0], [0, 0, 1], 0.09, M.led); k.letters(kind === 'h' ? '35PPH1322' : '35PPT1127', -2.4, 1.68, 1.45, 0.11, tint('#3f4a52')); for (const z of [1.14, 1.25, 1.36, 1.55, 1.66, 1.77]) if (kind !== 'family') k.rect('S', -h, h, z - 0.006, z + 0.006, tint('#8d8c87', 0.3), 0, (c) => Math.abs(c[0]) < h - 1.6); }
  hoods(k, h, HOOD, 3.6); under(k, [[-5.0, -3.0, 'g'], [-2.6, -0.4, 'b'], [0, 1.4, 'w'], [1.8, 3.4, 'g'], [3.7, 4.9, 'b']], 1.0, tint('#4c4b48', 0.08)); gangway(k, h, 1, 3.05); gangway(k, -h, -1, 3.05); if (k.lod) farBogies(k, [7, -7]);
}

// ---- 莒光, blue coaches, Future, Formosa Express ------------------------------------------------------------------------------
const SEC_C: Sec = { w: 1.43, z0: 1.0, zs: 3.02, zt: 3.72, n: 2.1 };
export type Coach = 'chukuang' | 'blue' | 'future' | 'formosa';
export function coach(k: Kit, kind: Coach) {
  const h = 20 / 2 - 0.25, ORG = tint('#e8531f', 0.26), CRM = tint('#ece0c2', 0.22), BLUE = tint('#1c62a0', 0.24), INK = tint('#17181d', 0.46), RED = tint('#e5411f', 0.32), W = tint('#f2f0ea', 0.2);
  const base = { chukuang: ORG, blue: BLUE, future: INK, formosa: tint('#6fae4c', 0.26) }[kind], roof = { chukuang: tint('#8b8d8c', 0.14), blue: tint('#7f888c', 0.14), future: INK, formosa: tint('#c3c8ca', 0.26) }[kind];
  k.body({ back: -h, front: h, sec: SEC_C, m: base, end: kind === 'chukuang' ? ORG : kind === 'blue' ? BLUE : kind === 'future' ? INK : M.grey, roof, cuts: [0.35, 0.65] });
  if (kind === 'chukuang') { k.rect('S', -h, h, 2.12, 5, CRM, 0, (c) => c[2] < 3.12); k.rect('S', -h, h, 1.86, 1.94, W); }
  if (kind === 'blue') { k.rect('S', -h, h, 1.86, 1.97, W); if (k.fine) k.rect('S', -h, h, 2.99, 3.02, tint('#144a7c', 0.2)); }
  if (kind === 'future') { k.rect('S', -h, h, 0.9, 1.93, RED); k.rect('S', -h, h, 1.98, 2.04, RED); }
  const wins: Win[] = kind === 'blue' ? Array.from({ length: 13 }, (_, i): Win => [-7.2 + i * 1.2, 0.74]) : kind === 'formosa' ? [[7.1, 0.7], [4.9, 1.75], [2.45, 1.75], [0, 1.75], [-2.45, 1.75], [-4.9, 1.75], [-7.1, 0.7]] : kind === 'future' ? [[7.35, 0.7], [5.75, 1.45], [3.85, 1.45], [1.95, 1.45], [0.05, 1.45], [-1.85, 1.45], [-3.75, 1.45], [-5.65, 1.45], [-7.35, 0.7]] : [[7.3, 0.6], ...Array.from({ length: 8 }, (_, i): Win => [5.75 - i * 1.64, 1.22]), [-7.3, 0.6]], wz: V2 = kind === 'blue' ? [2.06, 2.84] : [2.16, 2.86];
  if (kind === 'formosa') scenery(k, h);
  if (kind === 'blue') for (const [x, w] of wins) sash(k, x, w, ...wz); else for (const [x, w] of wins) pane(k, x, w, ...wz, kind === 'formosa' ? 0.06 : 0.1, { frame: kind === 'future' ? M.black : M.rubber });
  for (const s of [1, -1]) door(k, s * (h - 0.95), 0.74, 1.04, 2.98, { m: { chukuang: ORG, blue: tint('#195890', 0.24), future: INK, formosa: tint('#4a5f8a', 0.24) }[kind], win: kind === 'blue' ? [0.4, 2.06, 2.8] : [0.36, 1.95, 2.84], half: 1.43, r: 0.03, wr: 0.06, seam: M.dark, handle: true });
  if (kind === 'future') for (const s of [1, -1]) k.rect('S', s * (h - 0.95) - 0.37, s * (h - 0.95) + 0.37, 1.04, 1.93, RED);
  brakes(k, h - 1.4);
  if (k.fine) {
    k.letters({ chukuang: '35FP11235', blue: '35SP32850', future: '10FPK11501', formosa: '35FPK11506' }[kind], -2.6, 1.5, 1.43, 0.12, kind === 'future' ? M.black : W); if (kind === 'formosa') { k.letters('環島之星', -3.6, 1.4, 1.43, 0.46, W); } if (kind === 'future') k.letters('鳴日號', 3.2, 1.5, 1.43, 0.3, M.black);
    for (let i = 0; i < 2; i++) k.rect('S', -h + 1.6, h - 1.6, 1.16 + i * 1.86, 1.168 + i * 1.86, mix(base, M.black, 0.35));
  }
  // roof: ventilators on the blue coaches, slanted units on the others
  if (kind === 'blue') { if (k.lod < 2) for (let i = 0; i < 7; i++) { const x = -7.2 + i * 2.4; k.hip(x - 0.32, x + 0.32, -0.28, 0.28, 3.66, 3.88, 0.08, 0.1, tint('#6f787c', 0.12)); if (k.fine) k.rod([x + 1.2, 0, 3.7], [x + 1.2, 0, 3.76], 0.16, M.grey, 12); } } else hoods(k, h, kind === 'future' ? tint('#2a2b30', 0.2) : HOOD, 3.66);
  under(k, kind === 'blue' ? [[-2.6, -1.2, 'b'], [-0.6, 1.0, 't'], [1.6, 2.6, 'b']] : [[-4.6, -2.6, 'g'], [-2.2, -0.2, 'b'], [0.2, 1.6, 'w'], [2, 4.4, 'g']], 1.0, kind === 'future' ? M.dark : tint('#45484a', 0.08)); gangway(k, h, 1, 3.0); gangway(k, -h, -1, 3.0); if (k.lod) farBogies(k, [6.9, -6.9]);
}
/** Own landscape for the round-the-island train: dusk sky, a range of hills, fields, cypresses and plum blossom. */
function scenery(k: Kit, h: number) {
  const sky = [tint('#5b6fa8', 0.24), tint('#8f8fb8', 0.24), tint('#d8a9ae', 0.24), tint('#efc4a8', 0.24)], n = k.lod === 2 ? 4 : 16;
  for (let i = 0; i < n; i++) { const a = h - (2 * h * i) / n, t = (i / (n - 1)) * (sky.length - 1), j = Math.min(sky.length - 2, Math.floor(t)); k.rect('S', a - (2 * h) / n, a, 1.6, 3.02, mix(sky[j], sky[j + 1], t - j)); }
  const land = (f: (x: number) => number, m: Paint, lo = 0.9) => { const c = k.lod === 2 ? 8 : 30, p: V2[] = Array.from({ length: c + 1 }, (_, i): V2 => { const x = -h + (2 * h * i) / c; return [x, f(x)]; }); k.band('S', p.map(([x]): V2 => [x, lo]), p, m); };
  land((x) => 2.05 + 0.16 * Math.sin(x * 0.9) + 0.12 * Math.sin(x * 2.1 + 1), tint('#4f6f86', 0.2)); land((x) => 1.85 + 0.12 * Math.sin(x * 0.7 + 2), tint('#4f9a55', 0.2)); land((x) => 1.6 + 0.14 * Math.sin(x * 0.45 + 0.6), tint('#79b84e', 0.2)); land((x) => 1.2 + 0.1 * Math.sin(x * 0.6 + 1.4), tint('#5da144', 0.2)); if (k.lod === 2) return;
  k.brush('S', [[-6.2, 1.0, 0.3], [-5.2, 1.2, 0.2], [-5.6, 1.4, 0.12], [-4.6, 1.56, 0.06]], tint('#e9dfc0', 0.2));
  for (const [x, s] of [[6.1, 0.8], [3.7, 1], [-1.2, 1.15], [-3.65, 0.9], [-6.15, 1.1]]) { k.paint('S', [[x - 0.03, 1.4], [x + 0.03, 1.4], [x + 0.03, 1.7], [x - 0.03, 1.7]], tint('#5b4632')); const t = flow([[0, 0], [0.13, 0.25], [0.12, 0.6], [0.0, 1.0]] as V2[], 3); k.band('S', t.map(([a, b]): V2 => [x - a * s, 1.58 + b * s]), t.map(([a, b]): V2 => [x + a * s, 1.58 + b * s]), tint('#2f7d46', 0.18)); }
  if (k.fine) for (let i = 0; i < 9; i++) { const x = h - 1.75 - (i % 5) * 0.42 - (i > 4 ? 0.2 : 0), z = i > 4 ? 1.62 + (i % 3) * 0.1 : 2.9 - (i % 2) * 0.06; for (let j = 0; j < 5; j++) { const a = (j / 5) * 2 * Math.PI; k.paint('S', oval(x + 0.055 * Math.cos(a), z + 0.055 * Math.sin(a), 0.045, 0.045, 7), tint('#f9e6ea', 0.2)); } k.paint('S', oval(x, z, 0.02, 0.02, 6), tint('#d9688a')); }
}

