// What a report says of the delay `h` minutes later, next to what the board then showed: v1 keeps the delay, the new model lets a train make up time where it can.
import { known, lateAt } from '../../../shared/model/delay.ts';
import { gainOf, type Gain } from '../../../shared/model/slack.ts';
import { Trouble, type Rough } from '../../../shared/model/trouble.ts';
import { floor, kind, net, secOf, told, windows, type Day } from './boards.ts';
import { gain } from './play.ts';

export interface Told {
  v1: number;
  v2: number;
  real: number;
  /** Nothing is wrong between the two places. */ calm: boolean;
  /** Within ten minutes of the first board recorded: the service would have known who lost time before that, here nobody does. */ blind: boolean;
}
interface Then {
  rough: Rough | null;
  g: Gain;
  /** What TRA has announced is still ahead of it. */ meets: boolean;
  blind: boolean;
}
const known_ = new Map<Day, Map<string, Then>>();
/** What the page would have known at each report: a new board every minute. */
function then(d: Day): Map<string, Then> {
  let m = known_.get(d);
  if (m) return m;
  known_.set(d, (m = new Map()));
  const seen = new Trouble(net),
    t = told[d.date],
    spells = windows.filter(([date]) => date === d.date);
  let minute = -1,
    rough: Rough | null = null;
  for (const x of [...d.reports].flatMap(([no, l]) => l.map((r) => ({ no, ...r }))).sort((a, b) => a.t - b.t)) {
    if (minute !== (minute = Math.floor(x.t / 60))) rough = seen.rough(x.t);
    seen.add(x.no, x.station, x.delay, x.t);
    const tr = d.trains.get(x.no)!,
      now = rough,
      on = t && x.t >= secOf(t.from) && x.t < secOf(t.to) ? tr.calls.findLastIndex((c) => t.between.includes(c.c)) : -1;
    m.set(`${x.no}|${x.t}`, {
      rough,
      g: now ? gainOf(tr, floor[kind(tr)], (c) => now(x.no, c)) : gain(tr),
      blind: !!spells.length && !spells.some(([, a, b]) => x.t >= secOf(a) + 600 && x.t <= secOf(b)),
      meets: on > 0 && tr.calls.findIndex((c) => c.c === x.station) < on,
    });
  }
  return m;
}
export function foretell(d: Day, h: number): Told[] {
  const out: Told[] = [],
    all = then(d);
  for (const [no, l] of d.reports) {
    const tr = d.trains.get(no)!,
      at = (c: string) => tr.calls.findIndex((k) => k.c === c);
    for (const x of l) {
      const y = l.find((q) => q.t >= x.t + h * 60 && q.t < x.t + h * 60 + 240);
      if (!y) continue;
      const a = known(tr, x),
        b = known(tr, y),
        { rough, g, meets, blind } = all.get(`${no}|${x.t}`)!;
      out.push({
        v1: a.late / 60,
        v2: lateAt(a, g, b.t, !meets) / 60,
        real: b.late / 60,
        blind,
        calm:
          !meets &&
          !(rough && tr.calls.slice(Math.max(0, at(x.station)), at(y.station) + 1).some((c) => rough(no, c.c))),
      });
    }
  }
  return out;
}
