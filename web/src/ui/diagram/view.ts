// The paper of the working diagram: which hours and kilometres are in view, and the trains cut to the line shown.
import type { Run } from '../../core/data.ts';
import type { Train } from '../../../../shared/model/engine.ts';
import type { Axis } from './axes.ts';

/** Width of the names on the left, height of the hours on top. */
export const GUT = 62,
  HEAD = 24;
/** A run of calls along the axis: [seconds, km] points, two per call, with the call's index. */
export interface Piece {
  run: Run;
  add: number;
  p: Float64Array;
  i: Int16Array;
  t0: number;
  t1: number;
  k0: number;
  k1: number;
}
export class View {
  t0 = 0;
  t1 = 10800;
  k0 = 0;
  k1 = 100;
  w = 0;
  hh = 0;
  /** Length of the line, km. */
  long = 100;
  x(t: number) {
    return GUT + ((t - this.t0) / (this.t1 - this.t0)) * (this.w - GUT);
  }
  y(k: number) {
    return HEAD + ((k - this.k0) / (this.k1 - this.k0)) * (this.hh - HEAD);
  }
  tAt(x: number) {
    return this.t0 + ((x - GUT) / (this.w - GUT)) * (this.t1 - this.t0);
  }
  kAt(y: number) {
    return this.k0 + ((y - HEAD) / (this.hh - HEAD)) * (this.k1 - this.k0);
  }
  /** Shows this many times more hours and kilometres, with one point staying where it is. */
  zoom(ft: number, fk: number, px: number, py: number) {
    const t = this.tAt(px),
      k = this.kAt(py),
      l = this.long;
    const st = Math.max(900, Math.min(90000, (this.t1 - this.t0) * ft)) / (this.t1 - this.t0),
      sk = Math.max(Math.min(4, l), Math.min(l * 1.05, (this.k1 - this.k0) * fk)) / (this.k1 - this.k0);
    this.t0 = t - (t - this.t0) * st;
    this.t1 = t + (this.t1 - t) * st;
    this.k0 = k - (k - this.k0) * sk;
    this.k1 = k + (this.k1 - k) * sk;
    this.clamp();
  }
  move(dt: number, dk: number) {
    this.t0 += dt;
    this.t1 += dt;
    this.k0 += dk;
    this.k1 += dk;
    this.clamp();
  }
  clamp() {
    const l = this.long,
      pad = l * 0.025,
      sk = this.k1 - this.k0,
      st = this.t1 - this.t0;
    this.k0 = sk >= l + pad * 2 ? (l - sk) / 2 : Math.max(-pad, Math.min(l + pad - sk, this.k0));
    this.k1 = this.k0 + sk;
    this.t0 = Math.max(-5400, Math.min(91800 - st, this.t0));
    this.t1 = this.t0 + st;
  }
}
/** The parts of these runs that lie on the line. `add` moves them to the day shown; `as`: the same trains with other times than the timetable's. */
export function cut(axis: Axis, runs: Run[], add: number, as?: Train[] | null): Piece[] {
  const out: Piece[] = [],
    { at, stops } = axis;
  for (const [n, run] of runs.entries()) {
    const { calls } = as?.[n] ?? run.train;
    for (let a = 0; a < calls.length - 1;) {
      let b = a;
      const s = at.get(calls[a].c);
      if (s !== undefined)
        while (b < calls.length - 1) {
          const x = at.get(calls[b].c)!,
            y = at.get(calls[b + 1].c);
          if (y === undefined || Math.abs(x - y) !== 1) break;
          b++;
        }
      if (b > a) {
        const n = b - a + 1,
          p = new Float64Array(n * 4),
          idx = new Int16Array(n);
        let k0 = Infinity,
          k1 = -Infinity;
        for (let j = 0; j < n; j++) {
          const c = calls[a + j],
            km = stops[at.get(c.c)!].km,
            arr = a + j === 0 ? c.dep : c.arr,
            dep = a + j === calls.length - 1 ? c.arr : c.dep;
          p.set([arr + add, km, dep + add, km], j * 4);
          idx[j] = a + j;
          if (km < k0) k0 = km;
          if (km > k1) k1 = km;
        }
        out.push({ run, add, p, i: idx, t0: p[0], t1: p[n * 4 - 2], k0, k1 });
      }
      a = Math.max(b, a + 1);
    }
  }
  return out;
}
