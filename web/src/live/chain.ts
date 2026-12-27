// Trains that have not left yet and will leave late, because the cars they need are still under way on a late train. Only where the depots' published duties say which
// cars those are: where the site has to guess, TRA sent others in the cases seen (191 and 172 on 2026-12-27).
import { nowMs } from '../core/now.ts';
import { dateOf } from '../core/clock.ts';
import type { Run } from '../core/data.ts';
import { leaves } from '../../../shared/model/chain.ts';
import type { LiveControl } from './control.ts';

/** Seconds ahead that are worth guessing at, and how many trains in a row: later on there is time to put things right. */
const AHEAD = 3 * 3600,
  /** The board reports a late train at once: this long after it should have left, either it is at its end already or it did not wait. */ PAST =
    20 * 60,
  DEEP = 1;
export interface Later {
  /** Seconds. */ late: number;
  /** The train that brings the cars. */ by: Run;
}
export class Chain {
  private c: LiveControl;
  private key = '';
  private at = 0;
  private day = '';
  private list = new Map<string, Later | null>();
  constructor(c: LiveControl) {
    this.c = c;
  }
  /** The train before it with the same cars, if the duties say so. */
  before(r: Run): Run | null {
    const m = this.c.app.data.mate(r, -1);
    return m?.sure ? m.run : null;
  }
  /** How late it is likely to leave; null once the board reports it, and when nothing points to it. An estimate. */
  later(r: Run, deep = 0): Later | null {
    this.look();
    if (r.date !== this.day) return null;
    const had = this.list.get(r.key);
    if (had !== undefined) return had;
    this.list.set(r.key, null);
    const got = this.work(r, deep);
    this.list.set(r.key, got);
    return got;
  }
  /** Asked for every train in every picture: twice a second is enough to see whether something is new. */
  private look() {
    const now = nowMs(),
      { c } = this,
      s = c.app.liveState;
    if (!s || !c.app.clock.live) {
      this.day = '';
      this.at = 0;
      return;
    }
    if (now - this.at < 500 && now >= this.at) return;
    this.at = now;
    this.day = c.level() === 'off' ? '' : dateOf(now);
    const key = `${s.at}|${c.notices?.got ?? 0}|${this.day}`;
    if (key === this.key) return;
    this.key = key;
    this.list.clear();
  }
  private work(r: Run, deep: number): Later | null {
    const { c } = this;
    if (deep > DEEP || r.train.start - c.secOf(r) > AHEAD || c.reported(r) || c.cancelled(r) || c.fromAt(r) > 0)
      return null;
    const by = this.before(r);
    if (!by || c.cancelled(by) || c.cutAt(by) >= 0) return null; // those cars do not get there: which others go, nobody has said
    const { end } = by.train,
      had = c.knows(by) ? c.lateAt(by, by.train.calls.length - 1) : (this.later(by, deep + 1)?.late ?? 0),
      late = leaves(end, had, r.train.calls[0].dep);
    return late && c.secOf(r) < r.train.start + late + PAST ? { late, by } : null;
  }
}
