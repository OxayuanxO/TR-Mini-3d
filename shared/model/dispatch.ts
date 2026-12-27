// Works out what the timetable leaves open: passing times (and second lines) that make every overtake and meet physically possible.
// Official arrival and departure times are never changed; only estimated passing times move.
import { bend, shape, timeAt, type Knot, type Net, type Train } from './engine.ts';
import { ways, candidates, type Yard } from './yard.ts';

const GAP = 45; // seconds aimed for between one train clearing and the other passing
const HEADWAY = 30; // closest two trains may follow each other where at least one time is an estimate
const VMAX = 132 / 3.6; // the fastest trains run 130
export interface Conflict {
  kind: 'overtake' | 'meet' | 'yard';
  p: number;
  pi: number;
  q: number;
  qi: number;
}
/** Adjustments for one day: [train index, call index, arrive, depart] and [train index, call index] for second lines. */
export interface Plan {
  k: [number, number, number, number][];
  l: [number, number][];
}

const legOf = (t: Train, i: number) => {
  let lo = 0,
    hi = t.legs.length - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (i <= t.legs[m].to) hi = m;
    else lo = m + 1;
  }
  return t.legs[lo];
};
/** Time at `frac` (0..1) of the way from call i-1 to call i. */
export const timeInSection = (t: Train, i: number, frac: number) => {
  const a = t.calls[i - 1],
    b = t.calls[i];
  if (frac <= 0) return a.dep;
  if (frac >= 1) return b.arr;
  const l = legOf(t, i);
  return timeAt(l, a.m + (b.m - a.m) * frac - l.m0);
};
const copy = (t: Train): Train => ({
  ...t,
  calls: t.calls.map((c) => ({ ...c })),
  legs: t.legs.map((l) => ({ ...l })),
});

/** Returns the trains of a day with its plan applied; trains without changes are shared, not copied. */
export function applyPlan(source: Train[], plan: Plan | undefined): Train[] {
  if (!plan) return source;
  const out = source.slice(),
    by = new Map<string, { t: number; i: number; list: Knot[] }>(),
    mine = (i: number) => (out[i] === source[i] ? (out[i] = copy(source[i])) : out[i]);
  for (const [t, i, ta, td] of plan.k) {
    const l = legOf(out[t], i),
      key = `${t}/${l.from}`,
      g = by.get(key) ?? { t, i, list: [] };
    g.list.push({ m: out[t].calls[i].m, ta, td });
    by.set(key, g);
  }
  for (const { t, i, list } of by.values()) {
    const tr = mine(t);
    bend(
      tr,
      legOf(tr, i),
      list.sort((a, b) => a.m - b.m),
    );
  }
  for (const [t, i] of plan.l) mine(t).calls[i].alt = true;
  return out;
}

