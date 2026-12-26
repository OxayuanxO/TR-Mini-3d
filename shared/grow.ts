// Stations TRA has opened since the tracks were mapped. The timetable names them, TRA's open data say where they are, and that is enough
// to put them on the national map: the section they lie on is cut in two. Nothing is made up about their tracks or platforms.
import type { Network, Section } from './model/engine.ts';

/** `lines`: kilometre of the station on each line, from TRA's mileage table. */
export interface NewStation {
  c: string;
  n: string;
  en: string;
  p: [number, number];
  lines: [string, number][];
}
const FAR = 2500; // metres a station may lie off the line it is said to be on; off a line nobody named, a fifth of that
const gap = (a: number[], b: number[]) =>
  Math.hypot((a[0] - b[0]) * 111320 * Math.cos((a[1] * Math.PI) / 180), (a[1] - b[1]) * 110574);

/** The network with these stations in it. Those that lie near no line are left out, and trains then run past them. */
export function grow(net: Network, list: NewStation[]): Network {
  const out: Network = {
    ...net,
    stations: [...net.stations],
    sections: [...net.sections],
    lines: net.lines.map((l) => ({ ...l, stops: [...l.stops] })),
  };
  for (const s of list) {
    if (out.stations.some((x) => x.c === s.c) || !s.p.every(Number.isFinite)) continue;
    let best: { x: Section; i: number; t: number; d: number; at: [number, number] } | null = null;
    for (const x of out.sections) {
      const limit = s.lines.some(([l]) => l === x.line) ? FAR : FAR / 5;
      for (let i = 1; i < x.p.length; i++) {
        const [a, b] = [x.p[i - 1], x.p[i]],
          k = Math.cos((s.p[1] * Math.PI) / 180),
          dx = (b[0] - a[0]) * k,
          dy = b[1] - a[1],
          t = Math.max(0, Math.min(1, ((s.p[0] - a[0]) * k * dx + (s.p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))),
          at: [number, number] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
          d = gap(at, s.p);
        if (d < limit && (!best || d < best.d)) best = { x, i, t, d, at };
      }
    }
    if (!best) continue;
    const { x, i, at } = best,
      len = (p: number[][]) => p.reduce((n, q, j) => n + (j ? gap(p[j - 1], q) : 0), 0),
      head = [...x.p.slice(0, i), at] as [number, number][],
      tail = [at, ...x.p.slice(i)] as [number, number][],
      f = len(head) / (len(head) + len(tail) || 1);
    if (f < 0.01 || f > 0.99) continue; // on top of a station there already is
    const m = Math.round(x.m * f),
      line = out.lines.find((l) => l.name === x.line),
      said = s.lines.find(([l]) => l === x.line)?.[1],
      ends = [x.a, x.b].map((c) => line?.stops.find(([q]) => q === c)?.[1]),
      from = ends[0],
      to = ends[1],
      fits = said !== undefined && from !== undefined && to !== undefined && (said - from) * (said - to) < 0,
      km = fits ? Math.abs(said - from) : x.km * f;
    const { alt: _, ...rest } = x,
      cut = (lo: number, hi: number) =>
        x.one.flatMap(([p, q]): [number, number][] =>
          q > lo && p < hi ? [[Math.max(p, lo) - lo, Math.min(q, hi) - lo]] : [],
        ),
      one = (n: number) => +n.toFixed(1);
    out.stations.push({
      c: s.c,
      n: s.n,
      en: s.en,
      p: at.map((v) => +v.toFixed(6)) as [number, number],
      level: '新站',
      bare: true,
    });
    out.sections.splice(
      out.sections.indexOf(x),
      1,
      { ...rest, b: s.c, km: one(km), m, one: cut(0, m), p: head },
      { ...rest, a: s.c, km: one(x.km - km), m: x.m - m, one: cut(m, x.m), p: tail },
    );
    for (const l of out.lines)
      for (let j = 1; j < l.stops.length; j++) {
        const [p, q] = [l.stops[j - 1], l.stops[j]];
        if ((p[0] === x.a && q[0] === x.b) || (p[0] === x.b && q[0] === x.a)) {
          l.stops.splice(j, 0, [
            s.c,
            l.name === x.line && fits ? said! : one(p[1] + (q[1] - p[1]) * (p[0] === x.a ? f : 1 - f)),
          ]);
          break;
        }
      }
  }
  return out;
}
