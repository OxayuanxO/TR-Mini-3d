// Whether trains are losing time around a place: then a late one does not make any up there. Seen from the board alone, before any notice.
import type { Net } from './engine.ts';

/** Minutes a train loses to count; how many others have to, how near (stations), and for how long it is remembered (seconds). */
const LOST = 3,
  OTHERS = 2,
  NEAR = 3,
  LASTS = 1200,
  /** So many of all trains this many minutes late: trouble on the whole line, nobody makes up time. */ SHARE = 0.2,
  LATE = 5;
export class Trouble {
  private net: Net;
  private lost: { no: string; station: string; t: number }[] = [];
  private last = new Map<string, { t: number; delay: number }>();
  private now = new Map<string, { t: number; delay: number }>();
  private around = new Map<string, Set<string>>();
  constructor(net: Net) {
    this.net = net;
  }
  /** A report of a train, in the order they come; `t` in seconds, any clock as long as it is the same one. */
  add(no: string, station: string, delay: number, t: number) {
    this.now.set(no, { t, delay });
    const was = this.last.get(no);
    if (was && t < was.t) return;
    if (was && t - was.t <= LASTS && delay - was.delay >= LOST) this.lost.push({ no, station, t });
    if (!was || delay < was.delay || t - was.t > LASTS || delay - was.delay >= LOST) this.last.set(no, { t, delay });
    if (this.lost.length > 400) this.lost.splice(0, 200);
  }
  /** Trains near this station that lost time in the last twenty minutes, not counting `no` itself. */
  at(station: string, t: number, no = ''): number {
    const near = this.wide(station),
      out = new Set<string>();
    for (const x of this.lost) if (t - x.t <= LASTS && x.t <= t && x.no !== no && near.has(x.station)) out.add(x.no);
    return out.size;
  }
  /** Part of the trains reported in the last twenty minutes that are late. */
  share(t: number): number {
    let n = 0,
      late = 0;
    for (const x of this.now.values())
      if (t - x.t <= LASTS && x.t <= t) {
        n++;
        if (x.delay >= LATE) late++;
      }
    return n > 20 ? late / n : 0;
  }
  calm(station: string, t: number, no = ''): boolean {
    return this.at(station, t, no) < OTHERS && this.share(t) < SHARE;
  }
  clear() {
    this.lost = [];
    this.last.clear();
    this.now.clear();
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
