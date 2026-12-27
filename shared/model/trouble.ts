// Where trains are losing time at the moment: there a late one does not make any up. Seen from the board alone, before any notice. How many trains are
// late says nothing about it: hours after the line was open again on 2026-12-27 a third of all still were, and by then they were gaining.
import { LASTS, Slips, type Slip } from '../slips.ts';
import type { Net } from './engine.ts';

/** How many others have to lose time, and how near (stations). */
const OTHERS = 2,
  NEAR = 3;
/** Whether a train of this number would lose time at this station. */
export type Rough = (no: string, station: string) => boolean;
export class Trouble {
  private net: Net;
  /** What this page has seen itself, and what the service says it has. */
  private own = new Slips();
  private told: Slip[] = [];
  private around = new Map<string, Set<string>>();
  constructor(net: Net) {
    this.net = net;
  }
  /** A report of a train, in the order they come; `t` in seconds, any clock as long as it is the same one. */
  add(no: string, station: string, delay: number, t: number) {
    this.own.add(no, station, delay, t);
  }
  hear(told: Slip[]) {
    this.told = told;
  }
  /** Where it is rough going at `t`: around a station where two trains or more, not counting the one asked about, lost time in the last twenty minutes. null: nowhere. */
  rough(t: number): Rough | null {
    const by = new Map<string, Set<string>>();
    this.own.save(t);
    for (const [no, station, at] of [...this.own.lost, ...this.told])
      if (t - at <= LASTS && at <= t)
        for (const c of this.wide(station)) (by.get(c) ?? by.set(c, new Set()).get(c)!).add(no);
    for (const [c, l] of by) if (l.size < OTHERS) by.delete(c);
    return by.size
      ? (no, station) => {
          const l = by.get(station);
          return !!l && l.size - Number(l.has(no)) >= OTHERS;
        }
      : null;
  }
  private wide(c: string): Set<string> {
    let s = this.around.get(c);
    if (!s) {
      s = new Set([c]);
      let edge = [c];
      for (let n = 0; n < NEAR; n++) {
        edge = edge.flatMap((x) => this.net.neighbours(x)).filter((x) => !s!.has(x));
        for (const x of edge) s.add(x);
      }
      this.around.set(c, s);
    }
    return s;
  }
}
