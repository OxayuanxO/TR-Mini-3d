// Live data at work: decides when to ask, hands each answer to the model (shared/model/fleet.ts), and tells the rest of the page what is known of a train.
import { nowMs } from '../core/now.ts';
import type { App } from '../core/app.ts';
import { dateOf, msOf, shift } from '../core/clock.ts';
import type { Run } from '../core/data.ts';
import { getJson } from '../core/http.ts';
import { BrowserLive, NoLive, savedKey, ServerLive, type LiveOptions, type LiveState, type Notices } from './live.ts';
import { keepNewer, TdxError, usual, type History } from '../../../shared/tdx.ts';
import { Fleet } from '../../../shared/model/fleet.ts';
import { range } from '../../../shared/model/range.ts';
import { Traffic } from '../../../shared/model/traffic.ts';
import { Trouble } from '../../../shared/model/trouble.ts';
import { LIVE } from '../../../shared/config.ts';
import { Incidents } from './incident.ts';
import { Marks } from './marks.ts';
import { Told } from './told.ts';
import { Watch } from './watch.ts';

const LAST = 'tra-last';

export class LiveControl {
  readonly app: App;
  /** Closed or disrupted stretches of line and the trains that run into them. */ incidents: Incidents;
  /** Trains the station boards cancel. */ readonly marks: Marks;
  /** Trains that are silent or stand still. */ readonly watch: Watch;
  /** The notices and news that count now. */ readonly told: Told;
  private fleet_: Fleet<Run> | null = null;
  private trouble: Trouble | null = null;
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
  private lastInput = nowMs();
  onchange: () => void = () => undefined;
  constructor(app: App) {
    this.app = app;
    this.incidents = new Incidents(app);
    this.marks = new Marks(this);
    this.watch = new Watch(this);
    this.told = new Told(this);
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
    app.data.skip = (run) => this.cancelled(run) || this.ended(run) || this.marks.early(run) || this.lapsed(run);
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
    return this.marks.cancelled(r);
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
  /** Minutes late to tell people: TRA's own number wherever there is one. What the drawn train is behind differs for a while, as it stops or catches up to get there. */
  lateMinutes(r: Run): number {
    return this.reportedMinutes(r) ?? Math.round(this.delayOf(r) / 60);
  }
  /** Seconds late it is likely to be when it gets to call `i`: it makes up time where its timetable has some to spare. */
  lateAt(r: Run, i: number): number {
    if (!this.reported(r)) return this.lateMinutes(r) * 60;
    return Math.round(this.fleet.lateAt(r, r.train.calls[i].arr) / 60) * 60;
  }
  /** Between how many minutes before and after that it is likely to come, when this is too far ahead to give one time; null when one will do. `after` is Infinity when nobody can say. */
  rangeAt(r: Run, i: number): { before: number; after: number } | null {
    if (!this.app.clock.live || !this.today(r) || (!this.reported(r) && this.level() !== 'live')) return null;
    const late = this.lateAt(r, i),
      ahead = r.train.calls[i].arr + late - this.secOf(r);
    return range(late / 60, ahead / 60, this.free(r));
  }
  /**
   * Why nobody can say when this train gets to call `i` (or, with `beyond`, to a point after it): '' when its time stands.
   * A delay is a number TRA gives; a closed line or a train that went quiet is not, and no countdown should be shown for it.
   */
  openAt(r: Run, i: number, beyond = false): string {
    if (this.marks.cancelled(r)) return '';
    const m = this.incidents.meet(r);
    if (this.watch.silent(r) > 0) return '沒有更新';
    if (this.held(r)) return '受阻';
    if (this.watch.unsure(r) > 0) return '等待回報';
    return this.noticesOn() && m?.s.blocked && (beyond ? i >= m.i0 : i > m.i0) ? '前方不通' : '';
  }
  options(): LiveOptions {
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
    this.fleet_ = null;
    this.trouble?.clear();
    this.watch.clear();
    this.lastBoard = this.lastNotice = this.retryBoard = this.retryNotice = 0;
    app.live = kind === 'server' ? new ServerLive() : kind === 'tdx' && key ? new BrowserLive(key) : new NoLive();
    if (app.live.kind === 'none') localStorage.removeItem(LAST);
    else this.recall();
    this.onchange();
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
      const { data } = this.app,
        lanes = new Traffic(
          data.net,
          (c) => (data.yards[c]?.t.length ?? 0) > 1,
          (r, i) => data.tracks(r as Run)?.k[i] ?? -1,
        );
      this.fleet_ = new Fleet<Run>(
        {
          floor: (r) => data.floors[r.kind],
          hold: (r, sec, late) =>
            Math.max(
              this.noticesOn() ? this.incidents.hold(r, sec, late) : 0,
              this.watch.frozen(r, sec, late),
              this.watch.pause(r, sec, late),
            ),
          free: (r) => this.free(r),
          still: (r) => this.watch.stuckNow(r),
          aside: (r) => !!this.incidents.broken(r.train.no),
        },
        lanes,
      );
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
  }
  /** Trains near which nothing is wrong, by number, as of the newest board. */
  private calm = new Map<string, boolean>();
  private free(r: Run): boolean {
    return (this.calm.get(r.train.no) ?? true) && !(this.noticesOn() && this.incidents.meet(r));
  }
  /** A new board: every train's report goes to the model. */
  private take(s: LiveState) {
    const { app } = this,
      today = dateOf(nowMs()),
      first = !app.liveState;
    this.watch.compare(app.liveState, s);
    app.liveState = s;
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
    this.calm = new Map(
      runs.map((r) => [r.train.no, trouble.calm(s.trains[r.train.no].station, s.at / 1000, r.train.no)]),
    );
    if (first) this.fleet.clear(); // first word on the delays: to their places at once, not waiting there until the timetable catches up
    app.data.liveShift = (r, i) => (this.reported(r) ? this.fleet.lateAt(r, r.train.calls[i].arr) : 0);
    app.data.refreshLive();
  }
  /**
   * When to ask. Nothing is asked while the page is hidden (animation frames stop), while the clock shows another time, or while no
   * train runs by the timetable. Left alone for ten minutes, and when the month's points are being spent faster than the calendar,
   * the pace slows. TDX's own update time is respected, so the same data is never fetched twice.
   */
  private schedule() {
    const { app } = this,
      now = nowMs();
    if (app.live.kind === 'none' || this.stopped || !app.clock.live) return;
    const quiet = this.quiet(),
      idle = now - this.lastInput > LIVE.idle && !app.follow,
      pace = app.liveState?.pace.factor ?? 1,
      every = this.options().seconds * 1000 * pace * (idle ? 5 : 1);
    this.fresh = Math.max(LIVE.fresh, every * 1.5 + 120_000);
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
            this.take(s);
            this.error = '';
            try {
              localStorage.setItem(LAST, JSON.stringify(s));
            } catch {
              /* private mode or no room: it is only for the next visit */
            }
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
      this.told
        .current()
        .some((a) => a.impact === 'blocked' || a.impact === 'single' || a.status === 0 || a.cancelled.length > 0) ||
      Object.keys(this.notices?.cancels ?? {}).length > 0 ||
      this.watch.stalls().length > 0 ||
      this.told.crowds().length > 0;
    const gap = urgent ? LIVE.noticesUrgent * pace : LIVE.noticesEvery * pace * (idle ? 3 : 1) * (quiet ? 3 : 1);
    if (!this.busyNotice && now >= this.lastNotice + gap && now >= this.retryNotice) {
      this.busyNotice = true;
      this.lastNotice = now;
      app.live
        .notices(gap - 10_000)
        .then(
          (n) => {
            this.marks.keepMarks(n);
            if (!this.noticesOn()) this.fleet.clear(); // the first word on closed lines and cancelled trains: to their places at once
            this.notices = n;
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
      this.retryNotice = nowMs() + 120_000;
    } else {
      this.error = m;
      this.retryBoard = nowMs() + 30_000;
    }
  }
  /** No train should be running now by the timetable (small hours). */
  private quietAt = 0;
  private quietWas = false;
  private quiet() {
    const now = nowMs();
    if (now - this.quietAt > 60_000) {
      this.quietAt = now;
      this.quietWas = this.app.data.active(this.app.clock.date, this.app.clock.sec, () => 0).length === 0;
    }
    return this.quietWas;
  }
  /** Seconds late by the last report, nudged to agree with where it says the train is; 0 without one. */
  target(r: Run): number {
    return this.reported(r) ? (this.fleet.fact(r)?.late ?? 0) : 0;
  }
  /** The delay TRA's board gives, in minutes; null if it has not reported this train. */
  reportedMinutes(r: Run): number | null {
    return this.reported(r) ? this.app.liveState!.trains[r.train.no].delay : null;
  }
  /** Has the live board heard of this train today? However long ago: how old the board is, `level` says. */
  reported(r: Run) {
    return this.app.clock.live && this.owns(r);
  }
  /**
   * How far behind its timetable a train is drawn, in seconds. It follows the reports the way a train would (see shared/model/follow.ts),
   * never backwards; one far from its reported place is put there, fading out and in.
   */
  delayOf(r: Run): number {
    if (!this.app.clock.live || !this.app.liveState || !this.today(r)) return this.stoppedBy(r);
    const { fleet } = this,
      sec = this.secOf(r),
      fact = fleet.fact(r);
    if (!fleet.drawn(r)) {
      if (sec < r.train.start - 1800) return fact?.late ?? 0;
      if (sec - (fact?.late ?? 0) > r.train.end + 120) return fact?.late ?? 0;
    }
    return sec - fleet.at(r, sec, this.app.clock.sec).t;
  }
  /** Without a board there may still be a notice of a closed line: trains wait before it. */
  private stoppedBy(r: Run): number {
    return this.noticesOn() && this.today(r) ? this.incidents.hold(r, this.secOf(r), 0) : 0;
  }
  /** m/s as drawn; undefined when it simply runs to its timetable. */
  speedOf(r: Run): number | undefined {
    return this.app.clock.live && this.app.liveState && this.today(r) ? this.fleet_?.speed(r) : undefined;
  }
  /** Until when something is fading, so that the map keeps redrawing. */
  get fadeUntil() {
    return this.fleet_?.fadeUntil ?? 0;
  }
  frame(now: number) {
    this.last = now;
    if (this.app.liveState) {
      if (!this.app.clock.live) this.fleet.clear(); // looking at another time: start afresh when back at now
      this.fleet.frame(now);
    }
    this.app.data.liveOn = this.app.clock.live && !!this.app.liveState;
    if (now - this.lastCheck > 1000) {
      this.lastCheck = now;
      if (this.app.liveState && this.app.clock.live) this.plan();
      this.schedule();
    }
  }
  /** Why polling is slower than chosen, if it is. */
  private slow(): string {
    const { app } = this;
    if (this.quiet()) return '目前沒有列車行駛，暫停查詢誤點';
    if (nowMs() - this.lastInput > LIVE.idle && !app.follow) return '一段時間沒有操作，放慢查詢';
    return app.liveState?.pace.why ?? '';
  }
  status(): { text: string; warn: boolean } {
    const { app } = this,
      s = app.liveState,
      at = (ms: number) => new Date(ms + 288e5).toISOString().slice(11, 16);
    if (app.live.kind === 'none') return { text: app.live.label, warn: false };
    if (!app.clock.live) return { text: '不是現在的時刻，未套用即時資料', warn: false };
    if (!s) {
      if (this.error) return { text: `${this.error}，目前依時刻表推測`, warn: true };
      return { text: this.quiet() ? '目前沒有列車行駛' : '正在取得即時資料', warn: false };
    }
    const level = this.level();
    if (level === 'held') return { text: `即時資料中斷，沿用 ${at(s.at)} 的誤點`, warn: true };
    if (level === 'off') return { text: `離線推測，最後一次即時資料是 ${at(s.at)}`, warn: true };
    const why = this.slow();
    return { text: `即時誤點 ${at(s.at)} 更新${why ? `（${why}）` : ''}`, warn: false };
  }
  /** Asks again at once, after a change of settings. */
  again() {
    this.lastBoard = 0;
    this.onchange();
  }
  /** Platforms seen so far, to be saved as a file (local edition). */
  habits(): History | null {
    return this.history && Object.keys(this.history.items).length ? this.history : null;
  }
}
