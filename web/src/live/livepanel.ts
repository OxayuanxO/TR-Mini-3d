// Turns a live source on and off, decides when to ask it, applies delays, platforms and notices, and holds the settings panel.
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import { dateOf, msOf, shift } from '../core/clock.ts';
import type { Run } from '../core/data.ts';
import { getJson } from '../core/http.ts';
import {
  BrowserLive,
  NoLive,
  saveKey,
  savedKey,
  ServerLive,
  usageText,
  type LiveOptions,
  type LiveState,
  type Notices,
} from './live.ts';
import { dayNow, keepNewer, TdxError, usual, type Alert, type History } from '../../../shared/tdx.ts';
import { cutFrom, doubtful, lastStop, startFrom } from '../../../shared/model/cancel.ts';
import { REPORTING } from '../../../shared/model/board.ts';
import { jams, LATE } from '../../../shared/model/jam.ts';
import { locate } from '../../../shared/model/engine.ts';
import { download } from '../ui/correct.ts';
import { welcome } from '../ui/welcome.ts';
import { Incidents, pair } from './incident.ts';
import { step, type Step } from '../../../shared/model/pace.ts';

const FRESH = 5 * 60_000; // older than this, live data no longer moves trains; longer while it is asked for less often, or every late train would run back to its timetable between two answers
/** A train that stands is updated every minute; one whose report is older than this has gone on. 288 and 142 had left 竹南 for five minutes and were still said to stand there. */
const MOVED = 180_000;
const LOST = 20,
  LOST_TOGETHER = 10,
  WAIT = 14; //  minutes overdue without a report. The board skips trains that run on time for up to 12 minutes past their next station (measured 2026-12-20), so one train alone needs more; where others stand still too, ten will do. WAIT: from here on it is drawn waiting; sooner, and trains running to time would be stopped for nothing (117 of 2026-12-20: 13 minutes).
const FADE = 350; // ms to fade a train out of a wrong place, and as long to fade it in where it belongs
const LEAVE = 30; // minutes a train cancelled on the way stays drawn where TRA last saw it: an accident looks the same until a notice comes
const NOTICE_FRESH = 20 * 60_000,
  NOTICE_EVERY = 5 * 60_000,
  NOTICE_URGENT = 2 * 60_000,
  IDLE = 10 * 60_000;
