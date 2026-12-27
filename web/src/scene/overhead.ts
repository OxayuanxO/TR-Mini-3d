// The overhead line above ground: masts, arms, lattice beams and the wires they hold. Which tracks have one comes from OpenStreetMap; where the masts stand is laid out
// by pipeline/src/overhead.ts. Shapes follow photographs of TRA's 25 kV line: concrete poles on older lines, white steel tubes on viaducts, beams over several tracks.
import {
  BufferAttribute,
  Color,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Vector2,
} from 'three';
import { cantAt, lean } from '../../../shared/cant.ts';
import { tone, type Builder } from './builder.ts';
import type { Origin } from './zone.ts';
import { at, mx, my, type Line, type Row, type Zone } from './zone.ts';

type P3 = [number, number, number];
/** Metres above the rails' base (the rails themselves are 0.3 high): the contact wire, 5 m over the rails; the messenger wire 1.2 m over it, 0.6 m in a tunnel; top of a mast; underside and top of a beam. */
export const WIRE = 5.3,
  HIGH = 6.5,
  LOW = 5.9;
const TOP = 8.05,
  BEAM = 7.5,
  DEPTH = 0.5,
  SAG = 0.00072;
/** Between the holders in a hill tunnel. */
export const HOLD = 50;
const C = {
  pole: '#b1aea4',
  poleFoot: '#9c9a92',
  white: '#e6e9e7',
  steel: '#8e979b',
  tube: '#a3abae',
  clay: '#7b4a39',
  weight: '#8b8880',
  dark: '#4c5458',
};
/** A bar from one point to another. */
export function bar(b: Builder, p: number[], q: number[], r: number, hex: string, sides = 4, r2 = r) {
  const dx = q[0] - p[0],
    dy = q[1] - p[1],
    dz = q[2] - p[2],
    l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1,
    x = dx / l,
    y = dy / l,
    z = dz / l,
    flat = Math.abs(z) > 0.9; // u and v: across the bar
  let ux = flat ? 0 : y,
    uy = flat ? z : -x,
    uz = flat ? -y : 0;
  const n = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
  ux /= n;
  uy /= n;
  uz /= n;
  const vx = y * uz - z * uy,
    vy = z * ux - x * uz,
    vz = x * uy - y * ux;
  let a: number[] = [],
    c: number[] = [];
  for (let i = 0; i <= sides; i++) {
    const g = ((i + 0.5) / sides) * Math.PI * 2,
      C = Math.cos(g),
      S = Math.sin(g),
      ox = ux * C + vx * S,
      oy = uy * C + vy * S,
      oz = uz * C + vz * S,
      a2 = [p[0] + ox * r, p[1] + oy * r, p[2] + oz * r],
      c2 = [q[0] + ox * r2, q[1] + oy * r2, q[2] + oz * r2];
    if (i) b.quad(a, a2, c2, c, hex);
    a = a2;
    c = c2;
  }
}
/** Wires as thin ribbons turned to face the eye: as thick as they really are close by, and further off at least a pixel wide but only as dark as the little they cover. */
export class Wires {
  pos: number[] = [];
  ends: number[] = [];
  col: number[] = [];
  rad: number[] = [];
  /** From a to b, `r` metres thick each way. */
  add(a: number[], b: number[], hex: string, r = 0.006) {
    this.pos.push(a[0], a[1], a[2]);
    this.ends.push(b[0], b[1], b[2]);
    const c = tone(hex);
    this.col.push(c.r, c.g, c.b);
    this.rad.push(r);
  }
  raw(): Strung | null {
    return this.rad.length
      ? {
          a: new Float32Array(this.pos),
          b: new Float32Array(this.ends),
          tone: new Float32Array(this.col),
          r: new Float32Array(this.rad),
        }
      : null;
  }
  mesh(m: ShaderMaterial): Mesh | null {
    const r = this.raw();
    return r && strung(r, m);
  }
}
/** Wires as plain numbers: both ends of each piece, its colour and thickness. */
export interface Strung {
  a: Float32Array;
  b: Float32Array;
  tone: Float32Array;
  r: Float32Array;
}
export function strung({ a, b, tone, r }: Strung, m: ShaderMaterial): Mesh {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('a', new InstancedBufferAttribute(a, 3));
  g.setAttribute('b', new InstancedBufferAttribute(b, 3));
  g.setAttribute('tone', new InstancedBufferAttribute(tone, 3));
  g.setAttribute('r', new InstancedBufferAttribute(r, 1));
  g.instanceCount = r.length;
  const l = new Mesh(g, m);
  l.frustumCulled = false;
  l.renderOrder = 3;
  return l;
}
/** `px` is CSS pixels per metre times depth; `ratio` device pixels per CSS pixel; `far` the sizes of a metre at which a wire is drawn at least faintly, and fully. */
export const wirePaint = () =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: {
      px: { value: 1 },
      ratio: { value: 1 },
      res: { value: new Vector2(1, 1) },
      far: { value: new Vector2(1, 2.4) },
      tint: { value: 1 },
    },
    vertexShader: `uniform float px, ratio; uniform vec2 res, far; attribute vec3 a, b, tone; attribute float r; varying vec3 c; varying float k;
void main() {
  c = tone; vec4 A = projectionMatrix * modelViewMatrix * vec4(a, 1.0), B = projectionMatrix * modelViewMatrix * vec4(b, 1.0);
  float da = A.z + A.w, db = B.z + B.w; // cut off at the near plane, or a wire passing over the cab turns inside out
  if (da < 0.0 && db < 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  if (da < 0.0) A = mix(A, B, da / (da - db) + 1e-4); else if (db < 0.0) B = mix(B, A, db / (db - da) + 1e-4);
  vec2 sa = A.xy / A.w * res, sb = B.xy / B.w * res, d = sb - sa; float l = length(d); vec2 n = l > 1e-5 ? vec2(-d.y, d.x) / l : vec2(0.0, 1.0);
  vec4 P = position.x < 0.5 ? A : B; float metre = px / max(P.w, 1e-4), wide = r * metre * ratio, side = max(wide, 0.6);
  k = max(min(1.0, wide / 0.6), 0.85 * smoothstep(far.x, far.y, metre)); if (k < 0.01) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  gl_Position = P + vec4(n * position.y * side * 2.0 / res * P.w, 0.0, 0.0);
}`,
    fragmentShader:
      'uniform float tint; varying vec3 c; varying float k; void main() { gl_FragColor = vec4(min(c * tint, vec3(1.0)), k); }',
  });

