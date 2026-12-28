// What comes next, worked out anew with every board: which train is let by where, and when each comes. The rules are in shared/model/; here
// is what this page knows of every train, and the reports of the last hour and a half, which say how long one has been standing.
import type { App } from '../core/app.ts';
import { dateOf, msOf, shift } from '../core/clock.ts';
import type { Run } from '../core/data.ts';
import { nowMs } from '../core/now.ts';
import type { Course, Line } from '../../../shared/model/ahead.ts';
import type { Fleet } from '../../../shared/model/fleet.ts';
import { outlook, rooms, stands, stood, type Known1 } from '../../../shared/model/outlook.ts';
import { Log, type Ran, type Report } from '../../../shared/ran.ts';
import type { LiveControl } from './control.ts';
import type { LiveState } from './live.ts';

/** Seconds of reports that are looked at, and how far ahead a train must leave to matter now. */
const PAST = 5400,
  SOON = 7200,
  /** A report older than this has nothing to say about whether the train still stands. */ NEWS = 200;
export class Outlook {
  private c: LiveControl;
  private app: App;
  private log = new Log();
  /** The midnight it counts from, ms. */ private base = 0;
  private room: { date: string; tracks: Line['tracks'] } | null = null;
  constructor(c: LiveControl) {
    this.c = c;
    this.app = c.app;
  }
  private sec(ms: number) {
    this.base ||= msOf(dateOf(nowMs()), 0);
    return (ms - this.base) / 1000;
  }
  /** A new board. */
  heard(s: LiveState) {
    const at = this.sec(s.at);
    this.log.board(at);
    for (const [no, x] of Object.entries(s.trains)) {
      const t = this.sec(x.seen ?? s.at);
      if (at - t < PAST) this.log.add(no, { t, station: x.station, status: x.status, delay: x.delay });
    }
    this.log.since(at - PAST);
  }
  /** What the service took down in the hours before this page was opened. */
  older(ran: Ran) {
    const old = new Log();
    old.hours(ran.hours, this.sec(msOf(ran.day, 0)));
    this.log.before(old);
  }
  private of(r: Run): Report[] | undefined {
    return this.c.owns(r) ? this.log.by.get(r.train.no) : undefined;
  }
  /** Whether the board has it standing now with a growing delay, for two minutes or more. */
  stands(r: Run): boolean {
    const l = this.of(r),
      s = this.app.liveState;
    return !!l && !!s && stands(l, this.sec(s.at));
  }
  /** Seconds it has been standing so, 0 if it goes on. */
  stood(r: Run): number {
    const l = this.of(r),
      s = this.app.liveState;
    return l?.length && s && this.sec(s.at) - l.at(-1)!.t < NEWS ? stood(l) : 0;
  }
  private tracks(date: string): Line['tracks'] {
    if (this.room?.date !== date) {
      const { data } = this.app,
        runs = data.day(date);
      this.room = {
        date,
        tracks: rooms(
          data.yards,
          runs.map((r) => r.train),
          data.planned(date),
        ),
      };
    }
    return this.room.tracks;
  }
  /** Runs every train ahead from where the newest board has it, and tells the drawn ones. */
  work(fleet: Fleet<Run>) {
    const { c, app } = this,
      { data, liveState: s } = app,
      today = dateOf(nowMs());
    if (!s || !data.has(today)) return;
    const now = this.sec(s.at),
      all: Known1[] = [];
    for (const date of [shift(today, -1), today]) {
      const add = this.sec(msOf(date, 0));
      for (const r of data.day(date)) {
        const { start, end } = r.train,
          sec = now - add,
          fact = fleet.fact(r);
        if (sec < start - SOON || (fact ? fact.t >= end : sec > start + 120) || data.skip?.(r)) continue;
        const cut = c.cutAt(r),
          m = c.noticesOn() ? c.incidents.meet(r) : null;
        if (!fact && c.fromAt(r) > 0) continue; // where it begins today it has yet to get to
        all.push({
          key: r.key,
          train: r.train,
          add,
          known: fact ?? { t: start, late: c.later(r)?.late ?? 0, seen: -Infinity },
          gain: fleet.gain(r),
          free: !m,
          stuck: c.held(r) || c.silent(r) > 0,
          last: Math.min(cut > 0 ? cut - 1 : Infinity, m?.s.blocked ? m.i0 : Infinity, r.train.calls.length - 1),
        });
      }
    }
    fleet.foresee(
      outlook(
        data.net,
        all,
        this.log,
        { tracks: this.tracks(today), single: (t) => fleet.traffic!.way(t), habits: data.habits },
        now,
      ),
    );
    this.order(fleet);
  }
  /** Who goes first over the only track, by the same reckoning. */
  order(fleet: Fleet<Run>) {
    fleet.traffic!.order((r, p, add) => {
      const course: Course | undefined = fleet.course(r as Run),
        i = p.gate >= 0 ? p.gate : r.train.calls.findLastIndex((x) => x.m <= p.stop);
      return course && i >= course.from ? p.hold + fleet.lateOn(r as Run, i, true) + add : undefined;
    });
  }
}
