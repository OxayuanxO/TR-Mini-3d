// Every way from here to there: by train as they really run today, with what each costs, and what had to be left out.
import type { App } from '../../core/app.ts';
import type { Run } from '../../core/data.ts';
import { shift, shortDate } from '../../core/clock.ts';
import { trips, type Journey } from '../../../../shared/trip.ts';
import { cardPrice, grade, loadRules, noCard, notSold, ticketPrice } from '../ticket.ts';
import { ask, NIGHT, type Found } from './ask.ts';

export interface Answer {
  date: string;
  /** The second asked for; the search goes back from it when `arr`. */
  by: number;
  arr: boolean;
  byCard: boolean;
  list: Found[];
  /** What was left out, and why. */
  tell: string[];
  soon: (p: Found, q: Found) => number;
  /** When the last way there before the night leaves, -1 if not known. */
  last: number;
}
export async function findTrips(app: App): Promise<Answer> {
  const { data } = app;
  const { a, b, mode, date } = ask,
    arr = mode === 'arr' || mode === 'last',
    by = mode === 'first' ? NIGHT : mode === 'last' ? 86400 + NIGHT : ask.sec,
    from = mode === 'last' ? NIGHT : mode === 'arr' ? by - 12 * 3600 : by;
  const rules = await loadRules(),
    byCard = ask.pay === 'card' && !!rules,
    late = by > 64800 && data.has(shift(date, 1)),
    days: [string, number][] = [
      [shift(date, -1), -86400],
      [date, 0],
      ...(late ? [[shift(date, 1), 86400] as [string, number]] : []),
    ];
  const all = days
    .flatMap(([d, add]) =>
      data
        .day(d)
        .filter((r) => add >= 0 || r.train.end + add > from)
        .map((run) => ({ run, add })),
    )
    .filter(({ run }) => !notSold(run) && (!byCard || noCard(app, run) === ''));
  // trains a current notice stops are not suggested
  const off = all
      .filter(
        ({ run, add }) =>
          app.control.cancelled(run) &&
          run.train.end + add > from &&
          ((i, j) => i >= 0 && j > i && run.train.calls[i].dep + add >= from)(
            run.train.calls.findIndex((c) => !c.pass && c.c === a),
            run.train.calls.findIndex((c) => !c.pass && c.c === b),
          ),
      )
      .map(({ run }) => run.train.no),
    runs = all.filter(({ run }) => !app.control.cancelled(run));
  // a train that ends early is only offered for the part it still runs
  const short = runs.flatMap(({ run }) => {
      const k = app.control.doubts(run)[0] ?? app.control.cutAt(run);
      return k > 0 ? [{ run, k }] : [];
    }),
    ends = new Map(short.map((x) => [x.run.key, x.k])),
    begins = new Map(
      runs.flatMap(({ run }) => {
        const k = app.control.fromAt(run);
        return k > 0 ? [[run.key, k] as const] : [];
      }),
    );
  const callsOf = (run: Run) => {
    const k = begins.get(run.key) ?? 0,
      l = run.train.calls.slice(0, ends.get(run.key) ?? Infinity);
    return k ? l.map((c, i) => (i < k ? { ...c, pass: true } : c)) : l;
  }; // the same places in the list, but nobody gets on before it begins
  const search = (keep: number[]) =>
    trips(
      keep.map((x) => {
        const { run, add } = runs[x];
        return { t: ends.has(run.key) || begins.has(run.key) ? { ...run.train, calls: callsOf(run) } : run.train, add };
      }),
      a,
      b,
      from,
    )
      .filter(
        (g) =>
          (!ask.direct || g.rides.length === 1) &&
          (!arr || g.arr <= by) &&
          !g.rides.some(
            (r, k) => k && Math.floor((g.rides[k - 1].arr - NIGHT) / 86400) !== Math.floor((r.dep - NIGHT) / 86400),
          ) /* nobody waits at a station overnight */,
      )
      .map((g) => ({ ...g, rides: g.rides.map((r) => ({ ...r, x: keep[r.x] })) }));
  const every = runs.map((_, x) => x),
    found = search(every),
    id = (g: Journey) => g.rides.map((r) => `${r.x}:${r.i}-${r.j}`).join();
  // slower trains by themselves: a way that a faster train beats on time can still be the cheapest
  const have = new Set(found.map(id)),
    slower = [1, 2]
      .flatMap((n) => {
        const keep = every.filter((x) => (grade(app, runs[x].run) ?? 0) >= n);
        return keep.length && keep.length < every.length ? search(keep) : [];
      })
      .filter((g) => !have.has(id(g)) && have.add(id(g)));
  const gone = (run: Run, i: number) => {
    const l = app.liveState?.trains[run.train.no],
      p = l ? run.train.calls.findIndex((c) => c.c === l.station) : -1;
    return p > i || (p === i && l!.status === 2);
  };
  // a late train that should have left already can still be caught
  if (mode === 'now' && app.clock.live)
    runs.forEach(({ run, add }, x) => {
      const late = app.control.likely(run) ? app.control.lateMinutes(run) * 60 : 0;
      if (late < 60) return;
      const calls = callsOf(run),
        i = calls.findIndex((c) => !c.pass && c.c === a),
        j = calls.findIndex((c, n) => n > i && !c.pass && c.c === b);
      if (i < 0 || j < 0) return;
      const dep = calls[i].dep + add,
        arr = calls[j].arr + add;
      if (dep < from && dep + late >= from && !gone(run, i))
        found.unshift({ rides: [{ x, i, j, dep, arr }], dep, arr });
    });
  const some = (l: Journey[], n: number) => (arr ? [...l].sort((p, q) => q.dep - p.dep) : l).slice(0, n),
    extra = new Set(some(slower, 24));
  const priced = await Promise.all(
    [...some(found, 40), ...extra].map(async (g) => {
      const parts = g.rides.map((r) => ({ run: runs[r.x].run, i: r.i, j: r.j })),
        [ticket, card] = await Promise.all([ticketPrice(app, parts), cardPrice(app, parts)]);
      return {
        g,
        parts,
        runs: parts.map((p) => p.run),
        ticket,
        card,
        price: (byCard ? card : ticket)?.price ?? null,
        about: byCard && !!card?.about,
      } satisfies Found;
    }),
  );
  const list: Found[] = priced.filter(
    (x) =>
      !extra.has(x.g) ||
      (x.price !== null &&
        !priced.some(
          (o) =>
            o !== x &&
            o.price !== null &&
            o.g.dep >= x.g.dep &&
            o.g.arr <= x.g.arr &&
            o.g.rides.length <= x.g.rides.length &&
            (o.price < x.price! || (o.price === x.price && !extra.has(o.g))),
        )),
  );
  const due = (x: Found) => {
      const r = x.runs.at(-1)!;
      return x.g.arr + (app.control.tells() && app.control.likely(r) ? app.control.lateAt(r, x.g.rides.at(-1)!.j) : 0);
    },
    soon = (p: Found, q: Found) =>
      arr ? q.g.dep - p.g.dep || p.g.arr - q.g.arr : due(p) - due(q) || q.g.dep - p.g.dep;
  list.sort(
    (p, q) =>
      (ask.sort === 'change'
        ? p.g.rides.length - q.g.rides.length
        : ask.sort === 'price'
          ? (p.price ?? 1e9) - (q.price ?? 1e9)
          : 0) || soon(p, q),
  );
  const tell: string[] = [],
    shut = app.control.incidents
      .stretches()
      .filter((x) => x.blocked)
      .map((x) => `${app.name(x.stations[0])}–${app.name(x.stations.at(-1)!)}`);
  const cut = short.filter(({ run, k }) => {
    const { calls } = run.train,
      i = calls.findIndex((c) => c.c === a),
      j = calls.findIndex((c) => c.c === b);
    return i >= 0 && j > i && j >= k && calls[i].dep >= from;
  });
  if (cut.length)
    tell.push(
      `${cut
        .slice(0, 4)
        .map(
          ({ run, k }) =>
            `${run.train.no} 次從${app.name(run.train.calls[k].c)}起${app.control.doubts(run).length ? '可能' : ''}取消`,
        )
        .join('、')}，沒有列入。`,
    );
  const later = runs.filter(({ run, add }) => {
    const k = begins.get(run.key),
      { calls } = run.train,
      i = calls.findIndex((c) => c.c === a),
      j = calls.findIndex((c) => c.c === b);
    return k && i >= 0 && j > i && i < k && calls[i].dep + add >= from;
  });
  if (later.length)
    tell.push(
      `${later
        .slice(0, 4)
        .map(({ run }) => `${run.train.no} 次今天從${app.name(run.train.calls[begins.get(run.key)!].c)}才開始行駛`)
        .join('、')}，沒有列入。`,
    );
  if (off.length)
    tell.push(
      `依臺鐵公告或車站看板停駛的 ${off.slice(0, 6).join('、')}${off.length > 6 ? ` 等 ${off.length} 班` : ' 次'}沒有列入。`,
    );
  if (shut.length)
    tell.push(`目前 ${[...new Set(shut)].join('、')} 路線不通，會經過的班次已標出；時刻以臺鐵公布為準。`);
  if (ask.pay === 'card' && !rules) tell.push('電子票證規定沒有載入，先列出全部班次與車票票價。');
  // the last way there before the night
  const end = by < NIGHT ? NIGHT : 86400 + NIGHT,
    last = mode === 'arr' ? -1 : Math.max(-1, ...found.filter((g) => g.dep < end && g.arr <= end).map((g) => g.dep));
  return { date, by, arr, byCard, list, tell, soon, last };
}
