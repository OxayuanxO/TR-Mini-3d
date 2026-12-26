// The notices and the news that count now, and places with many late trains that neither explains.
import { nowMs } from '../core/now.ts';
import type { App } from '../core/app.ts';
import { dateOf, shift } from '../core/clock.ts';
import type { Run } from '../core/data.ts';
import type { Alert } from '../../../shared/tdx.ts';
import { jams, LATE } from '../../../shared/model/jam.ts';
import { covers } from './marks.ts';
import type { LiveControl } from './control.ts';

/** Many trains very late around one place; `where`: from the first of them to the last, along the line. */
export interface Jam {
  where: string[];
  runs: { run: Run; delay: number }[];
}
const NONE: Alert[] = [],
  TOLD = 90 * 60_000,
  OVER = 3 * 3600_000;
/* how long a piece of news counts by itself, and one that says it is over */

export class Told {
  private c: LiveControl;
  private app: App;
  constructor(c: LiveControl) {
    this.c = c;
    this.app = c.app;
  }
  /** The notices and the news that count now. The same list until something in it changes. */
  current(): Alert[] {
    if (!this.c.noticesOn()) return NONE;
    const n = this.c.notices!,
      key = `${n.got}|${this.c.active() ? this.app.liveState!.at : 0}|${Math.floor(nowMs() / 60_000)}`;
    if (key !== this.toldKey) {
      this.toldKey = key;
      const list = this.newsNow(n.list),
        sig = `${n.got}|${list.map((a) => a.id).join()}`;
      if (sig !== this.toldSig) {
        this.toldSig = sig;
        this.told = list;
      }
    }
    return this.told;
  }
  private toldKey = '';
  private toldSig = '';
  private told: Alert[] = NONE;
  /** News of a trouble a notice has covered: when that notice goes, it is over. */ private covered = new Set<string>();
  /**
   * TRA's news is not taken back when the trouble ends: that of 149 on 2026-12-16 still says "暫時不通" ten days on. So a piece of it counts for an hour and a half,
   * until the time it gives, or for as long as trains near the place are very late or cancelled. A newer piece on the same place replaces it, and a notice there takes its place.
   */
  private newsNow(all: Alert[]): Alert[] {
    if (!all.some((a) => a.news)) return all;
    const out = all.filter((a) => !a.news),
      now = nowMs(),
      had: Set<string>[] = [];
    let broad = false;
    for (const a of all)
      if (a.news) {
        const at = new Set(this.c.incidents.where(a).flat()),
          on = (c: string) => at.has(c),
          i = out.findIndex((o) => !o.news && this.c.incidents.where(o).flat().some(on));
        if (i >= 0) {
          this.covered.add(a.id);
          out[i] = { ...out[i], also: [...(out[i].also ?? []), { title: a.title, url: a.url }] };
          continue;
        }
        if (this.covered.has(a.id) || (at.size ? had.some((s) => [...s].some(on)) : broad)) continue;
        if (at.size) had.push(at);
        else broad = true;
        const age = now - a.published!,
          marks = Object.values(this.c.notices!.cancels ?? {});
        if (
          a.impact === 'restored'
            ? age < OVER
            : age < TOLD ||
              (a.expect !== null && now < a.expect + 30 * 60_000) ||
              (at.size
                ? (this.c.active() ? this.feltAt(at) : age < OVER) || marks.filter((m) => m.some(on)).length > 1
                : age < 2 * OVER || marks.length > 4)
        )
          out.push(a);
      }
    return out;
  }
  private feltAt(at: Set<string>) {
    const near = this.c.incidents.wide(at, 5);
    return this.crowds().some((j) => j.where.some((c) => near.has(c)));
  }
  /** Trains very late around the place of a piece of news. */
  lateNear(a: Alert): Jam | null {
    const near = this.c.incidents.wide(this.c.incidents.where(a).flat(), 5);
    return this.crowds().find((j) => j.where.some((c) => near.has(c))) ?? null;
  }
  /** Places with many trains very late that neither a notice nor the news accounts for. */
  jams(): Jam[] {
    const told = this.current()
      .filter((a) => a.news)
      .map((a) => this.c.incidents.wide(this.c.incidents.where(a).flat(), 5));
    return this.crowds().filter((j) => !told.some((s) => j.where.some((c) => s.has(c))));
  }
  private crowdKey = '';
  private crowdList: Jam[] = [];
  /** The same without the news: what the board shows and no notice explains. */
  crowds(): Jam[] {
    if (!this.c.active()) return [];
    const { app } = this,
      s = app.liveState!,
      key = `${s.at}|${this.c.notices?.got ?? ''}`;
    if (key === this.crowdKey) return this.crowdList;
    this.crowdKey = key;
    const told = this.c.noticesOn() ? this.c.notices!.list.filter((a) => !a.news) : NONE,
      was = new Set(this.crowdList.flatMap((j) => j.where)),
      { lines } = app.data.net.data,
      today = dateOf(nowMs()),
      late: { run: Run; delay: number; line: number; k: number; c: string }[] = [];
    for (const d of [shift(today, -1), today])
      for (const run of app.data.day(d)) {
        const x = s.trains[run.train.no];
        if (
          !x ||
          x.delay < LATE ||
          !this.c.owns(run) ||
          (x.seen && s.at - x.seen > 20 * 60_000) ||
          this.c.marks.cancelled(run) ||
          this.c.incidents.explains(run, told) ||
          late.some((l) => l.run.train.no === run.train.no)
        )
          continue;
        const line = lines.findIndex((l) => l.stops.some(([c]) => c === x.station));
        if (line >= 0)
          late.push({
            run,
            delay: x.delay,
            line,
            k: lines[line].stops.findIndex(([c]) => c === x.station),
            c: x.station,
          });
      }
    return (this.crowdList = jams(late, (x) => was.has(x.c)).map((g) => ({
      where: lines[g[0].line].stops.slice(g[0].k, g.at(-1)!.k + 1).map(([c]) => c),
      runs: g.map(({ run, delay }) => ({ run, delay })).sort((a, b) => b.delay - a.delay),
    })));
  }
  forTrain(r: Run): Alert[] {
    if (!this.c.noticesOn() || !this.c.today(r)) return [];
    const m = this.c.incidents.meet(r);
    return this.current().filter(
      (a) => (a.trains.includes(r.train.no) && covers(a, dateOf(nowMs()))) || m?.s.alert.id === a.id,
    );
  }
  forStation(code: string): Alert[] {
    return this.current().filter(
      (a) => a.stations.includes(code) || this.c.incidents.where(a).some((p) => p.includes(code)),
    );
  }
}
