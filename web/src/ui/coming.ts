// Which trains call at a station from now on, when each is really expected, and what is to be said of it.
import type { App } from '../core/app.ts';
import type { Run } from '../core/data.ts';
import { shift } from '../core/clock.ts';
import type { Call } from '../../../shared/model/engine.ts';
import { Ways, type Way, type WayKey } from '../core/ways.ts';

/** What the station board leaves out. It stays as chosen from one station to the next: 北上 stays 北上, though it is 順行 in the west and 逆行 in the east. */
export const wish: { way: Pick<Way, 'key' | 'tone'> | null; sort: '' | 'seat' | 'local'; pass: boolean } = {
  way: null,
  sort: '',
  pass: false,
};
const LOCAL = new Set<Run['kind']>(['fastlocal', 'local', 'other']),
  ROUTE: Record<number, string> = { 1: '經山線', 2: '經海線' },
  /** 竹南 and 彰化, where the two part and meet. */ FORK = ['1250', '3360'];
let ways: Ways | null = null;
export const waysOf = (app: App) => (ways ??= new Ways(app.data.net.data.lines));

export interface Row {
  run: Run;
  c: Call;
  i: number;
  /** By the timetable, and as expected now; seconds of the day shown. */
  t: number;
  est: number;
  way: WayKey;
  route: string;
  /** TRA has reported it. */ seen: boolean;
  /** Not yet, but its cars come in late. */ guess: boolean;
  delay: number;
  end: boolean;
  held: boolean;
  ahead: boolean;
  quiet: boolean;
  begin: number;
  off: boolean;
  maybe: boolean;
}
/** The mountain or the coast line, said only where that choice still lies ahead. */
const by = (run: Run, i: number) => {
  const { calls, line } = run.train,
    a = calls.findIndex((c) => c.c === FORK[0]),
    b = calls.findIndex((c) => c.c === FORK[1]);
  return a >= i && b >= i ? (ROUTE[line] ?? '') : '';
};
/** With live data a late train stays on the board until it really leaves; it is sorted by when it is expected. */
export function comingTo(app: App, code: string, on: string): Row[] {
  const now = app.clock.sec,
    date = app.clock.date,
    W = waysOf(app);
  return (
    [
      [date, 0],
      [shift(date, -1), 86400],
    ] as const
  )
    .flatMap(([d, add]) =>
      app.data.day(d).flatMap((run) =>
        wish.sort && LOCAL.has(run.kind) !== (wish.sort === 'local')
          ? []
          : run.train.calls.flatMap((c, i) => {
              if (c.c !== code || (c.pass && !wish.pass)) return [];
              const way = W.of(run, i);
              if (on && way !== on) return [];
              // a train held back from a closed line stays on the board past its time: when it comes, nobody knows yet
              const end = i === run.train.calls.length - 1,
                t = (end ? c.arr : c.dep) - add,
                m = app.control.incidents.meet(run),
                held = !!m?.s.blocked && i >= m.i0 && app.control.heldFor(run) > 0,
                ahead = !held && app.control.openAt(run, i, !end) === '前方不通',
                cut = app.control.cutAt(run);
              // a train that ends early or went silent is as late as TRA last said; how long it has been waiting on the map is not a delay
              const off =
                  app.control.cancelled(run) ||
                  (cut >= 0 && i >= cut) ||
                  app.control.offAt(run).includes(code) ||
                  i < app.control.fromAt(run),
                quiet = !held && !off && app.control.silent(run) > 0,
                seen = app.control.reported(run),
                guess = !seen && !!app.control.later(run),
                told = cut >= 0 || quiet || app.control.unsure(run) > 0,
                delay = told
                  ? (app.control.reportedMinutes(run) ?? 0) * 60
                  : seen || held || guess
                    ? app.control.lateAt(run, i, !end)
                    : 0,
                est = t + (quiet && !app.control.leftBehind(run, i) ? Math.max(delay, app.delayOf(run)) : delay);
              return est >= now - 60
                ? [
                    {
                      run,
                      c,
                      i,
                      t,
                      est,
                      way,
                      route: end ? '' : by(run, i),
                      seen,
                      guess,
                      delay,
                      end,
                      held,
                      ahead,
                      quiet,
                      begin: run.train.start - add,
                      off,
                      maybe: !off && cut > 0 && app.control.doubts(run).includes(i),
                    },
                  ]
                : [];
            }),
      ),
    )
    .sort((a, b) => a.est - b.est || a.t - b.t);
}
