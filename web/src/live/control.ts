// Live data at work: decides when to ask, hands each answer to the model (shared/model/fleet.ts), and tells the rest of the page what is known of a train.
import { nowMs } from '../core/now.ts';
import type { App } from '../core/app.ts';
import { dateOf, msOf, shift } from '../core/clock.ts';
import type { Run, Went } from '../core/data.ts';
import { getJson } from '../core/http.ts';
import { Chain, type Later } from './chain.ts';
import { drawnFleet, platformHints } from './drawn.ts';
import { Feed } from './feed.ts';
import { askTrain, savedKey, saveKey, type LiveState, type Notices } from './live.ts';
import { keepNewer, type History } from '../../../shared/tdx.ts';
import type { Fleet } from '../../../shared/model/fleet.ts';
import { range } from '../../../shared/model/range.ts';
import { Trouble, type Rough } from '../../../shared/model/trouble.ts';
import { HUB, LIVE } from '../../../shared/config.ts';
import { Incidents } from './incident.ts';
import { Marks } from './marks.ts';
import { Outlook } from './outlook.ts';
import { Past } from './past.ts';
import { ownOptions } from './state.ts';
import { Told } from './told.ts';
import { Wake } from './wake.ts';
import { Watch } from './watch.ts';

const LAST = 'tra-last';
export class LiveControl {
  readonly app: App;
  /** Closed or disrupted stretches of line and the trains that run into them. */ incidents: Incidents;
  /** Trains the station boards cancel. */ readonly marks: Marks;
  /** Trains that are silent or stand still. */ readonly watch: Watch;
  /** The notices and news that count now. */ readonly told: Told;
  /** Trains that wait for the cars of a late one. */ readonly chain: Chain;
  /** Trains still late from what has happened. */ readonly wake: Wake;
  /** Who will wait where for whom, by the newest board. */ readonly outlook: Outlook;
  /** Any other time than now, as it really was. */ readonly past: Past;
  private fleet_: Fleet<Run> | null = null;
  private trouble: Trouble | null = null;
  private history: History | null = null;
  notices: Notices | null = null;
  /** Asks for boards and notices. */ readonly feed: Feed;
  private lastCheck = 0;
  private lastInput = nowMs();
  onchange: () => void = () => undefined;
  constructor(app: App) {
    this.app = app;
    this.incidents = new Incidents(app);
    this.marks = new Marks(this);
    this.watch = new Watch(this);
    this.told = new Told(this);
    this.chain = new Chain(this);
    this.wake = new Wake(this);
    this.outlook = new Outlook(this);
    this.past = new Past(this);
    this.feed = new Feed({ board: (s) => this.board(s), notices: (n) => this.hear(n), change: () => this.onchange() });
    app.data.hinter = platformHints(this, () => this.history);
    app.data.learned = () => !!this.history && Object.keys(this.history.items ?? {}).length > 0;
    app.data.livePlatform = (run, i) =>
      this.active() && this.today(run)
        ? (app.liveState!.platforms[`${run.train.calls[i].c}|${run.train.no}`] ?? null)
        : null;
    app.data.skip = (run) =>
      this.cancelled(run) ||
      this.ended(run) ||
      this.marks.early(run) ||
      this.marks.gapNow(run) ||
      this.lapsed(run) ||
      (!app.clock.live && this.past.lost(run));
    app.data.went = (date) => this.went(date);
    app.data.rolling.instead = (run) => this.marks.insteadNow(run);
    app.data.turned = () => this.incidents.turned();
    app.data.keeps = (calls) =>
      this.current().some((a) => a.cause.some((c) => app.data.find(dateOf(nowMs()), c.no)?.train.calls === calls));
    app.data.dim = (run) => this.held(run);
    app.data.speed = (run) => this.speedOf(run);
    app.data.kept = (run) => this.fleet_?.kept(run) ?? false;
    app.data.solid = (run) => this.fleet_?.solid(run) ?? 1;
    for (const e of ['pointerdown', 'keydown', 'wheel', 'touchstart'])
      addEventListener(
        e,
        () => {
          this.lastInput = nowMs();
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
    const ms = nowMs();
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
    const now = dateOf(nowMs());
    if (r.date !== now && r.date !== shift(now, -1)) return false;
    const c = r.train.calls.find((k) => k.c === x.station);
    if (!c) return r.date === now || r.train.end > 86400;
    return Math.abs(msOf(r.date, c.dep) + x.delay * 60_000 - (x.seen ?? s.at)) < 3 * 3600e3;
  }
  /** Delays only make sense when the clock shows the present, and the board says something about now only while it is fresh. */
  active() {
    const { liveState: s, clock } = this.app;
    return !!s && clock.live && nowMs() - s.got < this.fresh;
  }
  /** Whether anything is known of how late the trains are at the time shown. */
  hears(): boolean {
    if (this.app.clock.live) return this.active();
    const m = this.past.moment();
    return m === 'real' || m === 'ahead';
  }
  /** Whether times are given with delays: now that the board is heard, in a past of which there is a record, and later today. */
  tells(): boolean {
    return this.app.clock.live ? this.app.data.liveOn : this.hears();
  }
  /** The station TRA last reported it at, by the time shown. */
  lastStation(r: Run): string | null {
    if (!this.app.clock.live && !this.past.ahead()) return this.past.station(r);
    return this.owns(r) ? this.app.liveState!.trains[r.train.no].station : null;
  }
  /** How long a board stays good: past the next time it is asked for, however slow that is. */
  private fresh: number = LIVE.fresh;
  /**
   * live: the board is fresh. held: no new one has come, and trains go on as late as they last were. off: there has been none for long, or never.
   * A train that was reported keeps its delay to the end of its run in every case: back to its timetable it would jump by kilometres.
   */
  level(): 'live' | 'held' | 'off' {
    const s = this.app.liveState;
    if (this.active()) return 'live';
    return s && this.app.clock.live && nowMs() - s.got < Math.max(LIVE.held, this.fresh * 1.3) ? 'held' : 'off';
  }
  /** Notices too: looking back at another time, nothing is struck out. When no newer ones come they stand for a while: a cancelled train does not run because a server is down. */
  noticesOn() {
    return !!this.notices && this.app.clock.live && nowMs() - this.notices.got < LIVE.noticesHeld;
  }
  /** What stopped trains is not known any more an hour after the last word: they are taken off the map, not sent on their way. */
  private lapsed(r: Run) {
    const s = this.app.liveState;
    return !!s && !this.active() && nowMs() - s.got > LIVE.stopped && this.held(r);
  }
  current() {
    return this.told.current();
  }
  suspects() {
    return this.told.suspects();
  }
  jams() {
    return this.told.jams();
  }
  lateNear(...a: Parameters<Told['lateNear']>) {
    return this.told.lateNear(...a);
  }
  forTrain(r: Run) {
    return this.told.forTrain(r);
  }
  forStation(code: string) {
    return this.told.forStation(code);
  }
  /** A train that a current notice, or TRA's own boards, say does not run today. */
  cancelled(r: Run) {
    return this.marks.cancelled(r) || (!this.app.clock.live && this.past.gone(r));
  }
  /** Going back in time: the call at which the record of this train broke off, once that is past. */
  lostAt(r: Run) {
    return this.app.clock.live ? -1 : this.past.lostAt(r);
  }
  /** Stations where TRA's own boards show this train as cancelled. */
  offAt(r: Run) {
    return this.marks.offAt(r);
  }
  /** Index of the first call TRA's boards take off the end of this run: 0 all of it, -1 none. */
  cutAt(r: Run) {
    return this.marks.cutAt(r);
  }
  /** Index of the first call this run makes: more than 0 when TRA's boards take off only its beginning. */
  fromAt(r: Run) {
    return this.marks.fromAt(r);
  }
  doubts(r: Run) {
    return this.marks.doubts(r);
  }
  leftBehind(r: Run, i: number) {
    return this.marks.leftBehind(r, i);
  }
  stopsKey() {
    return this.marks.stopsKey();
  }
  endText(r: Run) {
    return this.marks.endText(r);
  }
  ended(r: Run) {
    return this.marks.ended(r);
  }
  partly(r: Run) {
    return this.marks.partly(r);
  }
  silent(r: Run) {
    return this.watch.silent(r);
  }
  unsure(r: Run) {
    return this.watch.unsure(r);
  }
  stalls() {
    return this.watch.stalls();
  }
  stillFor(r: Run) {
    return this.watch.stillFor(r);
  }
  early(r: Run) {
    return this.marks.early(r);
  }
  stuckNow(r: Run) {
    return this.watch.stuckNow(r);
  }
  lastSeen(r: Run) {
    return this.watch.lastSeen(r);
  }
  silentText(r: Run) {
    return this.watch.silentText(r);
  }
  secOf(r: Run) {
    return this.app.clock.sec + (r.date === this.app.clock.date ? 0 : 86400);
  }
  /** Placed by the timetable but held back from a closed stretch, or where TRA last saw it: where it really is, nobody has said. */
  held(r: Run) {
    return this.holdOf(r) > 0;
  }
  private holdOf(r: Run) {
    const sec = this.secOf(r),
      late = this.target(r);
    return Math.max(this.noticesOn() ? this.incidents.hold(r, sec, late) : 0, this.watch.frozen(r, sec, late));
  }
  /** Seconds the hold adds, for the boards. */
  heldFor(r: Run) {
    return this.noticesOn() ? this.holdOf(r) : 0;
  }
  /** Whether it is drawn waiting for a train the other way on the only track. */
  givesWay(r: Run): boolean {
    return this.fleet_?.waits(r) ?? false;
  }
  /** Not reported yet, and likely to leave late: by how much, and which train brings its cars. */
  later(r: Run): Later | null {
    return this.chain.later(r);
  }
  /**
   * Whether there is a delay to give times by: the board's, or the likely one of a train that should have left by now. Until then people are to go by the
   * timetable, for TRA may have other cars for it.
   */
  likely(r: Run): boolean {
    return this.reported(r) || (!!this.later(r) && this.secOf(r) >= r.train.start - 60);
  }
  /** Whether the board has reported it, now or before it came to its end. */
  knows(r: Run): boolean {
    return this.reported(r) || !!this.fleet.fact(r);
  }
  /** Minutes late to tell people: TRA's own number wherever there is one. What the drawn train is behind differs for a while, as it stops or catches up to get there. */
  lateMinutes(r: Run): number {
    return this.reportedMinutes(r) ?? (this.later(r) && !this.likely(r) ? 0 : Math.round(this.delayOf(r) / 60));
  }
  /** Seconds late when it gets to call `i`, or when it leaves there. Behind it, what the record has. Ahead of it, what is likely: it makes up time where its timetable has some to spare, and waits where others go first. */
  lateAt(r: Run, i: number, leaving = false): number {
    if (this.app.clock.live && !this.knows(r)) {
      if (!this.later(r)) return this.lateMinutes(r) * 60;
      if (!this.likely(r)) return 0;
    }
    return Math.round(this.exact(r, i, leaving) / 60) * 60;
  }
  /** Seconds late it really was at a call it has behind it; null where TRA did not tell. */
  was(r: Run, i: number, leaving: boolean): number | null {
    const x = this.past.lateAt(r, i, leaving);
    return x === null ? null : Math.round(x / 60) * 60;
  }
  /** The same as `lateAt`, to the second. */
  private exact(r: Run, i: number, leaving: boolean): number {
    const now = !!this.app.liveState && this.today(r),
      from = now ? (this.fleet.course(r)?.from ?? this.seenAt(r) + 1) : Infinity;
    if (i < from) {
      const was = this.past.lateAt(r, i, leaving);
      if (was !== null) return was;
    }
    return now ? this.fleet.lateOn(r, i, leaving) : this.past.guess(r, i, leaving);
  }
  /** The call the board has it at, -1 if none. */
  private seenAt(r: Run): number {
    const c = this.owns(r) ? this.app.liveState!.trains[r.train.no].station : '';
    return c ? r.train.calls.findIndex((x) => x.c === c) : -1;
  }
  /** How the trains of a day really ran, and those of today are likely to; null for a day of which only the timetable is known. */
  private went(date: string): Went | null {
    const { clock, liveState: s } = this.app,
      now = !!s && (date === dateOf(nowMs()) || (date === shift(dateOf(nowMs()), -1) && this.past.has(date)));
    if (!now && !this.past.has(date)) return null;
    // looking back, what is worked out for the time shown stays as it is while new boards come in
    const key = `${now ? (clock.live || this.past.ahead() ? s.at : 'was') : ''}|${this.notices?.got && now && clock.live ? this.notices.got : 0}|${clock.live ? '' : this.past.version(date)}`;
    const sec = clock.sec + (msOf(clock.date, 0) - msOf(date, 0)) / 1000;
    if (this.wentKey !== key + date) {
      this.wentKey = key + date;
      this.wentOf = {
        key,
        sec,
        from: now ? (s.at - msOf(date, 0)) / 1000 : Infinity,
        late: (r, i, leaving) => this.exact(r, i, leaving),
        gone: (r) => this.cancelled(r),
      };
    }
    this.wentOf!.sec = sec;
    return this.wentOf;
  }
  private wentKey = '';
  private wentOf: Went | null = null;
  /** The second of its timetable it is likely to be at when its day is `sec` seconds old. */
  goal(r: Run, sec: number): number {
    return this.fleet.goal(r, sec);
  }
  gain(r: Run) {
    return this.fleet.gain(r);
  }
  /** Between how many minutes before and after that it is likely to come, when this is too far ahead to give one time; null when one will do. `after` is Infinity when nobody can say. */
  rangeAt(r: Run, i: number): { before: number; after: number } | null {
    if (!this.app.clock.live || !this.today(r) || (!this.reported(r) && (this.level() !== 'live' || this.later(r))))
      return null; // one that waits for its cars is told by one time, called an estimate
    const late = this.lateAt(r, i),
      ahead = r.train.calls[i].arr + late - this.secOf(r);
    return range(late / 60, ahead / 60, this.free(r) && !this.roughTo(r, i), this.lateMinutes(r));
  }
  /** The last stop within an hour and how many minutes late the train is likely to be there, if it wins back two or more until then. Further ahead the boards have not been compared. */
  winsBack(r: Run): { i: number; late: number } | null {
    const { calls } = r.train,
      now = this.secOf(r),
      late = this.reportedMinutes(r) ?? 0;
    if (!this.app.clock.live || !this.today(r) || late < 5 || this.cutAt(r) >= 0 || !this.free(r)) return null;
    const i = calls.findLastIndex((c) => !c.pass && c.arr + late * 60 > now && c.arr + late * 60 <= now + 3600);
    if (i < 0 || this.openAt(r, i)) return null;
    const then = this.lateAt(r, i) / 60;
    return late - then >= 2 ? { i, late: then } : null;
  }
  /**
   * Why nobody can say when this train gets to call `i` (or, with `beyond`, to a point after it): '' when its time stands.
   * A delay is a number TRA gives; a closed line or a train that went quiet is not, and no countdown should be shown for it.
   */
  openAt(r: Run, i: number, beyond = false): string {
    if (this.cancelled(r)) return '';
    if (!this.app.clock.live) return this.past.breaks(r, i) ? '沒有紀錄' : '';
    const m = this.incidents.meet(r);
    if (this.watch.silent(r) > 0) return '沒有更新';
    if (this.held(r)) return '受阻';
    if (this.watch.unsure(r) > 0) return '等待回報';
    return this.noticesOn() && m?.s.blocked && (beyond ? i >= m.i0 : i > m.i0) ? '前方不通' : '';
  }
  init() {
    getJson<History>('platform-history.json')
      .then((x) => {
        this.history = x;
        this.app.data.forget();
      })
      .catch(() => undefined);
    this.recall();
    this.onchange();
  }
  /** Takes a visitor's own key into use, or forgets it. */
  useKey(k: { id: string; secret: string } | null) {
    saveKey(k);
    this.feed.useKey();
    this.feed.again();
    this.onchange();
  }
  get ownKey() {
    return !!savedKey();
  }
  /** The last board this browser saw: a page loaded again while the line to the server is down goes on from it. */
  private recall() {
    try {
      const s = JSON.parse(localStorage.getItem(LAST) ?? 'null') as LiveState | null;
      if (s && nowMs() - s.got < LIVE.remembered && s.at <= nowMs() + 60_000) this.take(s);
    } catch {
      /* nothing usable */
    }
  }
  /** Every train drawn: what is known of it, who is in its way. */
  private get fleet(): Fleet<Run> {
    if (!this.fleet_) {
      this.fleet_ = drawnFleet(this, (r) => this.free(r));
      this.planned = '';
    }
    return this.fleet_;
  }
  private planned = '';
  /** Who the timetable has first on each stretch of single track, for today and for last night's trains that are still out. */
  private plan() {
    const today = dateOf(nowMs()),
      { data } = this.app,
      key = `${today}|${[...this.incidents.shared()].join()}`;
    if (key === this.planned || !data.has(today)) return;
    this.planned = key;
    this.fleet.traffic!.single(this.incidents.shared());
    this.fleet.expect([
      ...data
        .day(shift(today, -1))
        .filter((r) => r.train.end > 79200)
        .map((run) => ({ run, add: -86400 })),
      ...data.day(today).map((run) => ({ run, add: 0 })),
    ]);
    this.outlook.order(this.fleet);
  }
  /** Where trains are losing time, as of the newest board. */
  private rough: Rough | null = null;
  /** Nothing announced is in its way, so it makes up time, but for where others are losing some. */
  free(r: Run): boolean {
    return !(this.noticesOn() && this.incidents.meet(r));
  }
  /** Whether trains are losing time anywhere between where it is and call `i`. */
  private roughTo(r: Run, i: number): boolean {
    const { rough } = this,
      { no, calls } = r.train;
    if (!rough) return false;
    for (let j = Math.max(0, this.incidents.seen(r)); j <= i; j++) if (rough(no, calls[j].c)) return true;
    return false;
  }
  /** A new board: every train's report goes to the model. */
  private take(s: LiveState) {
    const { app } = this,
      today = dateOf(nowMs()),
      first = !app.liveState;
    this.watch.hear(s);
    app.liveState = s;
    this.outlook.heard(s);
    this.past.heard(s);
    const trouble = (this.trouble ??= new Trouble(app.data.net)),
      runs = [shift(today, -1), today]
        .flatMap((d) => app.data.day(d))
        .filter((r) => s.trains[r.train.no] && this.owns(r));
    for (const r of runs) {
      const x = s.trains[r.train.no],
        at = x.seen ?? s.at;
      this.fleet.report(r, { t: (at - msOf(r.date, 0)) / 1000, station: x.station, status: x.status, delay: x.delay });
      trouble.add(r.train.no, x.station, x.delay, at / 1000);
    }
    if (s.slips) trouble.hear(s.slips);
    const was = this.rough,
      now = (this.rough = trouble.rough(s.at / 1000));
    if (was || now) for (const r of runs) this.fleet.rough(r, now ? (c) => now(r.train.no, c) : undefined);
    if (first) this.fleet.clear(); // first word on the delays: to their places at once, not waiting there until the timetable catches up
    app.data.liveShift = (r, i, leaving) => this.fleet.lateOn(r, i, leaving);
    this.think();
    // a train that stands since before this page was opened, and trains let through one by one: the service knows
    if (first)
      void this.past.open().then((ran) => {
        if (!ran) return;
        this.outlook.older(ran);
        this.think();
        this.onchange();
      });
  }
  /** What is likely to happen next, and on which tracks. */
  private think() {
    this.plan();
    this.outlook.work(this.fleet);
    this.app.data.refreshLive();
  }
  private board(got: LiveState) {
    const had = this.app.liveState;
    this.fresh = Math.max(LIVE.fresh, got.every * 1.5 + 120_000);
    if (had && got.at < had.at && had.at - got.at < LIVE.stopped) return; // two sources: the older one adds nothing
    const s = keepNewer(had, got);
    if (had && s.at === had.at) {
      this.app.liveState = { ...s, platforms: { ...had.platforms, ...s.platforms } }; // asked again, nothing new yet
      return;
    }
    this.take(s);
    try {
      localStorage.setItem(LAST, JSON.stringify(s));
    } catch {
      /* private mode or no room: it is only for the next visit */
    }
  }
  private hear(n: Notices) {
    if (!n.got) return;
    this.marks.keepMarks(n);
    if (!this.noticesOn()) this.fleet.clear(); // the first word on closed lines and cancelled trains: to their places at once
    this.notices = n;
    this.app.data.forget();
    if (this.app.liveState) this.think();
  }
  private askedFor = new Map<string, number>();
  /** Somebody looks at this train: what TRA's own page says of it today. `done` when there is something new. */
  look(r: Run, done: () => void) {
    const key = `${r.date}/${r.train.no}`,
      now = nowMs();
    if (!this.app.clock.live || !this.today(r) || this.feed.site.fails || !/^\d{1,4}[A-Z]?$/.test(r.train.no)) return;
    if (now - (this.askedFor.get(key) ?? 0) < HUB.train.keep) return;
    this.askedFor.set(key, now);
    askTrain(r.train.no, r.date).then(
      ({ page }) => {
        if (!page || page.date !== r.date) return;
        this.marks.read(r, page);
        this.app.data.forget();
        done();
      },
      () => undefined,
    );
  }
  /** Something is going on that notices may change by the minute. */
  private urgent() {
    return (
      this.told
        .current()
        .some((a) => a.impact === 'blocked' || a.impact === 'single' || a.status === 0 || a.cancelled.length > 0) ||
      Object.keys(this.notices?.cancels ?? {}).length > 0 ||
      this.watch.stalls().length > 0 ||
      this.told.crowds().length > 0
    );
  }
  /** No train should be running now by the timetable (small hours). */
  private quietAt = 0;
  private quietWas = false;
  quiet() {
    const now = nowMs();
    if (now - this.quietAt > 60_000) {
      this.quietAt = now;
      this.quietWas = this.app.data.active(this.app.clock.date, this.app.clock.sec, () => 0).length === 0;
    }
    return this.quietWas;
  }
  /** Seconds late by the last report, nudged to agree with where it says the train is; 0 without one. */
  target(r: Run): number {
    return this.app.clock.live && this.owns(r) ? (this.fleet.fact(r)?.late ?? 0) : 0;
  }
  /** The delay TRA's board gives, in minutes; null if it has not reported this train. */
  reportedMinutes(r: Run): number | null {
    if (!this.app.clock.live) {
      if (!this.past.ahead() || !this.today(r)) return this.past.minutes(r);
      return this.fleet.fact(r) || this.later(r) ? Math.max(0, Math.round(this.past.delayOf(r) / 60)) : null;
    }
    return this.owns(r) ? this.app.liveState!.trains[r.train.no].delay : null;
  }
  /** Has the board heard of this train by the time shown? However long ago: how old the board is, `level` says. */
  reported(r: Run): boolean {
    return this.app.clock.live ? this.owns(r) : this.reportedMinutes(r) !== null;
  }
  /**
   * How far behind its timetable a train is drawn, in seconds. It follows the reports the way a train would (see shared/model/follow.ts),
   * never backwards; one far from its reported place is put there, fading out and in.
   */
  delayOf(r: Run): number {
    if (!this.app.clock.live) return this.past.delayOf(r);
    if (!this.app.liveState || !this.today(r)) return this.stoppedBy(r);
    const { fleet } = this,
      sec = this.secOf(r),
      late = fleet.fact(r)?.late ?? this.later(r)?.late ?? 0;
    if (!fleet.drawn(r) && (sec < r.train.start - 1800 || sec - late > r.train.end + 120)) return late;
    return sec - fleet.at(r, sec, this.app.clock.sec).t;
  }
  /** Without a board there may still be a notice of a closed line: trains wait before it. */
  private stoppedBy(r: Run): number {
    return this.noticesOn() && this.today(r) ? this.incidents.hold(r, this.secOf(r), 0) : 0;
  }
  /** m/s as drawn; undefined when it simply runs to its timetable. */
  speedOf(r: Run): number | undefined {
    if (!this.app.clock.live) return this.past.speedOf(r);
    return this.app.liveState && this.today(r) ? this.fleet_?.speed(r) : undefined;
  }
  /** Until when something is fading, so that the map keeps redrawing. */
  get fadeUntil() {
    return this.fleet_?.fadeUntil ?? 0;
  }
  frame(now: number) {
    if (this.app.liveState) {
      if (!this.app.clock.live) this.fleet.clear(); // looking at another time: start afresh when back at now
      this.fleet.frame(now);
    }
    this.app.data.liveOn = this.app.clock.live && !!this.app.liveState;
    if (now - this.lastCheck > 1000) {
      this.lastCheck = now;
      if (this.app.liveState && this.app.clock.live) this.plan();
      if (!this.app.clock.live) this.past.need();
      // what is still to come today starts from how late the trains are now
      if (this.app.clock.live || (!this.app.liveState && this.app.clock.ms > nowMs()))
        this.feed.tick(
          {
            idle: nowMs() - this.lastInput > LIVE.idle && !this.app.follow,
            quiet: this.quiet(),
            urgent: this.feed.site.fails > 0 && this.urgent(),
          },
          ownOptions(),
        );
    }
  }
  /** Asks again at once, after a change of settings. */
  again() {
    this.feed.again();
    this.onchange();
  }
}