/** Notices name trains by number, which repeat daily: a notice speaks for the service dates it covers, today if it gives none. */
const covers = (a: Alert, date: string) => {
  const from = a.start === null ? dayNow() : dayNow(a.start),
    to = a.end === null ? (a.start === null ? dayNow() : from) : dayNow(a.end);
  const d = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}`;
  return d >= from && d <= to;
};

/** Trains the board shows standing still near one another, with no notice about them yet. */
export interface Stall {
  where: string[];
  runs: { run: Run; min: number; silent: boolean }[];
}

/** Many trains very late around one place; `where`: from the first of them to the last, along the line. */
export interface Jam {
  where: string[];
  runs: { run: Run; delay: number }[];
}
const NONE: Alert[] = [],
  TOLD = 90 * 60_000,
  OVER = 3 * 3600_000; // how long a piece of news counts by itself, and one that says it is over

export class LiveControl {
  private app: App;
  private serverReady = false;
  private history: History | null = null;
  private error = '';
  private last = 0;
  notices: Notices | null = null;
  noticeError = '';
  private lastBoard = 0;
  private lastNotice = 0;
  private retryBoard = 0;
  private retryNotice = 0;
  private busyBoard = false;
  private busyNotice = false;
  private lastCheck = 0;
  private stopped = false;
  private lastInput = Date.now();
  onchange: () => void = () => undefined;
  /** Closed or disrupted stretches of line and the trains that run into them. */
  incidents: Incidents;
  constructor(app: App) {
    this.app = app;
    this.incidents = new Incidents(app);
    // Order of trust after hand corrections: live board, then what was seen before.
    app.data.hinter = (t, i) => {
      const c = t.calls[i],
        y = app.data.yards[c.c],
        key = `${c.c}|${t.no}`,
        live = this.active() ? app.liveState!.platforms[key] : undefined,
        past = live ? null : usual(this.history, key),
        p = live ?? past;
      if (!p || !y) return null;
      const tracks = y.t.flatMap((x, k) =>
        x.slice(1).some((r) => r.split('、').some((n) => n === p || (/^\d+$/.test(p) && n.replace(/[A-Z]$/, '') === p)))
          ? [k]
          : [],
      );
      return tracks.length ? { tracks, src: live ? 'live' : 'history', weight: live ? 50000 : 8000 } : null;
    };
    app.data.learned = () => !!this.history && Object.keys(this.history.items ?? {}).length > 0;
    app.data.livePlatform = (run, i) =>
      this.active() && this.today(run)
        ? (app.liveState!.platforms[`${run.train.calls[i].c}|${run.train.no}`] ?? null)
        : null;
    app.data.skip = (run) => this.cancelled(run) || this.ended(run) || this.early(run);
    app.data.turned = () => this.incidents.turned();
    app.data.keeps = (calls) =>
      this.current().some((a) => a.cause.some((c) => app.data.find(dateOf(Date.now()), c.no)?.train.calls === calls));
    app.data.dim = (run) => this.held(run);
    app.data.rate = (run) => this.rateOf(run);
    app.data.solid = (run) => this.solid(run);
    for (const e of ['pointerdown', 'keydown', 'wheel', 'touchstart'])
      addEventListener(
        e,
        () => {
          this.lastInput = Date.now();
        },
        { passive: true, capture: true },
      );
  }
  private dayAt = 0;
  private day = '';
  private dayBefore = '';
  /**
   * Whether live data by train number speaks for this run: today's, or yesterday's if it ran past midnight by the timetable or,
   * running late, the board still reports it (a train due in at 23:56 and fifty minutes late is still out there).
   */
  today(r: Run) {
    const ms = Date.now();
    if (ms - this.dayAt > 500 || ms < this.dayAt) {
      this.dayAt = ms;
      this.day = dateOf(ms);
      this.dayBefore = shift(this.day, -1);
    } // asked for every train of the day in every picture
    if (r.date === this.day) return true;
    return r.date === this.dayBefore && (r.train.end > 86400 || this.owns(r));
  }
  /**
   * Whether the board's record for this number is this run's and not the same number's run of another day: its time at the
   * reported station, plus the delay, is within three hours of the report. A stuck train keeps last night's record past midnight.
   */
  owns(r: Run): boolean {
    const s = this.app.liveState,
      x = s?.trains[r.train.no];
    if (!s || !x) return false;
    const now = dateOf(Date.now());
    if (r.date !== now && r.date !== shift(now, -1)) return false;
    const c = r.train.calls.find((k) => k.c === x.station);
    if (!c) return r.date === now || r.train.end > 86400;
    return Math.abs(msOf(r.date, c.dep) + x.delay * 60_000 - (x.seen ?? s.at)) < 3 * 3600e3;
  }
  /** Delays only make sense when the clock shows the present. */
  active() {
    const { liveState: s, clock } = this.app;
    return !!s && clock.live && Date.now() - s.got < this.fresh;
  }
  /** How long a board and a notice list stay good: past the next time they are asked for, however slow that is. */
  private fresh = FRESH;
  private noticeFresh = NOTICE_FRESH;
  /** Notices too: looking back at another time, nothing is struck out. */
  noticesOn() {
    return !!this.notices && this.app.clock.live && Date.now() - this.notices.got < this.noticeFresh;
  }
  /** The notices and the news that count now. The same list until something in it changes. */
  current(): Alert[] {
    if (!this.noticesOn()) return NONE;
    const n = this.notices!,
      key = `${n.got}|${this.active() ? this.app.liveState!.at : 0}|${Math.floor(Date.now() / 60_000)}`;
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
      now = Date.now(),
      had: Set<string>[] = [];
    let broad = false;
    for (const a of all)
      if (a.news) {
        const at = new Set(this.incidents.where(a).flat()),
          on = (c: string) => at.has(c),
          i = out.findIndex((o) => !o.news && this.incidents.where(o).flat().some(on));
        if (i >= 0) {
          this.covered.add(a.id);
          out[i] = { ...out[i], also: [...(out[i].also ?? []), { title: a.title, url: a.url }] };
          continue;
        }
        if (this.covered.has(a.id) || (at.size ? had.some((s) => [...s].some(on)) : broad)) continue;
        if (at.size) had.push(at);
        else broad = true;
        const age = now - a.published!,
          marks = Object.values(this.notices!.cancels ?? {});
        if (
          a.impact === 'restored'
            ? age < OVER
            : age < TOLD ||
              (a.expect !== null && now < a.expect + 30 * 60_000) ||
              (at.size
                ? (this.active() ? this.feltAt(at) : age < OVER) || marks.filter((m) => m.some(on)).length > 1
                : age < 2 * OVER || marks.length > 4)
        )
          out.push(a);
      }
    return out;
  }
  private feltAt(at: Set<string>) {
    const near = this.incidents.wide(at, 5);
    return this.crowds().some((j) => j.where.some((c) => near.has(c)));
  }
  /** Trains very late around the place of a piece of news. */
  lateNear(a: Alert): Jam | null {
    const near = this.incidents.wide(this.incidents.where(a).flat(), 5);
    return this.crowds().find((j) => j.where.some((c) => near.has(c))) ?? null;
  }
  /** Places with many trains very late that neither a notice nor the news accounts for. */
  jams(): Jam[] {
    const told = this.current()
      .filter((a) => a.news)
      .map((a) => this.incidents.wide(this.incidents.where(a).flat(), 5));
    return this.crowds().filter((j) => !told.some((s) => j.where.some((c) => s.has(c))));
  }
  private crowdKey = '';
  private crowdList: Jam[] = [];
  /** The same without the news: what the board shows and no notice explains. */
  private crowds(): Jam[] {
    if (!this.active()) return [];
    const { app } = this,
      s = app.liveState!,
      key = `${s.at}|${this.notices?.got ?? ''}`;
    if (key === this.crowdKey) return this.crowdList;
    this.crowdKey = key;
    const told = this.noticesOn() ? this.notices!.list.filter((a) => !a.news) : NONE,
      was = new Set(this.crowdList.flatMap((j) => j.where)),
      { lines } = app.data.net.data,
      today = dateOf(Date.now()),
      late: { run: Run; delay: number; line: number; k: number; c: string }[] = [];
    for (const d of [shift(today, -1), today])
      for (const run of app.data.day(d)) {
        const x = s.trains[run.train.no];
        if (
          !x ||
          x.delay < LATE ||
          !this.owns(run) ||
          (x.seen && s.at - x.seen > 20 * 60_000) ||
          this.cancelled(run) ||
          this.incidents.explains(run, told) ||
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
  /** A train that a current notice says does not run today. */
  cancelled(r: Run) {
    return (
      this.noticesOn() &&
      this.today(r) &&
      (this.notices!.list.some(
        (a) => a.cancelled.includes(r.train.no) && (covers(a, r.date) || covers(a, dateOf(Date.now()))),
      ) ||
        this.boardOff(r))
    );
  }
  /** Stations where TRA's own boards show this train as cancelled. */
  offAt(r: Run): string[] {
    return this.noticesOn() && this.today(r) ? (this.notices!.cancels?.[r.train.no] ?? []) : [];
  }
  /** Not running at all on the boards' word: cancelled where it starts, or not on the live board and cancelled at its next stop. */
  private boardOff(r: Run) {
    return this.cutAt(r) === 0;
  }
  /** The board's last word on this run, for reading its marks. */
  private word(r: Run) {
    const s = this.active() ? this.app.liveState! : null,
      x = s && this.owns(r) ? s.trains[r.train.no] : null;
    return x ? { station: x.station, status: x.status, quiet: x.seen ? (s!.at - x.seen) / 60_000 : 0 } : null;
  }
  /** Index of the first call TRA's boards take off the end of this run: 0 all of it, -1 none. */
  cutAt(r: Run): number {
    const marks = this.offAt(r);
    if (!marks.length || this.fromAt(r) > 0) return -1;
    return cutFrom(r.train.calls, marks, this.word(r), this.active() ? this.secOf(r) : null);
  }
  /** Index of the first call this run makes: more than 0 when TRA's boards take off only its beginning. */
  fromAt(r: Run): number {
    const marks = this.offAt(r);
    return marks.length ? startFrom(r.train.calls, marks, this.word(r), this.active() ? this.secOf(r) : null) : 0;
  }
  /** It begins later along its way than usual and is not there yet: nothing to draw. */
  early(r: Run): boolean {
    const k = this.fromAt(r);
    return k > 0 && this.secOf(r) - (this.reported(r) ? this.target(r) : 0) < r.train.calls[k].arr;
  }
  /** Stops before the first mark that may be off as well: their marks may be gone already, as their time has passed. */
  doubts(r: Run): number[] {
    const k = this.cutAt(r);
    if (k <= 0) return [];
    const first = this.first.get(`${r.date}/${r.train.no}`);
    return doubtful(
      r.train.calls,
      k,
      this.word(r),
      this.secOf(r),
      first === undefined ? null : this.secOf(r) - (Date.now() - first) / 1000,
    );
  }
  /** When this page first saw marks for a train, by date and number. */
  private first = new Map<string, number>();
  /** Whether the board has already reported this train away from call `i`. */
  leftBehind(r: Run, i: number): boolean {
    const x = this.word(r),
      pos = x ? r.train.calls.findIndex((c) => c.c === x.station) : -1;
    return pos > i || (pos === i && x!.status === 2);
  }
  /** Changes when a train is cancelled, cut short or let run again, or a line closes or opens: lists of suggested trains are then out of date. */
  stopsKey(): string {
    if (!this.noticesOn()) return '';
    const today = dateOf(Date.now());
    return [
      ...this.notices!.list.map(
        (a) => `${a.id}${a.impact}${a.status}${a.cancelled.join()}${a.sections.map((s) => s.a + s.b).join()}`,
      ),
      ...Object.keys(this.notices!.cancels ?? {}).map((no) => {
        const r = this.app.data.find(today, no);
        return `${no}:${r ? `${this.fromAt(r)}-${this.cutAt(r)}` : ''}`;
      }),
    ].join('|');
  }
  private secOf(r: Run) {
    return this.app.clock.sec + (r.date === this.app.clock.date ? 0 : 86400);
  }
  /** Cancelled on the way and not part of a notice's closed stretch, which has its own place to wait: the call it ends before, or -1. */
  private cutShort(r: Run) {
    const k = this.cutAt(r);
    return k > 0 && !(this.reported(r) && this.incidents.meet(r)) ? k : -1;
  }
  /** Second of its run a train cancelled from call k gets to: its last stop, or a minute out of the station it was last seen leaving. It does not go on to a stop that may be off as well: 1237 ended at 竹南 while the only mark left was the one at 苗栗. */
  private cutLimit(r: Run, k: number) {
    const { calls } = r.train,
      x = this.reported(r) ? this.app.liveState!.trains[r.train.no] : null,
      p = lastStop(calls, (x && this.doubts(r)[0]) || k),
      pos = x ? calls.findIndex((c) => c.c === x.station) : -1;
    return x?.status === 2 && pos >= p && calls[pos + 1]
      ? Math.min(calls[pos].dep + 60, calls[pos + 1].arr - 30)
      : calls[p].dep;
  }
  /** Why a train that is cancelled further on waits where it is; '' if that is not what holds it. */
  endText(r: Run): string {
    const k = this.cutShort(r);
    return k < 0 || !this.held(r)
      ? ''
      : this.doubts(r).length
        ? '後面的站可能停駛，先停在臺鐵最後回報的地方，等看板更新'
        : `只開到${this.app.name(r.train.calls[lastStop(r.train.calls, k)].c)}，後面停駛`;
  }
  /** Cancelled on the way and done: off the map. A train TRA saw less than half an hour ago stays where it was seen. */
  ended(r: Run): boolean {
    const k = this.cutShort(r);
    if (k < 0) return false;
    const x = this.reported(r) ? this.app.liveState!.trains[r.train.no] : null;
    if (this.secOf(r) - (x ? this.target(r) : 0) <= this.cutLimit(r, k)) return false;
    return !x || !x.seen || this.app.liveState!.at - x.seen >= LEAVE * 60_000;
  }
  /** "臺鐵看板 06:05 回報它離開嘉義後就沒有再更新", or '' while it is still being reported. */
  lastSeen(r: Run): string {
    const s = this.app.liveState,
      x = this.reported(r) ? s!.trains[r.train.no] : null;
    if (!x?.seen || s!.at - x.seen < LOST_TOGETHER * 60_000) return '';
    return `臺鐵看板 ${this.reportText(r)}後就沒有再更新`;
  }
  private reportText(r: Run) {
    const x = this.app.liveState!.trains[r.train.no],
      name = this.app.name(x.station);
    return `${new Date(x.seen! + 288e5).toISOString().slice(11, 16)} 回報它${x.status === 2 ? `離開${name}` : x.status === 1 ? `停在${name}` : `正進入${name}`}`;
  }
  /** Placed by the timetable but held back from a closed stretch, or where TRA last saw it: where it really is, nobody has said. */
  held(r: Run) {
    return this.holdOf(r) > 0;
  }
  private holdOf(r: Run) {
    const sec = this.secOf(r),
      live = this.active() && this.owns(r) ? this.target(r) : 0;
    return Math.max(this.noticesOn() ? this.incidents.hold(r, sec, live) : 0, this.frozen(r, sec, live));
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
  private pause(r: Run, sec: number, live: number) {
    if (!this.active() || !this.owns(r)) return 0;
    const { calls } = r.train,
      i = calls.findIndex((c) => c.c === this.app.liveState!.trains[r.train.no].station),
      k = i < 0 ? -1 : this.nextReport(r, i);
    if (k < 0) return 0;
    // on a stretch with trouble trains wait for each other: it does not reach the far end before the board says so (2 on 2026-12-25 took 18 minutes from 銅鑼 to 苗栗)
    if (this.noticesOn() && this.incidents.crossing(r, i, k)) return Math.max(0, sec - live - calls[k].arr + 30);
    return this.unsure(r) ? Math.max(0, sec - live - calls[k].arr - WAIT * 60) : 0;
  }
  /** On a stretch where both directions share one track: which train has it, by pair of stations. */
  private lane = new Map<string, { to: string; at: number }>();
  private waiting = new Map<string, number>();
  /** Seconds to add so that a train waits at the station while one the other way is on the only track. Which goes first is up to TRA; here it is the one that is on its way. */
  private giveWay(r: Run, sec: number, live: number, drawn: number | undefined): number {
    const { calls } = r.train,
      i = this.incidents.shared(r, sec - live);
    this.waiting.delete(r.key);
    if (i < 0) return 0;
    const key = pair(calls[i].c, calls[i + 1].c),
      to = calls[i + 1].c,
      has = this.lane.get(key),
      w = drawn === undefined ? null : locate(r.train, drawn),
      on = w?.kind === 'run' && w.from === i;
    if (has && has.to !== to && this.last - has.at < 3000 && !on) {
      this.waiting.set(r.key, this.last);
      return Math.max(0, sec - live - calls[i].dep);
    }
    this.lane.set(key, { to, at: this.last });
    return 0;
  }
  /** Whether it is drawn waiting for a train the other way on the only track. */
  givesWay(r: Run): boolean {
    return this.last - (this.waiting.get(r.key) ?? -1e9) < 3000;
  }
  /** Minutes late to tell people: TRA's own number wherever there is one. What the drawn train is behind differs for a while, as it stops or catches up to get there. */
  lateMinutes(r: Run): number {
    return this.reportedMinutes(r) ?? Math.round(this.delayOf(r) / 60);
  }
  /**
   * Why nobody can say when this train gets to call `i` (or, with `beyond`, to a point after it): '' when its time stands.
   * A delay is a number TRA gives; a closed line or a train that went quiet is not, and no countdown should be shown for it.
   */
  openAt(r: Run, i: number, beyond = false): string {
    if (this.cancelled(r)) return '';
    const m = this.incidents.meet(r);
    if (this.silent(r) > 0) return '沒有更新';
    if (this.held(r)) return '受阻';
    if (this.unsure(r) > 0) return '等待回報';
    return this.noticesOn() && m?.s.blocked && (beyond ? i >= m.i0 : i > m.i0) ? '前方不通' : '';
  }
  private quietFor(r: Run, overdue: number): number {
    if (!this.active() || !this.owns(r) || this.cutShort(r) > 0) return 0; // cancelled on the way: that is why it is quiet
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
  /** Stations the board has reported a train at this session. */
  private tracked = new Set<string>();
  /** Whether the board reports trains at this station. */
  follows(code: string): boolean {
    return REPORTING.has(code) || this.tracked.has(code);
  }
  /** The next station after call `i` where the board would report this train, or -1. */
  private nextReport(r: Run, i: number) {
    return r.train.calls.findIndex((c, k) => k > i && k < r.train.calls.length - 1 && this.follows(c.c));
  }
  /** A silent train waits where it was last seen: at that station, or a minute out of it if it had left. Not at its last stop. */
  private frozen(r: Run, sec: number, live: number) {
    const cut = this.cutShort(r);
    if (cut > 0) return this.reported(r) ? Math.max(0, sec - live - this.cutLimit(r, cut)) : 0;
    if (!this.silent(r)) return 0;
    const x = this.app.liveState!.trains[r.train.no],
      { calls } = r.train,
      i = calls.findIndex((c) => c.c === x.station);
    if (i < 0 || i >= calls.length - 1) return 0;
    const limit = x.status === 2 ? Math.min(calls[i].dep + 60, calls[i + 1].arr - 30) : calls[i].dep;
    return Math.max(0, sec - live - limit);
  }
  /** "臺鐵看板 23:02 回報它離開隆田後，已 68 分鐘沒有更新", or ''. */
  silentText(r: Run): string {
    const m = this.silent(r);
    if (!m) return '';
    return `臺鐵看板 ${this.reportText(r)}後，已 ${m} 分鐘沒有更新`;
  }
  /** Seconds the hold adds, for the boards. */
  heldFor(r: Run) {
    return this.noticesOn() ? this.holdOf(r) : 0;
  }
  partly(r: Run) {
    return (
      this.noticesOn() &&
      this.today(r) &&
      this.notices!.list.some((a) => a.partial.includes(r.train.no) && covers(a, dateOf(Date.now())))
    );
  }
  forTrain(r: Run): Alert[] {
    if (!this.noticesOn() || !this.today(r)) return [];
    const m = this.incidents.meet(r);
    return this.current().filter(
      (a) => (a.trains.includes(r.train.no) && covers(a, dateOf(Date.now()))) || m?.s.alert.id === a.id,
    );
  }
  forStation(code: string): Alert[] {
    return this.current().filter(
      (a) => a.stations.includes(code) || this.incidents.where(a).some((p) => p.includes(code)),
    );
  }
  private options(): LiveOptions {
    try {
      return { seconds: 60, platforms: false, ...JSON.parse(localStorage.getItem('tra-live') ?? '{}') };
    } catch {
      return { seconds: 60, platforms: false };
    }
  }
  get serverHasKey() {
    return this.serverReady;
  }
  /** Served by the edition on one's own computer. */ local = false;
  async init() {
    getJson<History>('platform-history.json')
      .then((x) => {
        this.history = x;
        this.app.data.forget();
      })
      .catch(() => undefined);
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname))
      try {
        const s = (await (await fetch('/api/status')).json()) as { live?: boolean; edition?: string };
        this.serverReady = !!s.live;
        this.local = s.edition === 'local';
        const x = (await (await fetch('/api/platform-history')).json()) as History;
        if (Object.keys(x.items ?? {}).length) {
          this.history = x;
          this.app.data.forget();
        }
      } catch {
        /* static hosting or dev server: no local service */
      }
    this.use(this.serverReady ? 'server' : savedKey() ? 'tdx' : 'none');
  }
  use(kind: 'none' | 'server' | 'tdx') {
    const { app } = this,
      key = savedKey();
    app.liveState = null;
    this.notices = null;
    this.error = this.noticeError = '';
    this.stopped = false;
    app.data.liveShift = null;
    app.data.forget();
    this.drawn.clear();
    this.stuck.clear();
    this.still.clear();
    this.carry.clear();
    this.tracked.clear();
    this.lastBoard = this.lastNotice = this.retryBoard = this.retryNotice = 0;
    app.live = kind === 'server' ? new ServerLive() : kind === 'tdx' && key ? new BrowserLive(key) : new NoLive();
    this.onchange();
  }
  /**
   * When to ask. Nothing is asked while the page is hidden (animation frames stop), while the clock shows another time, or while no
   * train runs by the timetable. Left alone for ten minutes, and when the month's points are being spent faster than the calendar,
   * the pace slows. TDX's own update time is respected, so the same data is never fetched twice.
   */
  private schedule() {
    const { app } = this,
      now = Date.now();
    if (app.live.kind === 'none' || this.stopped || !app.clock.live) return;
    const quiet = this.quiet(),
      idle = now - this.lastInput > IDLE && !app.follow,
      pace = app.liveState?.pace.factor ?? 1,
      every = this.options().seconds * 1000 * pace * (idle ? 5 : 1);
    this.fresh = Math.max(FRESH, every * 1.5 + 120_000);
    const next = app.liveState?.next ?? 0,
      due = Math.max(this.lastBoard + every, Math.min(next + 3000, this.lastBoard + every * 4));
    if (!quiet && !this.busyBoard && now >= due && now >= this.retryBoard) {
      this.busyBoard = true;
      this.lastBoard = now;
      app.live
        .board(every - 5000, this.options().platforms)
        .then(
          (got) => {
            const s = keepNewer(app.liveState, got);
            if (!this.active()) this.drawn.clear();
            /* first word on the delays, or the first in a while: to their places at once, not waiting there until the timetable catches up */ this.compare(
              app.liveState,
              s,
            );
            for (const x of Object.values(s.trains)) this.tracked.add(x.station);
            app.liveState = s;
            this.error = '';
            app.data.liveShift = (r) => (this.today(r) ? this.target(r) : 0);
            app.data.refreshLive();
          },
          (e) => this.failed(e, false),
        )
        .finally(() => {
          this.busyBoard = false;
          this.onchange();
        });
    }
    // while a line is closed or trains are cancelled, notices change by the minute: ask every two minutes (TDX's own update cycle)
    const urgent =
      this.current().some(
        (a) => a.impact === 'blocked' || a.impact === 'single' || a.status === 0 || a.cancelled.length > 0,
      ) ||
      Object.keys(this.notices?.cancels ?? {}).length > 0 ||
      this.stalls().length > 0 ||
      this.crowds().length > 0;
    const gap = urgent ? NOTICE_URGENT * pace : NOTICE_EVERY * pace * (idle ? 3 : 1) * (quiet ? 3 : 1);
    this.noticeFresh = Math.max(NOTICE_FRESH, gap * 1.5 + 120_000);
    if (!this.busyNotice && now >= this.lastNotice + gap && now >= this.retryNotice) {
      this.busyNotice = true;
      this.lastNotice = now;
      app.live
        .notices(gap - 10_000)
        .then(
          (n) => {
            this.keepMarks(n);
            if (!this.noticesOn()) this.drawn.clear();
            /* the first word on closed lines and cancelled trains: to their places at once, as with the first delays */ this.notices =
              n;
            this.noticeError = '';
            app.data.forget();
          },
          (e) => this.failed(e, true),
        )
        .finally(() => {
          this.busyNotice = false;
          this.onchange();
        });
    }
  }
  /** The boards take a cancelled train's marks down one by one once it was due there. While the page is open they are kept, so the train does not come back as a lost one. */
  private keepMarks(n: Notices) {
    const { app } = this;
    if (!n.cancels) return;
    let old = this.notices?.cancels;
    const today = dateOf(Date.now());
    if (!old)
      try {
        const had = JSON.parse(localStorage.getItem('tra-marks') ?? 'null') as {
          at: number;
          cancels: Record<string, string[]>;
          first: [string, number][];
        } | null;
        if (had && Date.now() - had.at < 600_000) {
          old = had.cancels;
          this.first = new Map(had.first);
        }
      } catch {
        /* nothing usable */
      } // the page was loaded again a moment ago
    for (const [no, at] of Object.entries(old ?? {})) {
      const r = app.data.pick(today, app.clock.sec, no, () => 0),
        gone = at.filter(
          (c) =>
            !n.cancels![no]?.includes(c) && r?.train.calls.some((k) => k.c === c && msOf(r.date, k.arr) < Date.now()),
        );
      if (gone.length) n.cancels[no] = [...gone, ...(n.cancels[no] ?? [])];
    }
    for (const no of Object.keys(n.cancels)) {
      const key = `${app.data.pick(today, app.clock.sec, no, () => 0)?.date ?? today}/${no}`;
      if (!this.first.has(key)) this.first.set(key, Date.now());
    }
    try {
      if (Object.keys(n.cancels).length)
        localStorage.setItem(
          'tra-marks',
          JSON.stringify({ at: Date.now(), cancels: n.cancels, first: [...this.first].slice(-60) }),
        );
      else localStorage.removeItem('tra-marks');
    } catch {
      /* private mode */
    }
  }
  private failed(e: unknown, notice: boolean) {
    const m = e instanceof TdxError ? e.message : '連不上即時資料',
      fatal = e instanceof TdxError && e.fatal;
    if (fatal) {
      this.stopped = true;
      this.error = m;
      this.app.toast(m);
      return;
    }
    if (notice) {
      this.noticeError = m;
      this.retryNotice = Date.now() + 120_000;
    } else {
      this.error = m;
      this.retryBoard = Date.now() + 30_000;
    }
  }
  /** No train should be running now by the timetable (small hours). */
  private quietAt = 0;
  private quietWas = false;
  private quiet() {
    const now = Date.now();
    if (now - this.quietAt > 60_000) {
      this.quietAt = now;
      this.quietWas = this.app.data.active(this.app.clock.date, this.app.clock.sec, () => 0).length === 0;
    }
    return this.quietWas;
  }
  /** Reported delay in seconds, nudged (at most 90 s) to agree with the reported station status. */
  private target(r: Run): number {
    const s = this.app.liveState,
      x = s?.trains[r.train.no];
    if (!s || !x || !this.owns(r)) return 0;
    let d = x.delay * 60;
    // when this train was seen there, which can be minutes before the board's own time
    const at = x.seen ?? s.at,
      c = r.train.calls.find((k) => k.c === x.station),
      seen = ((at + 288e5) % 864e5) / 1000 + (r.date === dateOf(at) ? 0 : 86400);
    if (c) {
      const t = seen - d,
        want =
          x.status === 2
            ? Math.max(t, c.dep)
            : x.status === 1
              ? Math.min(Math.max(t, c.arr), c.dep)
              : Math.min(t, c.arr);
      if (Math.abs(want - t) <= 90) d = seen - want;
    }
    return Math.max(0, d);
  }
  /** The delay TRA's board gives, in minutes; null if it has not reported this train. */
  reportedMinutes(r: Run): number | null {
    return this.reported(r) ? this.app.liveState!.trains[r.train.no].delay : null;
  }
  /** Has the live board heard of this train today? */
  reported(r: Run) {
    return this.active() && this.owns(r);
  }
  /**
   * Where along its timetable a train is drawn, as a delay. It follows the reports at a pace a train could keep (see pace.ts), never
   * backwards; one far from its reported place is put there, fading out and in. A train the board keeps reporting at the same station
   * with a growing delay is not moving at all, so it comes to a stand until a report says otherwise.
   */
  delayOf(r: Run): number {
    if (!this.today(r)) return 0;
    const memo = this.drawn.get(r.key),
      carried = this.carry.get(r.key);
    if (!this.active() && !this.noticesOn() && carried === undefined && !memo) return 0;
    if (memo && memo.frame === this.frameNo) return memo.delay;
    const owned = this.active() && this.owns(r),
      live = owned ? this.target(r) : 0,
      sec = this.app.clock.sec + (r.date === this.app.clock.date ? 0 : 86400);
    const hold = Math.max(
      this.noticesOn() ? this.incidents.hold(r, sec, live) : 0,
      this.frozen(r, sec, live),
      this.pause(r, sec, live),
      this.noticesOn() ? this.giveWay(r, sec, live, memo?.t) : 0,
    );
    // the line reopens: a train that waited leaves now, as late as it waited, until the board says how late it is. The same for one the board leaves out of an answer
    if (owned) this.carry.delete(r.key);
    else if (hold === 0 && memo && (memo.hold > 0 || (memo.live > 0 && this.active())))
      this.carry.set(r.key, memo.hold > 0 ? memo.delay : memo.live);
    const want = Math.max(live + hold, owned ? 0 : (this.carry.get(r.key) ?? 0)),
      aim = sec - want;
    // by the time since it was last placed, not per frame: the map is only redrawn when something moves. Away for a while (hidden tab): straight to its place
    const gap = memo ? (this.last - memo.at) / 1000 : 0;
    let next: Step | null =
        !memo || gap > 5 ? { t: aim, rate: hold ? 0 : 1 } : step(r.train, memo, aim, gap, hold > 0, this.stuckNow(r)),
      left = memo?.left ?? 0;
    if (!next) {
      // too far to run: fades out where it is, and in where it is reported
      left ||= this.last;
      this.fadeUntil = this.last + FADE * 2 + 100;
      next = this.last - left < FADE ? { t: memo!.t, rate: 0 } : { t: aim, rate: hold ? 0 : 1 };
      if (next.t === aim) left = this.last - FADE;
    } else if (left && this.last - left > FADE * 2) left = 0;
    this.drawn.set(r.key, {
      frame: this.frameNo,
      at: this.last,
      t: next.t,
      rate: next.rate,
      delay: sec - next.t,
      hold,
      live,
      left,
    });
    return sec - next.t;
  }
  /** Seconds of timetable this train gets through per second as drawn: below 1 it is easing off, above 1 making up time. */
  rateOf(r: Run): number {
    return this.today(r) ? (this.drawn.get(r.key)?.rate ?? 1) : 1;
  }
  /** How solid to draw it: below 1 while it fades out of one place and into another. */
  solid(r: Run): number {
    const left = this.drawn.get(r.key)?.left;
    if (!left) return 1;
    return Math.min(1, Math.abs(1 - (this.last - left) / FADE));
  }
  /** Until when something is fading, so that the map keeps redrawing. */
  fadeUntil = 0;
  /** Delays kept for trains let go from a closed line that the board does not report: they leave late, they do not race. */
  private carry = new Map<string, number>();
  /** Trains the board has kept at the same station with a growing delay for two minutes or more. One more minute of delay alone is only a slow run. */
  stuckNow(r: Run) {
    return this.active() && this.owns(r) && this.stuck.has(r.train.no) && this.stillFor(r) >= 2;
  }
  private still = new Map<string, number>();
  /** Minutes the board has shown this train standing at one place with its delay growing; 0 if it is moving, or has not been updated any more. */
  stillFor(r: Run): number {
    if (!this.active() || !this.owns(r)) return 0;
    const { at, trains } = this.app.liveState!,
      { seen } = trains[r.train.no],
      from = this.still.get(r.train.no);
    return from === undefined || (seen && at - seen > MOVED)
      ? 0
      : Math.floor((Math.min(at, seen ?? at) - from) / 60_000);
  }
  /**
   * Trouble the board shows before any notice does: trains standing still for five minutes or more and at least ten minutes late,
   * or silent and overdue, grouped by where they stand (within three stations on a line). A group counts if it has two trains, or one
   * long silent. Trains the boards cancel are not standing still: they are listed as cancelled. Trains a current notice already accounts for are left out. Facts from TRA's board; the grouping is ours.
   */
  stalls(): Stall[] {
    if (!this.active()) return [];
    const key = `${this.app.liveState!.at}|${this.notices?.got ?? ''}`;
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
      today = dateOf(Date.now()),
      found: { run: Run; min: number; silent: boolean; line: number; k: number; c: string }[] = [];
    for (const d of [shift(today, -1), today])
      for (const run of app.data.day(d)) {
        const x = s.trains[run.train.no];
        if (
          !x ||
          !this.owns(run) ||
          this.cutAt(run) >= 0 ||
          this.cancelled(run) ||
          this.incidents.explains(run, this.current())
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
  private drawn = new Map<
    string,
    {
      frame: number;
      at: number;
      t: number;
      rate: number;
      delay: number;
      hold: number;
      /** The reported delay it was last aimed at. */ live: number;
      /** When it began to fade out, 0 if it is not. */ left: number;
    }
  >();
  private frameNo = 0;
  private stuck = new Set<string>();
  /** Called with each new board: compares it with the one before. */
  private compare(prev: LiveState | null, next: LiveState) {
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
  frame(now: number) {
    this.frameNo++;
    this.last = now;
    if (!this.app.clock.live) this.drawn.clear(); // looking at another time: start afresh when back at now
    this.app.data.liveOn = this.active();
    if (now - this.lastCheck > 1000) {
      this.lastCheck = now;
      this.schedule();
    }
  }
  /** Why polling is slower than chosen, if it is. */
  private slow(): string {
    const { app } = this;
    if (this.quiet()) return '目前沒有列車行駛，暫停查詢誤點';
    if (Date.now() - this.lastInput > IDLE && !app.follow) return '一段時間沒有操作，放慢查詢';
    return app.liveState?.pace.why ?? '';
  }
  status(): { text: string; warn: boolean } {
    const { app } = this,
      s = app.liveState;
    if (app.live.kind === 'none') return { text: app.live.label, warn: false };
    if (this.error) return { text: `${this.error}，目前顯示時刻表`, warn: true };
    if (!app.clock.live) return { text: '不是現在的時刻，未套用即時資料', warn: false };
    if (!s) return { text: this.quiet() ? '目前沒有列車行駛' : '正在取得即時資料', warn: false };
    if (!this.active()) return { text: '即時資料已過期，目前顯示時刻表', warn: true };
    const why = this.slow();
    return {
      text: `即時誤點 ${new Date(s.at + 288e5).toISOString().slice(11, 16)} 更新${why ? `（${why}）` : ''}`,
      warn: false,
    };
  }
  /** The two fields and buttons that hold a visitor's own key; shared by the settings panel and the welcome screen. */
  keyForm(done: () => void): HTMLElement {
    const { app } = this,
      key = savedKey(),
      id = h('input', {
        type: 'text',
        value: key?.id ?? '',
        autocomplete: 'off',
        spellcheck: false,
        name: 'tdx-id',
        placeholder: '例如 abc123-1a2b3c4d-…',
      }),
      secret = h('input', { type: 'password', value: key?.secret ?? '', autocomplete: 'off', name: 'tdx-secret' });
    return h(
      'form.key',
      {
        onsubmit: (e: Event) => {
          e.preventDefault();
          const k = { id: id.value.trim(), secret: secret.value.trim() };
          if (!k.id || !k.secret) return app.toast('請填入 Client ID 和 Client Secret');
          saveKey(k);
          this.use('tdx');
          app.toast('已開啟即時資料，幾秒內會出現誤點');
          done();
        },
      },
      h('label', {}, 'Client ID', id),
      h('label', {}, 'Client Secret', secret),
      h(
        'div.actions',
        {},
        h('button.primary', { type: 'submit' }, '開啟即時資料'),
        key
          ? h(
              'button.second',
              {
                type: 'button',
                onclick: () => {
                  saveKey(null);
                  id.value = secret.value = '';
                  this.use('none');
                  app.toast('已清除這個瀏覽器的金鑰');
                  done();
                },
              },
              '清除金鑰',
            )
          : null,
      ),
    );
  }
  panel() {
    const { app } = this,
      o = this.options(),
      save = (x: Partial<LiveOptions>) => {
        localStorage.setItem('tra-live', JSON.stringify({ ...this.options(), ...x }));
        this.lastBoard = 0;
        this.onchange();
      };
    const usage = h('p.note');
    const tick = () => {
      const s = app.liveState,
        t = `${this.status().text}${s ? `。${usageText(s)}` : ''}${this.noticeError ? `。營運公告：${this.noticeError}` : ''}`;
      if (usage.textContent !== t) usage.textContent = t;
    };
    tick();
    app.open(
      '即時資料',
      h(
        'div.live',
        {},
        usage,
        this.serverReady
          ? h('p', {}, '本機伺服器已設定金鑰，會自動提供即時誤點與營運公告。')
          : h(
              'div',
              {},
              h(
                'p',
                {},
                '填入自己的 TDX 金鑰就能看到即時誤點、營運通阻公告與停駛班次。金鑰只存在這個瀏覽器，只會送往 TDX。在共用電腦上請記得清除。',
              ),
              this.keyForm(() => this.panel()),
              h(
                'p.note',
                {},
                h('button.link', { type: 'button', onclick: () => welcome(app, this, 'key') }, '怎麼申請金鑰？'),
              ),
            ),
        h(
          'label',
          {},
          '誤點查詢間隔',
          h(
            'select',
            { onchange: (e: Event) => save({ seconds: +(e.target as HTMLSelectElement).value }) },
            ...[
              [60, '60 秒'],
              [120, '2 分鐘'],
              [300, '5 分鐘'],
            ].map(([v, t]) => h('option', { value: String(v), selected: o.seconds === v }, String(t))),
          ),
        ),
        h(
          'label.switch',
          {},
          h('input', {
            type: 'checkbox',
            checked: o.platforms,
            onchange: (e: Event) => save({ platforms: (e.target as HTMLInputElement).checked }),
          }),
          '同時查詢月台看板（用量約加倍；目前 TDX 多半沒有月台資料）',
        ),
        h(
          'p.note',
          {},
          '為了讓免費額度撐過整個月：只在頁面看得到、時間軸停在「現在」時查詢；深夜沒有列車時暫停；十分鐘沒有操作會放慢；同一個瀏覽器開多個分頁只查一次；本月用量超前時自動拉長間隔。營運公告每 5 分鐘查一次。免費額度每月 3 點，以 60 秒查一次估算，大約夠看 50 小時（不含閒置與深夜放慢省下的部分）。',
        ),
        this.serverReady
          ? h(
              'button.second',
              {
                type: 'button',
                onclick: () => {
                  if (this.history && Object.keys(this.history.items).length)
                    download('platform-history.json', this.history);
                  else app.toast('還沒有累積到月台紀錄');
                },
              },
              '匯出慣用月台',
            )
          : null,
      ),
      { id: 'live', tick },
    );
  }
}
