// What can be seen through an open door: floor, walls, ceiling lights, seats and poles. Layouts are simplified per type
// (benches, rows across, or a vestibule with the saloon behind it); seat colours follow the type where a source gives one.
import { Kit, M, tint, type V3 } from './kit.ts';

export interface Inside {
  style: 'cross' | 'bench' | 'saloon';
  seat: string;
  seat2?: string;
  wall?: string;
  floor?: string;
  trim?: string;
}
const SETS: [RegExp, Inside][] = [
  [/^emu3000.*-ms$/, { style: 'saloon', seat: '#3a3f49', wall: '#77716b', floor: '#4a4642', trim: '#2a2c30' }],
  [/^emu3000/, { style: 'saloon', seat: '#50535c', seat2: '#73767b', floor: '#3a3c40' }],
  [/^temu1000/, { style: 'saloon', seat: '#3a5794', floor: '#6b7175' }],
  [/^temu2000/, { style: 'saloon', seat: '#b7323a', floor: '#696f72' }],
  [/^emu500/, { style: 'bench', seat: '#2c574b', floor: '#4a9a66' }],
  [/^emu[56]00/, { style: 'bench', seat: '#2a4a86', floor: '#4a9a70' }],
  [/^emu700/, { style: 'cross', seat: '#2a4a94', seat2: '#c2313c' }],
  [/^emu800/, { style: 'cross', seat: '#33538f', seat2: '#97386f' }],
  [/^emu900/, { style: 'cross', seat: '#8296cc', seat2: '#c8649a', wall: '#cfd3d4' }],
  [/^haifeng/, { style: 'cross', seat: '#4fa7a4', wall: '#d2cfc2', floor: '#a58a66' }],
  [/^shanlan/, { style: 'cross', seat: '#8ba44c', wall: '#d2cfc2', floor: '#a58a66' }],
  [/^dr1000/, { style: 'bench', seat: '#2b5d62', floor: '#8ea38f' }],
  [/^dr3100/, { style: 'saloon', seat: '#c2343f' }],
  [/^pp-family/, { style: 'saloon', seat: '#e7a43c', wall: '#d8d2bd' }],
  [/^pp/, { style: 'saloon', seat: '#b62f43', floor: '#76827a' }],
  [/^blue-tp/, { style: 'bench', seat: '#437f66', wall: '#c4d6c9', floor: '#5b9080' }],
  [/^blue-/, { style: 'saloon', seat: '#526d65', wall: '#d6dbd2', floor: '#7b6c60' }],
  [/^future/, { style: 'saloon', seat: '#34499a', wall: '#8c7a68', floor: '#6d5a53', trim: '#2a2724' }],
  [/^(chukuang|formosa)/, { style: 'saloon', seat: '#b32f42', floor: '#7d4438' }],
];
export const insideOf = (id: string): Inside =>
  SETS.find(([r]) => r.test(id))?.[1] ?? { style: 'saloon', seat: '#5a6f9e' };

