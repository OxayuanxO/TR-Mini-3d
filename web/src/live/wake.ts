// What an event leaves behind it: trains that came through the place while it was shut or just after, and those that go on with their cars. On 2026-12-27 the line at 柳營 was
// open again at 09:10; at 10:49 the trains that had been through were 36 minutes late on average, all others 4.
import { nowMs } from '../core/now.ts';
import { dateOf, msOf, shift } from '../core/clock.ts';
import type { Run } from '../core/data.ts';
import type { Event } from './merge.ts';
import type { LiveControl } from './control.ts';

/** From so many minutes a late train is counted; with fewer trains than MANY there is nothing to tell. */
const LATE = 10,
  /** Trains come through late for this long after it is over. */ AFTER = 2 * 3600e3,
  BEFORE = 10 * 60e3,
  DEEP = 4;
export const MANY = 4;
export interface Hit {
  run: Run;
  /** Minutes TRA gives. */ min: number;
  /** The late train whose cars it runs with, when it has not been there itself. */ by: Run | null;
}
export class Wake {
  private c: LiveControl;
  private at = 0;
  private memo = new Map<string, Hit[]>();
  constructor(c: LiveControl) {
    this.c = c;
  }
  /** When it began, as far as anyone has said. */
  static began(e: Event): number {
    const over = e.impact === 'restored';
    return (
      e.began ??
      Math.min(
        ...[over ? null : e.since, e.start, e.published, e.first ?? null, ...e.said.map((s) => s.at || null)].filter(
          (x) => x !== null,
        ),
        nowMs(),
      )
    );
  }
  /** Late trains that it accounts for, the latest first. Which ones is an estimate, the minutes are TRA's. */
  of(e: Event): Hit[] {
    const { c } = this,
      s = c.app.liveState;
    if (!s || !c.active()) return [];
    if (s.at !== this.at) {
      this.at = s.at;
      this.memo.clear();
    }
    const key = `${e.id}|${e.impact}|${e.gone ?? ''}|${e.updated}|${e.said.length}`,
      had = this.memo.get(key);
    if (had) return had;
    const today = dateOf(nowMs()),
      in_ = this.reach(e),
      out: Hit[] = [];
    if (in_)
      for (const d of [shift(today, -1), today])
        for (const run of c.app.data.day(d)) {
          const min = c.reportedMinutes(run) ?? 0;
          if (min < LATE || c.cancelled(run) || !c.today(run)) continue;
          const by = in_(run);
          if (by) out.push({ run, min, by: by === run ? null : by });
        }
    out.sort((a, b) => b.min - a.min);
    this.memo.set(key, out);
    return out;
  }
  /** Whether a train was in it, or one that had its cars before: gives that one. */
  reach(e: Event): ((r: Run, deep?: number) => Run | null) | null {
    const { c } = this,
      parts = c.incidents.where(e).filter((p) => p.length > 1);
    if (!parts.length || e.status === 1 || (e.start !== null && e.start > nowMs())) return null;
    const over = e.impact === 'restored',
      from = Wake.began(e) - BEFORE,
      to = (over ? (e.since ?? e.published ?? nowMs()) : (e.gone ?? nowMs())) + AFTER,
      sets = parts.map((p) => new Set(p)),
      through = (r: Run) => {
        const { calls } = r.train,
          seen = c.incidents.seen(r),
          late = (c.reportedMinutes(r) ?? 0) * 60;
        return sets.some((set) => {
          const i0 = calls.findIndex((x) => set.has(x.c)),
            i1 = calls.findLastIndex((x) => set.has(x.c));
          if (i0 < 0 || i1 === i0 || c.fromAt(r) >= i1) return false;
          const cut = c.cutAt(r);
          if (cut >= 0 && cut <= i0) return false; // it never got there
          if (seen >= 0 && seen < i0) return false;
          // there at any time while it lasted: on a long stretch a train may have been well inside when it began
          return (
            msOf(r.date, calls[i1].arr + late) >= from && msOf(r.date, calls[i0].arr + late) <= Math.min(to, nowMs())
          );
        });
      };
    const find = (r: Run, deep = 0): Run | null => {
      // on its way there while it lasts: it waits in the queue
      if (through(r) || (!over && c.incidents.explains(r, [e]))) return r;
      const by = deep < DEEP ? c.chain.before(r) : null;
      return by && !c.cancelled(by) && find(by, deep + 1) ? by : null;
    };
    return find;
  }
}