/** Everything that stands at one support. `put` gives what to build into at a place. */
export function support(z: Zone, r: Row, o: Origin, put: (p: number[]) => { b: Builder; w: Wires }) {
  const [dlon, dlat, turn, h, bridge, legs, beams, posts, arms] = r,
    g = (turn * Math.PI) / 18000,
    nx = Math.cos(g),
    ny = Math.sin(g),
    base = o.local([mx(z.f.base[0] + dlon / 1e7), my(z.f.base[1] + dlat / 1e7), h / 10]),
    { b, w } = put(base);
  /** Metres along the track, to its left and up. */
  const p = (x: number, y: number, up: number): number[] => [
    base[0] + ny * x + nx * y,
    base[1] - nx * x + ny * y,
    base[2] + up,
  ];
  const span = [Infinity, -Infinity];
  for (let i = 0; i < arms.length; i += 4) {
    span[0] = Math.min(span[0], arms[i] / 100);
    span[1] = Math.max(span[1], arms[i] / 100);
  }
  const mid = (span[0] + span[1]) / 2,
    stand: { y: number; r: number; white: boolean }[] = [];
  for (let i = 0; i < legs.length; i += 6) {
    const y = legs[i] / 100,
      foot = legs[i + 1] / 10,
      kind = legs[i + 2] & 3,
      beam = !!(legs[i + 2] & 4),
      white = kind === 1,
      rad = beam ? 0.2 : 0.15;
    stand.push({ y, r: kind === 2 ? 0 : rad, white });
    if (kind === 2) {
      for (const u of [5.5, 6.62]) bar(b, p(0, y, u - 0.2), p(0, y, u + 0.2), 0.1, C.steel);
      continue;
    }
    if (white) {
      bar(b, p(0, y, foot), p(0, y, TOP), rad, C.white, 6);
      bar(b, p(0, y, foot), p(0, y, foot + 0.06), rad + 0.12, C.steel, 6);
    } else {
      bar(b, p(0, y, foot - 0.1), p(0, y, foot + 1.1), rad + 0.06, C.poleFoot, 6, rad + 0.05);
      bar(b, p(0, y, foot + 1.1), p(0, y, TOP), rad + 0.05, C.pole, 6, rad - 0.02);
    }
    {
      const c = p(0, y, TOP);
      b.quad(p(0.1, y, TOP), p(0, y + 0.1, TOP), p(-0.1, y, TOP), p(0, y - 0.1, TOP), white ? C.white : C.pole);
      bar(b, c, [c[0], c[1], c[2] + 0.16], 0.04, C.clay);
    }
    if (bridge) {
      const s = y > mid ? -1 : 1;
      bar(b, p(0, y, foot + 0.14), p(0, y + s * 0.95, foot + 0.14), 0.14, C.steel);
      bar(b, p(0, y, foot - 0.1), p(0, y + s * 0.95, foot - 0.35), 0.07, C.steel);
    }
    if (legs[i + 2] & 8) {
      // weights on a wheel keep the wires tight in any weather; a stay holds the mast against them
      const s = y > mid ? 1 : -1,
        wheel = (x: number, u: number, k: number, hex: string) => {
          for (let j = 0; j < 8; j += 2) {
            const q = (n: number) =>
              p(x + k * Math.cos((n * Math.PI) / 4), y + s * 0.02, u + k * Math.sin((n * Math.PI) / 4));
            b.quad(q(j), q(j + 1), q(j + 2), p(x, y + s * 0.02, u), hex);
          }
        };
      wheel(-0.62, 6.35, 0.42, C.dark);
      wheel(-0.62, 6.35, 0.12, C.tube);
      bar(b, p(0, y, 6.35), p(-0.62, y, 6.35), 0.05, C.steel);
      bar(b, p(-1, y, 6.35), p(-1, y, 3.5), 0.015, C.dark, 3);
      for (let j = 0; j < 8; j++) bar(b, p(-1, y, 2 + j * 0.19), p(-1, y, 2.16 + j * 0.19), 0.2, C.weight);
      for (const x of [-0.78, -1.22]) bar(b, p(x, y, 0.6), p(x, y, 4.1), 0.02, C.steel, 3);
      for (const u of [0.6, 4.1]) bar(b, p(0, y, u), p(-1.22, y, u), 0.025, C.steel, 3);
      w.add(p(0, y, 7.3), p(5.2, y, 0.1), C.dark, 0.008);
      bar(b, p(5.2, y, -0.1), p(5.2, y, 0.3), 0.3, C.poleFoot);
    }
    if (legs[i + 3] || legs[i + 4]) {
      const a = p(0, y, TOP + 0.16),
        e = p(legs[i + 3] / 10, legs[i + 4] / 10, TOP + 0.16 + legs[i + 5] / 10),
        l = Math.hypot(e[0] - a[0], e[1] - a[1]),
        n = 5;
      let was = a;
      for (let j = 1; j <= n; j++) {
        const t = j / n,
          q = [
            a[0] + (e[0] - a[0]) * t,
            a[1] + (e[1] - a[1]) * t,
            a[2] + (e[2] - a[2]) * t - SAG * 0.8 * l * l * t * (1 - t),
          ];
        w.add(was, q, '#5c676b', 0.0075);
        was = q;
      }
    }
  }
  for (let i = 0, one = 0; i < beams.length; i += 2) {
    const a = stand[beams[i]],
      e = beams[i + 1] < 0 ? { y: posts[one++] / 100, r: 0, white: a.white } : stand[beams[i + 1]],
      [y0, y1] = a.y < e.y ? [a.y, e.y] : [e.y, a.y],
      hex = a.white ? '#d4d9d8' : C.steel,
      n = Math.max(2, Math.round((y1 - y0) / 1.1)),
      k = 0.21;
    for (const x of [k, -k]) {
      for (const u of [BEAM, BEAM + DEPTH]) bar(b, p(x, y0, u), p(x, y1, u), 0.045, hex);
      for (let j = 0; j < n; j++) {
        const f = (v: number) => y0 + ((y1 - y0) * v) / n;
        bar(b, p(x, f(j), BEAM + (j % 2 ? DEPTH : 0)), p(x, f(j + 1), BEAM + (j % 2 ? 0 : DEPTH)), 0.028, hex, 3);
      }
    }
    for (let j = 0; j <= n; j += 2) {
      const y = y0 + ((y1 - y0) * j) / n;
      for (const u of [BEAM, BEAM + DEPTH]) bar(b, p(k, y, u), p(-k, y, u), 0.025, hex, 3);
    }
  }
  for (let i = 0; i < arms.length; i += 4) {
    const t = arms[i] / 100,
      dz = arms[i + 1] / 100,
      from = arms[i + 2],
      off = arms[i + 3] / 10,
      root = from >= 0 ? stand[from] : { y: posts[-1 - from] / 100, r: 0.07, white: false },
      s = t > root.y ? 1 : -1,
      y0 = root.y + s * root.r,
      u = (v: number) => v + dz,
      q = (y: number, v: number) => p(0, y, u(v)),
      mix = (a: number[], e: number[], k: number) => a.map((v, j) => v + (e[j] - v) * k);
    const rod = (a: number[], e: number[], rad: number) => {
      const l = Math.hypot(e[0] - a[0], e[1] - a[1], e[2] - a[2]),
        k = Math.min(0.45, 0.62 / l),
        v = mix(a, e, k);
      bar(b, a, v, 0.03, C.steel, 3);
      for (let j = 0; j < 4; j++)
        bar(b, mix(a, e, k * (0.16 + j * 0.2)), mix(a, e, k * (0.28 + j * 0.2)), 0.085, C.clay, 5, 0.06);
      bar(b, v, e, rad, C.tube);
    };
    const a0 = q(y0, 6.66),
      a1 = q(t + s * 0.14, HIGH + 0.06),
      c0 = q(y0, 5.5),
      c1 = q(t - s * 0.1, HIGH + 0.03);
    rod(a0, a1, 0.03);
    rod(c0, c1, 0.035);
    const c = t + off,
      push = off * s > 0,
      hold = q(push ? c + s * 0.95 : c - s * 0.95, WIRE + 0.3),
      join = mix(c0, c1, 0.5);
    bar(b, join, hold, 0.026, C.tube);
    bar(b, hold, q(c, WIRE + 0.04), 0.016, C.tube, 3);
    bar(b, mix(a0, a1, 0.8), mix(join, hold, push ? 0.55 : 0.8), 0.01, C.dark, 3);
  }
  for (let i = 0; i < posts.length; i++)
    if (arms.some((v, j) => j % 4 === 2 && v === -1 - i))
      bar(b, p(0, posts[i] / 100, BEAM + 0.1), p(0, posts[i] / 100, 5.25), 0.07, C.steel);
}

