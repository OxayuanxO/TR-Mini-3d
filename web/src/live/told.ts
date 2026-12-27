// The notices and the news that count now, and places with many late trains that neither explains.
import { nowMs } from '../core/now.ts';
import type { App } from '../core/app.ts';
import { dateOf, msOf, shift } from '../core/clock.ts';
import type { Run } from '../core/data.ts';
import type { Alert } from '../../../shared/notice.ts';
import { HUB } from '../../../shared/config.ts';
import { jams, LATE } from '../../../shared/model/jam.ts';
import { covers } from './marks.ts';
import { byWeight, merge, type Event } from './merge.ts';
import type { LiveControl } from './control.ts';
import { MANY } from './wake.ts';

/** Many trains very late around one place; `where`: from the first of them to the last, along the line. */
export interface Jam {
  where: string[];
  runs: { run: Run; delay: number }[];
}
/** A place where the board shows trouble that nobody has spoken of yet. */
export interface Suspect {
  where: string[];
  runs: Run[];
  /** They stand still or have gone quiet; else they are only late. */ still: boolean;
}
const NONE: Event[] = [],
  TOLD = 90 * 60_000,
  OVER = 3 * 3600_000,
  SOON = 90 * 60;
/* how long a piece of news counts by itself, and one that says it is over; how far ahead trains are told of a place (seconds) */

