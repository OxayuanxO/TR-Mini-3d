// The timetable file as it is sent to the browser. Most days repeat the same trains, remarks and passing times, so each different list is kept
// once and days point to it; times are kept as steps from the one before. About a sixth of the size of the plain form, with nothing left out.
import type { Pattern } from './model/engine.ts';
import type { Plan } from './model/dispatch.ts';

export interface Version {
  seen: string;
  updated: string;
  trains: number[];
  notes: Record<string, string>;
  plan?: Plan;
  /** Tracks of every train that has a place on the map, in the order of `trains` (see tracksText in yard.ts). */ tracks?: string[];
}
export interface Timetable<S> {
  status: S;
  patterns: Record<string, Pattern>;
  days: Record<string, Version[]>;
}
/** Runs of codes, four letters each, and what each train does on one: [id, no, class, line, dir, flags, way, steps]. */
interface Packed<S> {
  v: 2;
  status: S;
  ways: string[];
  trains: [number, string, string, number, number, string, number, string][];
  lists: string[];
  texts: string[];
  notes: [number, string][][];
  plans: [string, string][];
  /** Tracks as text, each different one once; which one a train usually has, by its place in `trains` above; and for each day's list the trains that differ. */ tracks: {
    list: string[];
    usual: number[];
    days: string[];
  };
  days: Record<string, [string, string, number, number, number, number][]>;
}

const steps = (l: number[]) => l.map((x, i) => x - (i ? l[i - 1] : 0)).join(' '),
  sums = (s: string) => {
    let n = 0;
    return s ? s.split(' ').map((x) => (n += +x)) : [];
  };
/** Keeps each different value once and says where it is. */
const store = <T>() => {
  const at = new Map<string, number>(),
    list: T[] = [];
  return {
    list,
    put(x: T) {
      const k = JSON.stringify(x);
      let i = at.get(k);
      if (i === undefined) {
        i = list.push(x) - 1;
        at.set(k, i);
      }
      return i;
    },
  };
};

export function pack<S>(t: Timetable<S>): Packed<S> {
  const ways = store<string>(),
    lists = store<string>(),
    texts = store<string>(),
    notes = store<[number, string][]>(),
    plans = store<[string, string]>(),
    rails = store<string>(),
    other = store<string>(),
    days: Packed<S>['days'] = {},
    spot = new Map(Object.keys(t.patterns).map((id, i) => [+id, i]));
  // the tracks most trains have on most days
  const count = new Map<number, Map<number, number>>();
  for (const l of Object.values(t.days))
    for (const v of l)
      if (v.tracks) {
        if (v.tracks.length !== v.trains.length) throw new Error('tracks and trains do not go together');
        v.trains.forEach((id, i) => {
          const m = count.get(id) ?? count.set(id, new Map()).get(id)!,
            k = rails.put(v.tracks![i]);
          m.set(k, (m.get(k) ?? 0) + 1);
        });
      }
  const usual = Object.keys(t.patterns).map(
    (id) => [...(count.get(+id) ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1,
  );
  const trains = Object.entries(t.patterns).map(
    ([id, [, no, cls, line, dir, flags, s]]): Packed<S>['trains'][number] => {
      let way = '';
      const at: number[] = [];
      for (let i = 0; i < s.length; i += 3) {
        if (String(s[i]).length !== 4) throw new Error(`station code ${s[i]}`);
        way += s[i];
        at.push(+s[i + 1], +s[i + 2]);
      }
      return [+id, no, cls, line, dir, flags, ways.put(way), steps(at)];
    },
  );
  for (const [d, l] of Object.entries(t.days))
    days[d] = l.map((v) => {
      const by = new Map<number, number[]>();
      for (const [id, text] of Object.entries(v.notes)) {
        const k = texts.put(text);
        (by.get(k) ?? by.set(k, []).get(k)!).push(+id);
      }
      const k = [...(v.plan?.k ?? [])].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      let t0 = 0;
      const flat = k.flatMap(([n, i, ta, td]) => {
        const o = [n - t0, i, ta, td - ta];
        t0 = n;
        return o;
      });
      return [
        v.seen,
        v.updated,
        lists.put(steps(v.trains)),
        notes.put([...by].sort((a, b) => a[0] - b[0]).map(([n, ids]) => [n, steps(ids.sort((a, b) => a - b))])),
        v.plan ? plans.put([flat.join(' '), v.plan.l.flat().join(' ')]) : -1,
        v.tracks
          ? other.put(
              v.tracks
                .flatMap((x, i) => {
                  const k = rails.put(x);
                  return k === usual[spot.get(v.trains[i])!] ? [] : [`${i} ${k}`];
                })
                .join(' '),
            )
          : -1,
      ];
    });
  return {
    v: 2,
    status: t.status,
    ways: ways.list,
    trains,
    lists: lists.list,
    texts: texts.list,
    notes: notes.list,
    plans: plans.list,
    tracks: { list: rails.list, usual, days: other.list },
    days,
  };
}

export function unpack<S>(p: Packed<S>): Timetable<S> {
  if (p.v !== 2) throw new Error('時刻表檔案的格式和程式不合，請重新整理');
  const ways = p.ways.map((w) => w.match(/.{4}/g) ?? []),
    lists = p.lists.map(sums),
    nums = (s: string) => (s ? s.split(' ').map(Number) : []),
    patterns: Record<string, Pattern> = {};
  for (const [id, no, cls, line, dir, flags, w, s] of p.trains) {
    const at = sums(s),
      stops: (string | number)[] = [];
    ways[w].forEach((c, i) => stops.push(c, at[i * 2], at[i * 2 + 1]));
    patterns[id] = ['', no, cls, line, dir, flags, stops];
  }
  const notes = p.notes.map((l) =>
      Object.fromEntries(l.flatMap(([n, ids]) => sums(ids).map((id) => [id, p.texts[n]]))),
    ),
    plans = p.plans.map(([a, b]): Plan => {
      const f = nums(a),
        l = nums(b),
        k: Plan['k'] = [],
        out: Plan['l'] = [];
      let t = 0;
      for (let i = 0; i < f.length; i += 4) k.push([(t += f[i]), f[i + 1], f[i + 2], f[i + 2] + f[i + 3]]);
      for (let i = 0; i < l.length; i += 2) out.push([l[i], l[i + 1]]);
      return { k, l: out };
    });
  const usual = new Map(p.trains.map(([id], i) => [id, p.tracks.usual[i]])),
    rails = new Map<string, string[]>(),
    railsOf = (t: number, d: number) => {
      const key = `${t}/${d}`;
      let l = rails.get(key);
      if (!l) {
        l = lists[t].map((id) => p.tracks.list[usual.get(id)!]);
        const x = nums(p.tracks.days[d]);
        for (let i = 0; i < x.length; i += 2) l[x[i]] = p.tracks.list[x[i + 1]];
        rails.set(key, l);
      }
      return l;
    };
  return {
    status: p.status,
    patterns,
    days: Object.fromEntries(
      Object.entries(p.days).map(([d, l]) => [
        d,
        l.map(([seen, updated, t, n, q, r]): Version => ({
          seen,
          updated,
          trains: lists[t],
          notes: notes[n],
          ...(q < 0 ? {} : { plan: plans[q] }),
          ...(r < 0 ? {} : { tracks: railsOf(t, r) }),
        })),
      ]),
    ),
  };
}
