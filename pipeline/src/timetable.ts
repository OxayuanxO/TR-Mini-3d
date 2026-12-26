// Official daily timetable (ods.railway.gov.tw) helpers: overnight-safe seconds and line-based pass-time estimates.
import { readFileSync } from 'node:fs';

export interface RawStop {
  Station: string;
  Order: string;
  ARRTime: string;
  DEPTime: string;
}
export interface RawTrain {
  Train: string;
  CarClass: string;
  Line: string;
  LineDir: string;
  TimeInfos: RawStop[];
}
export interface Stop {
  station: string;
  arr: number;
  dep: number;
}
export interface Train {
  no: string;
  carClass: string;
  line: string;
  stops: Stop[];
}

const sec = (t: string) => {
  const [h, m, s] = t.split(':').map(Number);
  return h * 3600 + m * 60 + s;
};

/** Seconds from the service day's 00:00; keeps increasing past 86400 for overnight trains. */
export function toTrain(t: RawTrain): Train {
  let add = 0,
    prev = -1;
  const stops = t.TimeInfos.map((s) => {
    let arr = sec(s.ARRTime) + add;
    if (arr < prev) {
      add += 86400;
      arr += 86400;
    }
    let dep = sec(s.DEPTime) + add;
    if (dep < arr) {
      add += 86400;
      dep += 86400;
    }
    prev = dep;
    return { station: s.Station, arr, dep };
  });
  return { no: t.Train, carClass: t.CarClass, line: t.Line, stops };
}

export const loadDay = (file: string): Train[] =>
  (JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/, '')).TrainInfos as RawTrain[]).map(toTrain);

export interface Axis {
  x: Map<string, number>;
  skip: { from: string; to: string; when: (line: string) => boolean }[];
}
export interface Overtake {
  station: string;
  slow: string;
  fast: string;
  arr: number;
  dep: number;
  passArr: number;
  passDep: number;
  estimated: boolean;
}

/**
 * Joins the official per-line mileage into continuous axes so stations where two lines meet are interior points.
 * Between Zhunan and Changhua a train uses either the mountain or the coast line, so each axis skips the other's trains.
 */
export function buildAxes(mileage: { lineName: string; fkSta: string; staMil: string }[]): Axis[] {
  const L = new Map<string, Map<string, number>>();
  for (const m of mileage) (L.get(m.lineName) ?? L.set(m.lineName, new Map()).get(m.lineName)!).set(m.fkSta, +m.staMil);
  const west = L.get('西部幹線')!,
    coast = L.get('西部幹線 (海線)')!,
    south = L.get('南迴線')!,
    east = L.get('東部幹線')!;
  const join = (...parts: [Map<string, number>, (v: number) => number][]) => {
    const x = new Map<string, number>();
    for (const [m, f] of parts) for (const [k, v] of m) if (!x.has(k)) x.set(k, f(v));
    return x;
  };
  const sub = (m: Map<string, number>, ok: (v: number) => boolean) => new Map([...m].filter(([, v]) => ok(v)));
  const P = west.get('5000')!,
    T = south.get('6000')!,
    E = east.get('6000')!,
    Z = west.get('1250')!,
    C = west.get('3360')!,
    B = west.get('0920')!;
  const mountain = { from: '1250', to: '3360', when: (l: string) => l === '2' },
    sea = { from: '1250', to: '3360', when: (l: string) => l !== '2' };
  const ring = join([west, (v) => v], [south, (v) => P + v], [east, (v) => P + T + E - v]);
  ring.delete('7390');
  const main: Axis[] = [
    { x: ring, skip: [mountain] },
    {
      x: join(
        [sub(west, (v) => v <= Z), (v) => v],
        [coast, (v) => Z + v],
        [sub(west, (v) => v > C), (v) => Z + coast.get('3360')! + v - C],
      ),
      skip: [sea],
    },
    { x: join([sub(west, (v) => v >= B && v <= Z), (v) => B - v], [east, (v) => v]), skip: [] }, // Zhunan-Badu-Yilan-Taitung
  ];
  const used = new Set(['西部幹線', '西部幹線 (海線)', '南迴線', '東部幹線']);
  return [...main, ...[...L].filter(([k]) => !used.has(k)).map(([, x]) => ({ x, skip: [] }))];
}