export class Told {
  private c: LiveControl;
  private app: App;
  constructor(c: LiveControl) {
    this.c = c;
    this.app = c.app;
  }
  /** The notices and the news that count now. The same list until something in it changes. */
  current(): Event[] {
    if (!this.c.noticesOn()) return NONE;
    const n = this.c.notices!,
      key = `${n.got}|${this.c.active() ? this.app.liveState!.at : 0}|${Math.floor(nowMs() / 60_000)}`;
    if (key !== this.toldKey) {
      this.toldKey = key;
      const list = this.events(n.list),
        sig = `${n.got}|${list.map((a) => a.id + (a.gone ?? '')).join()}`;
      if (sig !== this.toldSig) {
        this.toldSig = sig;
        this.told = list;
      }
    }
    return this.told;
  }
  private toldKey = '';
  private toldSig = '';
  private told: Event[] = NONE;
  /** News of a trouble a notice has covered: when that notice goes, it is over. */ private covered = new Set<string>();
  /** Which event a notice or a piece of news belongs to. */ private ids = new Map<string, string>();
  /** Withdrawn, and trains have been running through again since: over. */ readonly over = new Set<string>();
  /** What the sources say, one entry for each event, without what no longer counts. */
  private events(all: Alert[]): Event[] {
    const now = nowMs(),
      where = (a: Alert) => this.c.incidents.where(a),
      list = merge(all, where, this.ids).map((e) => this.settle(e));
    for (const e of list) if (!e.news) for (const s of e.said) if (s.from === 'news') this.covered.add(s.id);
    const had: Set<string>[] = [];
    let broad = false;
    return list
      .sort((a, b) => (b.published ?? 0) - (a.published ?? 0))
      .filter((e) => {
        if (!e.gone) this.over.delete(e.id);
        if (!e.news) return e.impact === 'restored' ? this.stillFelt(e, now) : !e.gone || this.lingers(e, now);
        // a newer piece of news on the same place replaces it
        const at = new Set(where(e).flat());
        if (
          e.said.some((s) => this.covered.has(s.id)) ||
          (at.size ? had.some((s) => [...s].some((c) => at.has(c))) : broad)
        )
          return false;
        if (at.size) had.push(at);
        else broad = true;
        return this.newsCounts(e, at, now);
      })
      .sort(byWeight(now));
  }
  /**
   * TRA's news is not taken back when the trouble ends: that of 149 on 2026-12-16 still says "暫時不通" ten days on. So a piece of it counts for an hour and a half,
   * until the time it gives, or for as long as trains near the place are very late or cancelled.
   */
  private newsCounts(a: Event, at: Set<string>, now: number): boolean {
    const age = now - a.published!,
      marks = Object.values(this.c.notices!.cancels ?? {});
    if (a.impact === 'restored') return this.stillFelt(a, now);
    return (
      age < TOLD ||
      (a.expect !== null && now < a.expect + 30 * 60_000) ||
      (at.size
        ? (this.c.active() ? this.feltAt(at) : age < OVER) || marks.filter((m) => m.some((c) => at.has(c))).length > 1
        : age < 2 * OVER || marks.length > 4)
    );
  }
  /** Over: told of for three hours while TRA still lists it, and by whatever name for as long as many trains are late from it. */
  private stillFelt(e: Event, now: number): boolean {
    const age = now - ((e.news ? e.published : (e.since ?? e.updated ?? e.published)) ?? now);
    return (!e.gone && age < OVER) || (age < HUB.after && this.c.wake.of(e).length >= MANY);
  }
  /** Taken down without a word, but trains run through: over, though only the board shows it. */
  private settle(e: Event): Event {
    if (e.news || !e.gone || e.impact === 'restored' || !this.c.active()) return e;
    if (!this.over.has(e.id) && !this.through(e)) return e;
    this.over.add(e.id);
    const from = e.began ?? e.since;
    return {
      ...e,
      ...(from ? { began: from } : {}),
      impact: 'restored',
      passed: true,
      since: e.gone,
      expect: null,
      closed: '',
      cancelled: [],
      partial: [],
    };
  }
  /**
   * A notice taken down is not the same as a line open again: on 2026-12-26 that of a derailment went when another train broke down elsewhere. It stands until
   * trains have run through the place since, or its own end has passed, or three hours have gone by (one, when no board tells of the trains).
   */
  private lingers(e: Event, now: number): boolean {
    const since = now - e.gone!;
    if (e.end !== null && !e.openEnd && e.end < now) return false;
    return since <= (this.c.active() ? HUB.gone : OVER / 3); // `settle` has seen to those that trains run through again
  }
  private through(e: Event): boolean {
    const s = this.app.liveState!,
      today = dateOf(nowMs()),
      parts = this.c.incidents.where(e);
    if (!parts.length) return true;
    // with one track shut trains go through as well, late: only when they are not late any more is it over. Where nothing could pass, three that did are proof enough
    const felt = this.feltAt(new Set(parts.flat()));
    if (felt && e.impact !== 'blocked') return false;
    // only a station is named: the stretches on its sides stand for it, and trains through on any of them have come through the station
    const one = !e.sections.length && e.stations.length < 2 && parts[0].some((c) => parts.every((p) => p.includes(c)));
    return parts[one ? 'some' : 'every']((p) => {
      const set = new Set(p);
      let n = 0;
      for (const d of [shift(today, -1), today])
        for (const r of this.app.data.day(d)) {
          const x = s.trains[r.train.no],
            { calls } = r.train;
          if (!x?.seen || x.seen < e.gone! || !this.c.owns(r)) continue;
          const i0 = calls.findIndex((c) => set.has(c.c)),
            i1 = calls.findLastIndex((c) => set.has(c.c)),
            k = calls.findIndex((c) => c.c === x.station);
          // past the far end, and there only since the notice went
          if (i1 > i0 && (k > i1 || (k === i1 && x.status !== 0)) && msOf(d, calls[i1].arr + x.delay * 60) > e.gone!)
            n++;
        }
      return n >= (e.impact === 'blocked' && !felt ? 1 : 3);
    });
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
      .filter((a) => a.news || a.gone)
      .map((a) => this.c.incidents.wide(this.c.incidents.where(a).flat(), 5));
    const wakes = this.current().map((a) => new Set(this.c.wake.of(a).map((x) => x.run.key))),
      still = new Set(this.c.stalls().flatMap((g) => g.where));
    return this.crowds().filter(
      (j) =>
        !told.some((s) => j.where.some((c) => s.has(c))) &&
        // far from it, but late from it: unless trains stand there too, which is trouble of its own
        (j.where.some((c) => still.has(c)) ||
          !wakes.some((w) => j.runs.filter((x) => w.has(x.run.key)).length * 2 >= j.runs.length)),
    );
  }
  /** What the board shows before anyone has spoken: places with trains standing still or many of them late. */
  suspects(): Suspect[] {
    const jams = this.jams(),
      at = new Set(jams.flatMap((j) => j.where));
    return [
      ...this.c
        .stalls()
        .filter((g) => g.runs.length > 1 && !g.where.some((c) => at.has(c)))
        .map((g) => ({ where: g.where, runs: g.runs.map((x) => x.run), still: true })),
      ...jams.map((j) => ({ where: j.where, runs: j.runs.map((x) => x.run), still: false })),
    ];
  }
  /** Which way along the line a train goes at a station: 1 with the order of its stations, -1 against it, 0 not known. */
  private way(r: Run, at: Set<string>): number {
    const { calls } = r.train,
      i = calls.findIndex((c) => at.has(c.c)),
      a = calls[i],
      b = calls[i + 1] ?? calls[i - 1];
    if (!a || !b) return 0;
    for (const l of this.app.data.net.data.lines) {
      const p = l.stops.findIndex(([c]) => c === a.c),
        q = l.stops.findIndex(([c]) => c === b.c);
      if (p >= 0 && q >= 0) return Math.sign(q - p) * (calls[i + 1] ? 1 : -1);
    }
    return 0;
  }
  /** Trains due at such a place within the next hour and a half, by the timetable and what is known of their delay: `due` in seconds of the clock's day. When all that are late there go one way, only those of that way. */
  into(s: Suspect): { run: Run; due: number }[] {
    const at = new Set(s.where),
      ways = new Set(s.runs.map((r) => this.way(r, at))),
      only = !s.still && ways.size === 1 ? [...ways][0] : 0,
      here = new Set(s.runs.map((r) => r.train.no)),
      out: { run: Run; due: number }[] = [];
    for (const run of this.app.data.day(dateOf(nowMs()))) {
      const { calls } = run.train,
        i = calls.findIndex((c) => at.has(c.c));
      if (i < 0 || here.has(run.train.no) || this.c.incidents.seen(run) >= i || this.c.cancelled(run)) continue;
      const cut = this.c.cutAt(run),
        due = calls[i].arr + this.c.lateAt(run, i) - this.c.secOf(run);
      if (due < 0 || due > SOON || (cut >= 0 && cut <= i) || (only && this.way(run, at) !== only)) continue;
      out.push({ run, due: this.app.clock.sec + due });
    }
    return out.sort((x, y) => x.due - y.due);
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
    const told = this.c.noticesOn() ? this.c.notices!.list.filter((a) => !a.news && !a.gone) : NONE,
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
  forTrain(r: Run): Event[] {
    if (!this.c.noticesOn() || !this.c.today(r)) return [];
    const m = this.c.incidents.meet(r);
    return this.current().filter(
      (a) => (a.trains.includes(r.train.no) && covers(a, dateOf(nowMs()))) || m?.s.alert.id === a.id,
    );
  }
  forStation(code: string): Event[] {
    return this.current().filter(
      (a) => a.stations.includes(code) || this.c.incidents.where(a).some((p) => p.includes(code)),
    );
  }
}
