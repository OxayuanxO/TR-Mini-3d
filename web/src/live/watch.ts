// What the board shows without saying it: trains that have gone quiet, that stand still, and several of them near one another.
import { nowMs } from '../core/now.ts';
import type { App } from '../core/app.ts';
import { dateOf, msOf, shift } from '../core/clock.ts';
import type { Run } from '../core/data.ts';
import { REPORTING } from '../../../shared/model/board.ts';
import type { LiveState } from './live.ts';
import type { LiveControl } from './control.ts';

/** A train that stands is updated every minute; one whose report is older than this has gone on. 288 and 142 had left 竹南 for five minutes and were still said to stand there. */
const MOVED = 180_000;
const LOST = 20,
  LOST_TOGETHER = 10,
  WAIT = 14;
/* The board skips trains that run on time for up to 12 minutes past their next station (measured 2026-12-20), so one train alone needs more; where others stand still too, ten will do. WAIT: from here on it is drawn waiting; sooner, and trains running to time would be stopped for nothing (117 of 2026-12-20: 13 minutes). */
/** Trains the board shows standing still near one another, with no notice about them yet. */
export interface Stall {
  where: string[];
  runs: { run: Run; min: number; silent: boolean }[];
}

export class Watch {
  private c: LiveControl;
  private app: App;
  constructor(c: LiveControl) {
    this.c = c;
    this.app = c.app;
  }
  /** Stations the board has reported a train at this session. */
  private tracked = new Set<string>();
  private still = new Map<string, number>();
  private stuck = new Set<string>();
  clear() {
    this.tracked.clear();
    this.still.clear();
    this.stuck.clear();
  }
  /** Whether the board reports trains at this station. */
  follows(code: string): boolean {
    return REPORTING.has(code) || this.tracked.has(code);
  }
  /** The next station after call `i` where the board would report this train, or -1. */
  private nextReport(r: Run, i: number) {
    return r.train.calls.findIndex((c, k) => k > i && k < r.train.calls.length - 1 && this.follows(c.c));
  }
  private quietFor(r: Run, overdue: number): number {
    if (!this.c.active() || !this.c.owns(r) || this.c.marks.cutShort(r) > 0) return 0; // cancelled on the way: that is why it is quiet
    const s = this.app.liveState!,
      x = s.trains[r.train.no],
      m = x?.seen ? (s.at - x.seen) / 60_000 : 0;
    if (m < 10 || m > 360) return 0;
    // the board stops following some trains a few stations short of their end (七堵 for 基隆): those have arrived
    const { calls } = r.train,
      i = calls.findIndex((c) => c.c === x.station);
    if (i < 0 || i === calls.length - 1 || calls.length - 1 - i <= 2 || calls.at(-1)!.arr - calls[i].dep <= 15 * 60)
      return 0;
    // many stations never report a train, 基隆 to 七堵 among them, and nor do most branch lines: what counts is the next one that does
    const next = calls[this.nextReport(r, i)];
    if (!next) return 0;
    // silent is not enough: an express on a long run can go quiet too. It must be well overdue at the next station.
    return s.at - (msOf(r.date, next.arr) + x.delay * 60_000) >= overdue * 60_000 ? Math.floor(m) : 0;
  }
  /**
   * Minutes since TRA's board last updated this train while it goes on updating the others (it updates stopped trains every
   * minute too), 0 if it is not silent. A silent train has stopped somewhere it cannot report from; why, the board does not say.
   */
  silent(r: Run): number {
    return (
      this.quietFor(r, LOST) ||
      (this.stalls().some((g) => g.runs.some((x) => x.run.key === r.key)) ? this.quietFor(r, LOST_TOGETHER) : 0)
    );
  }
  /** No report for a while, not long enough to call it lost: minutes, 0 if there is news. It is drawn waiting, so that it need not be put back if it turns out to have stopped. */
  unsure(r: Run): number {
    return this.quietFor(r, WAIT);
  }
  /**
   * Trouble the board shows before any notice does: trains standing still for five minutes or more and at least ten minutes late,
   * or silent and overdue, grouped by where they stand (within three stations on a line). A group counts if it has two trains, or one
   * long silent. Trains the boards cancel are not standing still: they are listed as cancelled. Trains a current notice already accounts for are left out. Facts from TRA's board; the grouping is ours.
   */
  stalls(): Stall[] {
    if (!this.c.active()) return [];
    const key = `${this.app.liveState!.at}|${this.c.notices?.got ?? ''}`;
    if (key !== this.stallKey) {
      this.stallKey = key;
      this.stallList = this.findStalls();
    }
    return this.stallList;
  }
  private stallKey = '';
  private stallList: Stall[] = [];
  private findStalls(): Stall[] {
    const { app } = this,
      s = app.liveState!,
      lines = app.data.net.data.lines,
      today = dateOf(nowMs()),
      found: { run: Run; min: number; silent: boolean; line: number; k: number; c: string }[] = [];
    for (const d of [shift(today, -1), today])
      for (const run of app.data.day(d)) {
        const x = s.trains[run.train.no];
        if (
          !x ||
          !this.c.owns(run) ||
          this.c.marks.cutAt(run) >= 0 ||
          this.c.marks.cancelled(run) ||
          this.c.marks.parts(run) ||
          this.c.incidents.explains(run, this.c.told.current())
        )
          continue; // what the boards cancel is listed as cancelled, not as standing still
        const quiet = this.quietFor(run, LOST_TOGETHER),
          still = this.stillFor(run);
        if (!(quiet || (still >= 5 && x.delay >= 10)) || (quiet && run.train.calls.at(-1)!.c === x.station)) continue;
        const line = lines.findIndex((l) => l.stops.some(([c]) => c === x.station)),
          k = line < 0 ? -1 : lines[line].stops.findIndex(([c]) => c === x.station);
        if (!found.some((f) => f.run.train.no === run.train.no))
          found.push({ run, min: quiet || still, silent: !!quiet, line, k, c: x.station });
      }
    found.sort((a, b) => a.line - b.line || a.k - b.k);
    const groups: (typeof found)[] = [];
    for (const f of found) {
      const g = groups.at(-1),
        last = g?.at(-1);
      if (g && last && f.line >= 0 && last.line === f.line && f.k - last.k <= 3) g.push(f);
      else groups.push([f]);
    }
    return groups
      .filter((g) => g.length >= 2 || g.some((f) => f.silent && this.quietFor(f.run, LOST) > 0))
      .map((g) => ({
        where: [...new Set(g.map((f) => f.c))],
        runs: g.map(({ run, min, silent }) => ({ run, min, silent })),
      }));
  }
  /** Minutes the board has shown this train standing at one place with its delay growing; 0 if it is moving, or has not been updated any more. */
  stillFor(r: Run): number {
    if (!this.c.active() || !this.c.owns(r)) return 0;
    const { at, trains } = this.app.liveState!,
      { seen } = trains[r.train.no],
      from = this.still.get(r.train.no);
    return from === undefined || (seen && at - seen > MOVED)
      ? 0
      : Math.floor((Math.min(at, seen ?? at) - from) / 60_000);
  }
  /** Trains the board has kept at the same station with a growing delay for two minutes or more. One more minute of delay alone is only a slow run. */
  stuckNow(r: Run) {
    return this.c.active() && this.c.owns(r) && this.stuck.has(r.train.no) && this.stillFor(r) >= 2;
  }
  /** Called with each new board: compares it with the one before. */
  compare(prev: LiveState | null, next: LiveState) {
    for (const x of Object.values(next.trains)) this.tracked.add(x.station);
    if (!prev || prev.at === next.at) return;
    this.stuck = new Set(
      Object.entries(next.trains).flatMap(([no, x]) => {
        const o = prev.trains[no];
        return o && o.station === x.station && x.delay > o.delay ? [no] : [];
      }),
    );
    // how long each has stood still: kept while it stays at the same place with a delay that does not shrink
    for (const [no, x] of Object.entries(next.trains)) {
      const o = prev.trains[no];
      if (!o || o.station !== x.station || x.delay < o.delay || (x.delay === o.delay && !this.still.has(no)))
        this.still.delete(no);
      else if (this.stuck.has(no) && !this.still.has(no)) this.still.set(no, prev.at);
    }
    for (const no of this.still.keys()) if (!next.trains[no]) this.still.delete(no);
  }
  /** "臺鐵看板 06:05 回報它離開嘉義後就沒有再更新", or '' while it is still being reported. */
  lastSeen(r: Run): string {
    const s = this.app.liveState,
      x = this.c.reported(r) ? s!.trains[r.train.no] : null;
    if (!x?.seen || s!.at - x.seen < LOST_TOGETHER * 60_000) return '';
    return `臺鐵看板 ${this.reportText(r)}後就沒有再更新`;
  }
  private reportText(r: Run) {
    const x = this.app.liveState!.trains[r.train.no],
      name = this.app.name(x.station);
    return `${new Date(x.seen! + 288e5).toISOString().slice(11, 16)} 回報它${x.status === 2 ? `離開${name}` : x.status === 1 ? `停在${name}` : `正進入${name}`}`;
  }
  /** "臺鐵看板 23:02 回報它離開隆田後，已 68 分鐘沒有更新", or ''. */
  silentText(r: Run): string {
    const m = this.silent(r);
    if (!m) return '';
    return `臺鐵看板 ${this.reportText(r)}後，已 ${m} 分鐘沒有更新`;
  }
  /** A silent train waits where it was last seen: at that station, or a minute out of it if it had left. Not at its last stop. */
  frozen(r: Run, sec: number, live: number) {
    const cut = this.c.marks.cutShort(r);
    if (cut > 0) return this.c.reported(r) ? Math.max(0, sec - live - this.c.marks.cutLimit(r, cut)) : 0;
    if (!this.silent(r)) return 0;
    const x = this.app.liveState!.trains[r.train.no],
      { calls } = r.train,
      i = calls.findIndex((c) => c.c === x.station);
    if (i < 0 || i >= calls.length - 1) return 0;
    const limit = x.status === 2 ? Math.min(calls[i].dep + 60, calls[i + 1].arr - 30) : calls[i].dep;
    return Math.max(0, sec - live - limit);
  }
  pause(r: Run, sec: number, live: number) {
    if (!this.c.active() || !this.c.owns(r)) return 0;
    const { calls } = r.train,
      i = calls.findIndex((c) => c.c === this.app.liveState!.trains[r.train.no].station),
      k = i < 0 ? -1 : this.nextReport(r, i);
    if (k < 0) return 0;
    // on a stretch with trouble trains wait for each other: it does not reach the far end before the board says so (2 on 2026-12-25 took 18 minutes from 銅鑼 to 苗栗)
    if (this.c.noticesOn() && this.c.incidents.crossing(r, i, k)) return Math.max(0, sec - live - calls[k].arr + 30);
    return this.unsure(r) ? Math.max(0, sec - live - calls[k].arr - WAIT * 60) : 0;
  }
}