/** Same-direction overtakes while `slow` is dwelling. Pass times at non-stop stations are linear estimates by mileage. */
export function overtakes(trains: Train[], axes: Axis[], minDwell = 90): Overtake[] {
  const found = new Map<string, Overtake>();
  for (const axis of axes)
    for (const o of onAxis(trains, axis, minDwell)) {
      const k = `${o.station}/${o.slow}/${o.fast}`;
      if (!found.has(k) || (found.get(k)!.estimated && !o.estimated)) found.set(k, o);
    }
  return [...found.values()];
}

type Piece = { x: number; s: Stop }[];
function onAxis(trains: Train[], axis: Axis, minDwell: number): Overtake[] {
  const runs = trains.flatMap((t) => {
    // Consecutive timetable stops on this axis only, so a detour via another line is never interpolated.
    const pieces: Piece[] = [];
    let cur: Piece = [];
    const flush = () => {
      if (cur.length > 1) pieces.push(cur);
      cur = [];
    };
    for (const s of t.stops) {
      const x = axis.x.get(s.station);
      if (x === undefined) {
        flush();
        continue;
      }
      const last = cur.at(-1);
      const detour =
        last &&
        axis.skip.some((k) => {
          const lo = Math.min(axis.x.get(k.from)!, axis.x.get(k.to)!),
            hi = Math.max(axis.x.get(k.from)!, axis.x.get(k.to)!);
          return k.when(t.line) && Math.min(last.x, x) <= lo && Math.max(last.x, x) >= hi;
        });
      const turned = cur.length > 1 && Math.sign(x - last!.x) !== Math.sign(last!.x - cur.at(-2)!.x);
      if (detour || turned) flush();
      cur.push({ x, s });
    }
    flush();
    return pieces.map((p) => ({ t, dir: Math.sign(p.at(-1)!.x - p[0].x), p }));
  });
  const at = (p: Piece, x: number): [number, number, boolean] | null => {
    for (const q of p) if (q.x === x) return [q.s.arr, q.s.dep, false];
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1],
        b = p[i];
      if (Math.min(a.x, b.x) < x && x < Math.max(a.x, b.x)) {
        const v = a.s.dep + ((b.s.arr - a.s.dep) * Math.abs(x - a.x)) / Math.abs(b.x - a.x);
        return [v, v, true];
      }
    }
    return null;
  };
  const out: Overtake[] = [];
  for (const A of runs)
    for (let i = 1; i < A.p.length - 1; i++) {
      const { x, s } = A.p[i];
      if (s.dep - s.arr < minDwell) continue;
      for (const B of runs) {
        if (B.t === A.t || B.dir !== A.dir) continue;
        const r = at(B.p, x);
        if (r && s.arr < r[0] && r[1] < s.dep)
          out.push({
            station: s.station,
            slow: A.t.no,
            fast: B.t.no,
            arr: s.arr,
            dep: s.dep,
            passArr: r[0],
            passDep: r[1],
            estimated: r[2],
          });
      }
    }
  return out;
}

/** Peak number of stopped trains at each station (a lower bound on tracks needed: passing trains are not counted). */
export function peakOccupancy(trains: Train[]): Map<string, number> {
  const ev = new Map<string, [number, number][]>();
  for (const t of trains)
    for (const s of t.stops) {
      const e = ev.get(s.station) ?? ev.set(s.station, []).get(s.station)!;
      e.push([s.arr, 1], [Math.max(s.dep, s.arr + 30), -1]);
    }
  return new Map(
    [...ev].map(([k, e]) => {
      e.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      let n = 0,
        max = 0;
      for (const [, d] of e) max = Math.max(max, (n += d));
      return [k, max];
    }),
  );
}
