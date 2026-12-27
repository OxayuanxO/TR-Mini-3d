// From one station to another with up to three changes. Works in rounds: where can one train take me, then two, then three…
import type { Train } from './model/engine.ts';
/** A train and the seconds to add so that its times count from the day asked for. */
export interface Timed {
  t: Train;
  add: number;
}
export interface Ride {
  x: number;
  i: number;
  j: number;
  dep: number;
  arr: number;
}
export interface Journey {
  rides: Ride[];
  dep: number;
  arr: number;
}
export const CHANGE = 300; // seconds allowed for changing trains; an assumption, shown to the user
const MAX_RIDES = 4;
/** A way to be somewhere: left `a` at `dep`, arrived at `arr` on train x (boarded at i, left at j) after `prev`. */
interface Way {
  dep: number;
  arr: number;
  x: number;
  i: number;
  j: number;
  n: number;
  prev: Way | null;
}

export function trips(list: Timed[], a: string, b: string, from: number): Journey[] {
  const reach = new Map<string, Way[]>(),
    goal: Way[] = [];
  let index = new Map<string, { arr: number[]; top: Way[] }>(); // per station: the latest start that gets there by a given time
  const latest = (c: string, by: number, x: number): Way | null => {
    const e = index.get(c);
    if (!e) return null;
    let lo = 0,
      hi = e.arr.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (e.arr[m] <= by) lo = m + 1;
      else hi = m;
    }
    const w = e.top[lo - 1];
    return w && w.x !== x ? w : null;
  };
  for (let round = 1; round <= MAX_RIDES; round++) {
    const found: [string, Way][] = [];
    list.forEach(({ t, add }, x) => {
      const { calls } = t;
      let on: { prev: Way | null; i: number; dep: number } | null = null;
      for (let i = 0; i < calls.length; i++) {
        const c = calls[i];
        if (c.pass) continue;
        if (on && c.c !== a) {
          const w: Way = { dep: on.dep, arr: c.arr + add, x, i: on.i, j: i, n: round, prev: on.prev };
          if (c.c === b) {
            goal.push(w);
            on = null;
          } else found.push([c.c, w]);
        }
        if (c.c === b || i === calls.length - 1) continue;
        const dep = c.dep + add;
        if (round === 1) {
          if (c.c === a && dep >= from) on = { prev: null, i, dep };
          continue;
        }
        const w = latest(c.c, dep - CHANGE, x);
        if (w && w.n === round - 1 && (!on || w.dep > on.dep)) on = { prev: w, i, dep: w.dep };
      }
    });
    if (!found.length) break;
    for (const [c, w] of found) (reach.get(c) ?? reach.set(c, []).get(c)!).push(w);
    index = new Map(
      [...reach].map(([c, l]) => {
        l.sort((p, q) => p.arr - q.arr || q.dep - p.dep || p.n - q.n);
        const top: Way[] = [];
        l.forEach((w, i) => top.push(i && top[i - 1].dep >= w.dep ? top[i - 1] : w));
        return [c, { arr: l.map((w) => w.arr), top }];
      }),
    );
  }
  // Leave out anything that another choice beats: leaves no earlier, arrives no later, with no more changes.
  const good = goal.filter(
    (w, k) =>
      !goal.some(
        (o, m) =>
          o !== w &&
          o.dep >= w.dep &&
          o.arr <= w.arr &&
          o.n <= w.n &&
          (o.dep > w.dep || o.arr < w.arr || o.n < w.n || m < k),
      ) || w.n === 1,
  );
  return good
    .map((w) => {
      const rides: Ride[] = [];
      for (let p: Way | null = w; p; p = p.prev)
        rides.unshift({ x: p.x, i: p.i, j: p.j, dep: list[p.x].t.calls[p.i].dep + list[p.x].add, arr: p.arr });
      return { rides, dep: w.dep, arr: w.arr };
    })
    .sort((p, q) => p.arr - q.arr || q.dep - p.dep || p.rides.length - q.rides.length);
}