export function settle(
  net: Net,
  yards: Record<string, Yard>,
  source: Train[],
): { plan: Plan; trains: Train[]; left: Conflict[]; before: number } {
  const trains = source.map((t) => t),
    owned = new Set<number>(),
    knots = new Map<string, Knot[]>();
  const bySection = new Map<string, [number, number][]>();
  trains.forEach((t, ti) => {
    for (let i = 1; i < t.calls.length; i++) {
      const k = `${t.calls[i - 1].c}>${t.calls[i].c}`;
      let l = bySection.get(k);
      if (!l) bySection.set(k, (l = []));
      l.push([ti, i]);
    }
  });
  const nominal = new Map<string, number[]>();
  for (const [k, l] of bySection) {
    l.sort((a, b) => source[a[0]].calls[a[1] - 1].dep - source[b[0]].calls[b[1] - 1].dep);
    nominal.set(
      k,
      l.map(([t, i]) => source[t].calls[i - 1].dep),
    );
  }
  /** Trains on a section whose timetable puts them within an hour of `at`: estimates never move further than that. */
  const nearby = (k: string, at: number): [number, number][] => {
    const l = bySection.get(k);
    if (!l) return [];
    const x = nominal.get(k)!;
    let lo = 0,
      hi = x.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (x[m] < at - 3000) lo = m + 1;
      else hi = m;
    }
    let end = lo;
    while (end < x.length && x[end] <= at + 3000) end++;
    return l.slice(lo, end);
  };

  // --- which tracks a train could use at a call, and whether two trains can be there together
  const ids = new Map<string, number>(),
    sets: number[][] = [],
    low: number[] = [],
    pairMemo = new Map<number, boolean>(),
    codes = trains.map((t) => new Int32Array(t.calls.length).fill(-1));
  const code = (t: number, i: number): number => {
    if (codes[t][i] >= 0) return codes[t][i];
    const c = trains[t].calls,
      [from, to] = ways(yards, c, i),
      key = `${c[i].c}|${from}|${to}|${c[i].pass}`;
    let n = ids.get(key);
    if (n === undefined) {
      ids.set(key, (n = sets.length));
      const l = yards[c[i].c] ? candidates(yards[c[i].c], from, to, !c[i].pass) : [];
      sets.push(l.map((o) => o.k));
      low.push(Math.min(...l.map((o) => o.c)));
    }
    return (codes[t][i] = n);
  };
  const tracksAt = (t: number, i: number) => sets[code(t, i)];
  const fits = (t: number, i: number, u: number, j: number) => {
    const a = code(t, i),
      b = code(u, j),
      k = a * 65536 + b;
    let r = pairMemo.get(k);
    if (r === undefined) {
      const A = sets[a],
        B = sets[b];
      pairMemo.set(k, (r = A.some((x) => B.some((y) => y !== x)) || !A.length || !B.length));
    }
    return r;
  };
  const crowded = (t: number, i: number, u: number, j: number) => {
    const a = trains[t].calls[i],
      b = trains[u].calls[j],
      g = a.pass || b.pass ? 10 : 0;
    return (a.pass || b.pass) && a.arr - g < b.dep && b.arr - g < a.dep && !fits(t, i, u, j);
  };
  // Where a section has a second line, a train starts out on the one that leads straight through the stations at its ends: south of 北新竹 that is the middle one.
  trains.forEach((t, ti) => {
    for (let i = 1; i < t.calls.length; i++) {
      const { s, rev } = net.section.get(`${t.calls[i - 1].c}>${t.calls[i].c}`)!;
      if (!((s.alt ?? 0) & (rev ? 2 : 1)) || t.calls[i].alt) continue;
      const way = () => low[code(ti, i - 1)] + low[code(ti, i)],
        was = way();
      setAlt(ti, i, true);
      if (!(way() < was - 250)) setAlt(ti, i, false);
    }
  });
  // Some stations can only be crossed from one of the section's lines.
  trains.forEach((t, ti) => {
    for (let i = 0; i < t.calls.length; i++)
      if (!tracksAt(ti, i).length) {
        const has = (n: number) => {
          if (n < 1 || n >= t.calls.length) return false;
          const { s, rev } = net.section.get(`${t.calls[n - 1].c}>${t.calls[n].c}`)!;
          return !!((s.alt ?? 0) & (rev ? 2 : 1));
        };
        for (const [x, y] of [
          [true, false],
          [false, true],
          [true, true],
        ]) {
          if ((x && !has(i)) || (y && !has(i + 1))) continue;
          setAlt(ti, i, x);
          setAlt(ti, i + 1, y);
          if (tracksAt(ti, i).length && (i === 0 || tracksAt(ti, i - 1).length)) break;
          setAlt(ti, i, false);
          setAlt(ti, i + 1, false);
        }
      }
  });

  const pairConflict = (p: number, pi: number, q: number, qi: number, same: boolean): boolean => {
    const P = trains[p],
      Q = trains[q],
      a = P.calls[pi - 1],
      b = P.calls[pi],
      c = Q.calls[qi - 1],
      d = Q.calls[qi];
    if (a.dep >= d.arr || c.dep >= b.arr) return false;
    if (same)
      return (
        !!b.alt === !!d.alt &&
        ((a.dep - c.dep) * (b.arr - d.arr) <= 0 ||
          ((a.pass || c.pass) && Math.abs(a.dep - c.dep) < HEADWAY) ||
          ((b.pass || d.pass) && Math.abs(b.arr - d.arr) < HEADWAY))
      );
    const { s, rev } = net.section.get(`${a.c}>${b.c}`)!;
    if (b.alt && d.alt && (s.alt ?? 0) & 4) return Math.min(b.arr, d.arr) - Math.max(a.dep, c.dep) > 45; // both on the middle track; it splits again just outside the stations
    for (const [m0, m1] of s.one) {
      const f0 = rev ? 1 - m1 / s.m : m0 / s.m,
        f1 = rev ? 1 - m0 / s.m : m1 / s.m;
      if (
        timeInSection(P, pi, f0) < timeInSection(Q, qi, 1 - f0) - 1 &&
        timeInSection(Q, qi, 1 - f1) < timeInSection(P, pi, f1) - 1
      )
        return true;
    }
    return false;
  };
  /** Conflicts of one train, or of one of its sections. */
  const of = (p: number): Conflict[] => {
    const P = trains[p],
      out: Conflict[] = [];
    for (let i = 1; i < P.calls.length; i++) {
      const a = P.calls[i - 1],
        b = P.calls[i],
        { s } = net.section.get(`${a.c}>${b.c}`)!;
      for (const [q, qi] of nearby(`${a.c}>${b.c}`, a.dep))
        if (q !== p) {
          if (pairConflict(p, i, q, qi, true))
            out.push(
              trains[q].calls[qi - 1].dep >= a.dep
                ? { kind: 'overtake', p, pi: i, q, qi }
                : { kind: 'overtake', p: q, pi: qi, q: p, qi: i },
            );
          else if (crowded(p, i, q, qi) || crowded(p, i - 1, q, qi - 1)) {
            const first = trains[q].calls[qi - 1].dep >= a.dep;
            out.push(first ? { kind: 'yard', p, pi: i, q, qi } : { kind: 'yard', p: q, pi: qi, q: p, qi: i });
          }
        }
      if (s.one.length || (s.alt ?? 0) & 4)
        for (const [q, qi] of nearby(`${b.c}>${a.c}`, a.dep))
          if (pairConflict(p, i, q, qi, false) || crowded(p, i, q, qi - 1) || crowded(p, i - 1, q, qi))
            out.push({ kind: 'meet', p, pi: i, q, qi });
    }
    return out;
  };
  const id = (c: Conflict) =>
    c.p < c.q ? `${c.kind}/${c.p}/${c.pi}/${c.q}/${c.qi}` : `${c.kind}/${c.q}/${c.qi}/${c.p}/${c.pi}`;

  const setKnot = (ti: number, ci: number, ta: number, td: number): boolean => {
    if (!owned.has(ti)) {
      owned.add(ti);
      trains[ti] = copy(trains[ti]);
    }
    const t = trains[ti],
      l = legOf(t, ci),
      key = `${ti}/${l.from}`,
      list = (knots.get(key) ?? []).filter((k) => Math.abs(k.m - t.calls[ci].m) > 0.5);
    if (ta >= 0) list.push({ m: t.calls[ci].m, ta, td });
    list.sort((a, b) => a.m - b.m);
    let prevT = l.t0,
      prevM = l.m0;
    for (const k of [...list, { m: l.m1, ta: l.t1, td: l.t1 }]) {
      if (k.ta <= prevT || (k.m - prevM) / (k.ta - prevT) > VMAX) return false;
      prevT = k.td;
      prevM = k.m;
    }
    const run = list.length ? shape(l, list) : null;
    if (run && run.top > Math.max(VMAX, l.v * 1.08)) return false; // a train asked to make up time still keeps to the speed limit
    knots.set(key, list);
    if (run) bend(t, l, list, run.k);
    else {
      delete l.k;
      for (let i = l.from + 1; i < l.to; i++) {
        const c = t.calls[i];
        delete c.hold;
        c.arr = c.dep = Math.round(timeAt(l, c.m - l.m0));
      }
    }
    return true;
  };
  function setAlt(ti: number, ci: number, on: boolean) {
    if (ci < 1 || ci >= trains[ti].calls.length) return false;
    if (!on && !trains[ti].calls[ci].alt) return true;
    if (!owned.has(ti)) {
      owned.add(ti);
      trains[ti] = copy(trains[ti]);
    }
    const c = trains[ti].calls[ci];
    if (on) c.alt = true;
    else delete c.alt;
    codes[ti][ci] = codes[ti][ci - 1] = -1;
    return tracksAt(ti, ci).length > 0 && tracksAt(ti, ci - 1).length > 0;
  }
  interface Option {
    cost: number;
    t: number;
    go: () => boolean;
    undo: () => void;
    key: string;
  }
  const knotOption = (cost: number, t: number, i: number, ta: number, td: number): Option => {
    const l = legOf(trains[t], i),
      key = `${t}/${l.from}`,
      old = knots.get(key)?.map((k) => ({ ...k }));
    ta = Math.round(ta);
    td = Math.round(td);
    return {
      cost,
      t,
      key: `${t}/${i}/${ta}/${td}`,
      go: () => setKnot(t, i, ta, td),
      undo: () => {
        const tr = trains[t],
          leg = legOf(tr, i); // restore the previous shape of this leg
        if (old?.length) {
          knots.set(key, old);
          bend(tr, leg, old);
        } else {
          knots.delete(key);
          delete leg.k;
          for (let n = leg.from + 1; n < leg.to; n++) {
            const c = tr.calls[n];
            delete c.hold;
            c.arr = c.dep = Math.round(timeAt(leg, c.m - leg.m0));
          }
        }
      },
    };
  };
  const options = (c: Conflict): Option[] => {
    const out: Option[] = [],
      P = trains[c.p],
      Q = trains[c.q],
      qAt = new Map(Q.calls.map((k, i) => [k.c, i]));
    if (c.kind !== 'meet')
      for (const [t, i] of [
        [c.p, c.pi],
        [c.q, c.qi],
      ] as const) {
        const calls = trains[t].calls,
          has = (n: number) => {
            if (n < 1 || n >= calls.length) return false;
            const { s, rev } = net.section.get(`${calls[n - 1].c}>${calls[n].c}`)!;
            return !!((s.alt ?? 0) & (rev ? 2 : 1));
          };
        if (!has(i)) continue;
        let lo = i,
          hi = i;
        while (has(lo - 1)) lo--;
        while (has(hi + 1)) hi++;
        // The second line may have to be followed over several stations before it joins the first again.
        for (let x = Math.max(lo, i - 5); x <= i; x++)
          for (let y = i; y <= Math.min(hi, i + 5); y++)
            for (const on of [true, false]) {
              const was = calls.slice(x, y + 1).map((k) => !!k.alt);
              if (was.every((v) => v === on)) continue;
              out.push({
                cost: 5 + (y - x) * 4,
                t,
                key: `${t}/${x}-${y}/${on}`,
                go: () => {
                  for (let n = x; n <= y; n++) setAlt(t, n, on);
                  for (let n = x - 1; n <= y; n++) if (!tracksAt(t, n).length) return false;
                  return true;
                },
                undo: () => {
                  was.forEach((v, n) => setAlt(t, x + n, v));
                },
              });
            }
      }
    for (let d = -16; d < 16; d++) {
      const pi = c.pi + d;
      if (pi < 0 || pi >= P.calls.length) continue;
      const qi = qAt.get(P.calls[pi].c);
      if (qi === undefined || Math.abs(qi - c.qi) > 17) continue;
      const a = P.calls[pi],
        b = Q.calls[qi],
        far = Math.abs(d + 0.5) * 12,
        together = fits(c.p, pi, c.q, qi);
      // One waits (official stop), the other runs through inside that window.
      for (const [w, r, ri, rt] of [
        [a, b, qi, c.q],
        [b, a, pi, c.p],
      ] as const) {
        if (c.kind !== 'meet' && w !== a) continue; // only the slower train can be the one waiting
        if (w.dep - w.arr >= 30 && !w.hold && r.pass && together) {
          const g = Math.min(GAP, (w.dep - w.arr) / 2 - 1),
            t = Math.max(w.arr + g, Math.min(w.dep - g, r.arr));
          out.push(knotOption(Math.abs(t - r.arr) + far, rt, ri, t, t));
        }
      }
      // Both run through according to the timetable: one of them must make an operational stop.
      for (const [w, wi, wt, r] of [
        [a, pi, c.p, b],
        [b, qi, c.q, a],
      ] as const) {
        if (!w.pass || !together || (c.kind !== 'meet' && w !== a)) continue;
        const arr = Math.min(w.arr, r.arr - GAP),
          dep = Math.max(arr + 40, r.dep + GAP, w.hold ? w.dep : 0);
        out.push(knotOption(150 + (dep - arr) + Math.abs(arr - w.arr) + far, wt, wi, arr, dep));
      }
      // Simply pass a little earlier or later so the order is settled on one side of the station.
      if (c.kind !== 'meet') {
        if (b.pass) out.push(knotOption(60 + far + Math.abs(a.arr + GAP - b.arr), c.q, qi, a.arr + GAP, a.arr + GAP));
        if (a.pass && b.arr - GAP < a.arr) out.push(knotOption(90 + far, c.p, pi, b.arr - GAP, b.arr - GAP));
        if (b.pass) {
          const t = a.dep + GAP;
          out.push(knotOption(60 + far + Math.abs(t - b.arr), c.q, qi, t, t));
        }
      }
    }
    return out.sort((x, y) => x.cost - y.cost).slice(0, 60);
  };

  const open = new Map<string, Conflict>();
  trains.forEach((_, i) => {
    for (const c of of(i)) open.set(id(c), c);
  });
  const before = open.size,
    tabu = new Map<string, number>(),
    visits = new Map<string, number>();
  for (let n = 0; open.size && n < 2500; n++) {
    const [key, c] = [...open][n % open.size],
      now = new Set([...of(c.p), ...of(c.q)].map(id));
    if (!now.has(key)) {
      open.delete(key);
      continue;
    }
    const seen = (visits.get(key) ?? 0) + 1;
    visits.set(key, seen);
    if (seen > 45) {
      open.delete(key);
      continue;
    } // no way found; reported in `left`
    let best: { score: number; o: Option } | null = null;
    for (const o of options(c)) {
      if ((tabu.get(o.key) ?? -1) > n) continue;
      if (!o.go()) {
        o.undo();
        continue;
      }
      const after = new Set([...of(c.p), ...of(c.q)].map(id)),
        score = after.size * 400 + o.cost + (after.has(key) ? 300 : 0);
      o.undo();
      if (!best || score < best.score) best = { score, o };
      if (after.size < now.size && o.cost < 60) break;
    }
    if (!best) {
      if (n > 2000) break;
      continue;
    }
    best.o.go();
    tabu.set(best.o.key, n + 60 + (n % 17));
    for (const k of [...open.keys()]) {
      const x = open.get(k)!;
      if (x.p === best.o.t || x.q === best.o.t) open.delete(k);
    }
    for (const x of of(best.o.t)) open.set(id(x), x);
  }
  // Drop operational stops and shifts that turned out not to be needed.
  for (const [key, list] of knots)
    for (const k of list.slice()) {
      const t = +key.split('/')[0],
        i = trains[t].calls.findIndex((c) => Math.abs(c.m - k.m) < 0.5),
        n = of(t).length;
      if (!setKnot(t, i, -1, -1) || of(t).length > n) setKnot(t, i, k.ta, k.td);
    }
  const plan: Plan = { k: [], l: [] };
  for (const t of owned)
    trains[t].calls.forEach((c, i) => {
      if (c.alt) plan.l.push([t, i]);
      const l = legOf(trains[t], i),
        k = knots.get(`${t}/${l.from}`)?.find((x) => Math.abs(x.m - c.m) < 0.5);
      if (k && c.pass) plan.k.push([t, i, k.ta, k.td]);
    });
  const left = new Map<string, Conflict>();
  trains.forEach((_, i) => {
    for (const c of of(i)) left.set(id(c), c);
  });
  return { plan, trains, left: [...left.values()], before };
}