/** Builds the inside of a car with doorways, after its body. `len` is the length of the car. */
export function inside(k: Kit, o: Inside, len: number) {
  if (k.lod === 2 || !k.ways.length || !k.sec) return;
  const { sec } = k,
    ways = [...k.ways].sort((a, b) => a.x - b.x),
    z0 = ways[0].z0,
    zc = ways[0].z1 + 0.07,
    wi = Math.min(sec.ws ?? sec.w, sec.w) - 0.12,
    end = len / 2 - 0.42;
  const lo = Math.max(-end, ways[0].x - 2.4),
    hi = Math.min(end, ways.at(-1)!.x + 2.4);
  const wall = tint(o.wall ?? '#c6cbc8', 0.05, 1.36),
    floor = tint(o.floor ?? '#757b7d', 0.1, 1.24),
    roof = tint('#cfd2cf', 0.03, 1.36),
    seat = tint(o.seat, 0.05, 1.24),
    other = tint(o.seat2 ?? o.seat, 0.05, 1.24),
    trim = tint(o.trim ?? '#a9b0b2', 0.2, 1.15),
    pane = tint('#93a8b3', 0.5),
    lamp = tint('#fffdf4', 0, 2),
    jamb = tint('#8f9698', 0.25, 1.1),
    hold = tint('#e8eaeb', 0.5, 1.2),
    strap = tint('#f4d23a', 0.1, 1.25);
  if (o.trim) k.lining = trim;
  const both = (f: (s: 1 | -1) => void) => {
    f(1);
    f(-1);
  };
  k.quad([lo, -wi, z0], [hi, -wi, z0], [hi, wi, z0], [lo, wi, z0], floor);
  k.quad([lo, wi, zc], [hi, wi, zc], [hi, -wi, zc], [lo, -wi, zc], roof);
  for (const x of [lo, hi]) {
    k.quad([x, -wi, z0], [x, wi, z0], [x, wi, zc], [x, -wi, zc], wall);
    if (k.fine) {
      const q = x === lo ? x + 0.02 : x - 0.02;
      k.quad([q, -0.4, z0], [q, 0.4, z0], [q, 0.4, z0 + 1.95], [q, -0.4, z0 + 1.95], trim);
      k.quad(
        [q + (x === lo ? 0.01 : -0.01), -0.27, z0 + 0.75],
        [q + (x === lo ? 0.01 : -0.01), 0.27, z0 + 0.75],
        [q + (x === lo ? 0.01 : -0.01), 0.27, z0 + 1.8],
        [q + (x === lo ? 0.01 : -0.01), -0.27, z0 + 1.8],
        pane,
      );
    }
  }
  for (const y of o.style === 'saloon' ? [-0.62, 0.62] : [-0.48, 0.48])
    k.quad(
      [lo + 0.2, y - 0.09, zc - 0.012],
      [hi - 0.2, y - 0.09, zc - 0.012],
      [hi - 0.2, y + 0.09, zc - 0.012],
      [lo + 0.2, y + 0.09, zc - 0.012],
      lamp,
    );
  // side walls between the doorways, and the doorways themselves
  const gaps: [number, number][] = [];
  let from = lo;
  for (const w of ways) {
    gaps.push([from, w.x - w.w / 2]);
    from = w.x + w.w / 2;
  }
  gaps.push([from, hi]);
  both((s) => {
    const y = s * wi,
      flat = (a: number, b: number, c: number, d: number, m: typeof wall, q = y) =>
        k.quad([a, q, c], [b, q, c], [b, q, d], [a, q, d], m);
    for (const [a, b] of gaps)
      if (b - a > 0.05) {
        flat(a, b, z0, zc, wall);
        if (b - a > 1.1) flat(a + 0.3, b - 0.3, 2.02, 2.82, pane, s * (wi - 0.012));
      }
    for (const w of ways) {
      const a = w.x - w.w / 2,
        b = w.x + w.w / 2,
        out = (z: number) => s * (k.wide(z) - 0.014);
      flat(a, b, w.z1, zc, wall);
      k.quad([a, y, z0], [b, y, z0], [b, out(z0), z0], [a, out(z0), z0], trim);
      k.quad([a, y, w.z1], [b, y, w.z1], [b, out(w.z1), w.z1], [a, out(w.z1), w.z1], jamb);
      const zs = [z0, Math.min(w.z1 - 0.1, Math.max(z0 + 0.1, sec.zb ?? z0 + 0.5)), w.z1];
      for (const x of [a, b])
        for (let i = 0; i < 2; i++)
          k.quad([x, y, zs[i]], [x, out(zs[i]), zs[i]], [x, out(zs[i + 1]), zs[i + 1]], [x, y, zs[i + 1]], jamb);
      if (k.fine)
        k.quad(
          [a, s * (wi - 0.3), z0 + 0.006],
          [b, s * (wi - 0.3), z0 + 0.006],
          [b, s * (wi - 0.22), z0 + 0.006],
          [a, s * (wi - 0.22), z0 + 0.006],
          strap,
        );
    }
  });
  const chair = (x: number, y0: number, y1: number, dir: 1 | -1, m: typeof seat) => {
    const a = x - 0.23,
      b = x + 0.23,
      c = dir > 0 ? a : b;
    if (k.fine) k.box(a, b, y0, y1, z0 + 0.3, z0 + 0.46, m);
    else k.quad([a, y0, z0 + 0.46], [b, y0, z0 + 0.46], [b, y1, z0 + 0.46], [a, y1, z0 + 0.46], m);
    if (k.fine) k.box(c - 0.06, c + 0.06, y0, y1, z0 + 0.4, z0 + 1.12, m);
    else k.quad([c, y0, z0 + 0.4], [c, y1, z0 + 0.4], [c, y1, z0 + 1.1], [c, y0, z0 + 1.1], m);
  };
  if (o.style === 'saloon') {
    // a wall with an opening between each vestibule and the seats, then rows two and two
    const walls: number[] = [];
    for (const w of ways)
      for (const d of [-1, 1]) {
        const x = w.x + d * (w.w / 2 + 0.28);
        if (x < lo + 0.6 || x > hi - 0.6) continue;
        walls.push(x);
        both((s) => k.box(x - 0.03, x + 0.03, s > 0 ? 0.42 : -wi, s > 0 ? wi : -0.42, z0, zc, wall));
        k.box(x - 0.03, x + 0.03, -0.42, 0.42, z0 + 2.0, zc, wall);
        if (k.fine) both((s) => k.rod([x - 0.05, s * 0.5, z0 + 0.8], [x - 0.05, s * 0.5, z0 + 1.5], 0.016, hold, 6));
      }
    walls.sort((a, b) => a - b);
    for (let i = 0; i + 1 < walls.length; i++) {
      const a = walls[i],
        b = walls[i + 1];
      if (b - a < 2.4) continue;
      const n = Math.floor((b - a - 0.5) / 0.98);
      for (let j = 0; j < n; j++) {
        if ((j > 5 && j < n - 6) || (!k.fine && j > 1 && j < n - 2)) continue;
        const x = a + 0.55 + j * 0.98,
          y1 = wi - 0.04;
        both((s) => chair(x, s > 0 ? 0.28 : -y1, s > 0 ? y1 : -0.28, 1, seat));
      }
    }
    return;
  }
  gaps.forEach(([a, b], g) =>
    both((s) => {
      const l = b - a,
        m = g === 1 && s > 0 ? other : seat;
      if (l < 1) return;
      if (o.style === 'bench' || l < 2.2) {
        const y = s > 0 ? wi - 0.46 : -wi;
        k.box(a + 0.25, b - 0.25, y, y + 0.46, z0 + 0.3, z0 + 0.45, m);
        const q = s * (wi - 0.05);
        k.box(a + 0.25, b - 0.25, Math.min(q, s * wi), Math.max(q, s * wi), z0 + 0.45, z0 + 0.95, m);
      } else {
        const n = Math.max(2, Math.floor((l - 0.5) / 0.86) & ~1),
          step = (l - 0.5) / n;
        for (let i = 0; i < n; i++)
          chair(
            a + 0.25 + step * (i + 0.5),
            s > 0 ? wi - 0.92 : -wi + 0.02,
            s > 0 ? wi - 0.02 : -wi + 0.92,
            i % 2 ? -1 : 1,
            m,
          );
      }
      if (!k.fine) return;
      // screens beside the doors with a pole, and a rail with straps overhead
      for (const x of [a + 0.14, b - 0.14]) {
        if (x < lo + 0.3 || x > hi - 0.3) continue;
        k.quad(
          [x, s * (wi - 0.5), z0 + 0.35],
          [x, s * wi, z0 + 0.35],
          [x, s * wi, z0 + 1.3],
          [x, s * (wi - 0.5), z0 + 1.3],
          trim,
        );
        k.rod([x, s * (wi - 0.5), z0], [x, s * (wi - 0.5), zc], 0.018, hold, 6);
      }
    }),
  );
  if (k.fine)
    both((s) => {
      const y = s * 0.66,
        z = zc - 0.26;
      k.rod([lo + 0.3, y, z], [hi - 0.3, y, z], 0.016, hold, 5);
      for (const w of ways)
        for (let i = -3; i <= 3; i++) {
          const x = w.x + i * 0.34;
          if (x < lo + 0.4 || x > hi - 0.4) continue;
          const p: V3[] = [
            [x - 0.012, y, z],
            [x + 0.012, y, z],
            [x + 0.012, y, z - 0.17],
            [x - 0.012, y, z - 0.17],
          ];
          k.poly(p, M.pale);
          k.rod([x - 0.05, y, z - 0.2], [x + 0.05, y, z - 0.2], 0.022, strap, 4);
        }
    });
}