/** The wires over one track, from its first metre to its last. Between two masts they run straight, the messenger wire in its curve. */
export function wires(z: Zone, id: number, l: Line, o: Origin, put: (p: number[]) => { w: Wires }) {
  const e = z.f.edges[id];
  if (!e.n || l.len < 0.5) return;
  if (e.w?.k !== 'box') return hang(e, l, o, put, 0, l.len, e.n[0] / 100, e.n[1] / 100);
  // a city tunnel carries a rail on its ceiling (see tunnel.ts); where it is still an open ramp, the line comes down to the mouth at the rail's height
  for (const [a, b, k] of z.roof.get(id) ?? [])
    if (k === 3 && b - a > 1)
      hang(e, l, o, put, a, b, a < 0.1 ? e.n[0] / 100 : MOUTH, b > l.len - 0.1 ? e.n[1] / 100 : MOUTH);
}
/** Longest span drawn between two holds, m: as in pipeline/src/overhead.ts. */
const SPAN_MAX = 75;
/** Where a ramp meets the box, the messenger wire comes to the height of the conductor rail inside. */
const MOUTH = WIRE + 0.32;
function hang(
  e: Zone['f']['edges'][string],
  l: Line,
  o: Origin,
  put: (p: number[]) => { w: Wires },
  from: number,
  to: number,
  h0: number,
  h1: number,
) {
  // each grip: where, how far off the middle, height of the messenger wire, and whether something holds the wire there (a support, a tunnel, the wire of the next track)
  const tunnel = e.t === 't' && e.w?.k !== 'box',
    grips: [number, number, number, boolean][] = [[from, 0, h0, from > 0.1 || !e.h || !!e.h[0]]];
  if (tunnel) for (let s = HOLD / 2; s < l.len - 5; s += HOLD) grips.push([s, 0, LOW, true]);
  else
    for (let i = 0; i < (e.k?.length ?? 0); i += 2)
      if ((from === 0 && to === l.len) || (e.k![i] / 10 > from + 0.5 && e.k![i] / 10 < to - 0.5))
        grips.push([e.k![i] / 10, e.k![i + 1] / 10, HIGH, true]);
  grips.push([to, 0, h1, to < l.len - 0.1 || !e.h || !!e.h[1]]);
  // a span is drawn only when both its ends are held and they are near enough for a wire to hang between them; the rest of the track has no wire
  const go = grips.map(
    (g, i) => i < grips.length - 1 && g[3] && grips[i + 1][3] && (tunnel || grips[i + 1][0] - g[0] <= SPAN_MAX + 1),
  );
  // over a track that leans in a curve the wires hang further in
  const spot = (s: number, y: number) => {
    const p = o.local(at(l, s, [0, 0, 0])),
      off = y + (e.i ? lean(cantAt(e.i, s)) : 0);
    if (Math.abs(off) < 1e-4) return p;
    const a = o.local(at(l, Math.max(0, s - 0.5), [0, 0, 0])),
      b = o.local(at(l, Math.min(l.len, s + 0.5), [0, 0, 0])),
      d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] - ((b[1] - a[1]) / d) * off, p[1] + ((b[0] - a[0]) / d) * off, p[2]] as P3;
  };
  for (let i = 1; i < grips.length; i++) {
    // a long or bent piece without a mast keeps to its track all the same
    const [s0, , h0] = grips[i - 1],
      [s1, , h1] = grips[i],
      d = s1 - s0;
    if (d < 1) continue;
    const a = spot(s0, 0),
      b = spot(s1, 0),
      m = spot((s0 + s1) / 2, 0);
    if (d < 72 && Math.hypot(m[0] - (a[0] + b[0]) / 2, m[1] - (a[1] + b[1]) / 2) < 0.8) continue;
    const n = Math.max(2, Math.ceil(d / 36));
    grips.splice(
      i,
      0,
      ...Array.from({ length: n - 1 }, (_, j): [number, number, number, boolean] => {
        const x = (d * (j + 1)) / n;
        return [s0 + x, 0, Math.max(WIRE + 0.45, h0 + ((h1 - h0) * x) / d - SAG * Math.min(x * (d - x), 900)), true];
      }),
    );
    go.splice(i, 0, ...Array<boolean>(n - 1).fill(go[i - 1]));
    i += n - 1;
  }
  for (let i = 1; i < grips.length; i++) {
    const [s0, o0, h0] = grips[i - 1],
      [s1, o1, h1] = grips[i],
      d = s1 - s0;
    if (d < 0.05 || !go[i - 1]) continue;
    const a = spot(s0, 0),
      b = spot(s1, 0),
      ca = spot(s0, o0),
      cb = spot(s1, o1),
      { w } = put([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]),
      n = Math.max(1, Math.ceil(d / 7)),
      low = tunnel ? 0.35 : 1;
    const carry = (t: number) => [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + h0 + (b[2] + h1 - a[2] - h0) * t - SAG * low * d * d * t * (1 - t),
      ],
      touch = (t: number) => [
        ca[0] + (cb[0] - ca[0]) * t,
        ca[1] + (cb[1] - ca[1]) * t,
        a[2] + WIRE + (b[2] - a[2]) * t,
      ];
    w.add(touch(0), touch(1), '#6a4f3c', 0.0062);
    for (let j = 0; j < n; j++) w.add(carry(j / n), carry((j + 1) / n), '#49555a', 0.0058);
    const k = Math.round(d / 8.5);
    for (let j = 0; j < k; j++) w.add(carry((j + 0.5) / k), touch((j + 0.5) / k), '#6d787c', 0.0025);
  }
}
