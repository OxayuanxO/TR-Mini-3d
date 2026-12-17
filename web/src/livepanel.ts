// Turns a live source on and off, decides when to ask it, applies delays, platforms and notices, and holds the settings panel.
import { h } from './dom.ts';
import type { App } from './app.ts';
import { dateOf, msOf, shift } from './clock.ts';
import type { Run } from './data.ts';
import { getJson } from './http.ts';
import { BrowserLive, NoLive, saveKey, savedKey, ServerLive, usageText, type LiveOptions, type LiveState, type Notices } from './live.ts';
import { dayNow, TdxError, usual, type Alert, type History } from '../../shared/tdx.ts';
import { download } from './correct.ts';
import { welcome } from './welcome.ts';
import { Incidents } from './incident.ts';

const FRESH = 5 * 60_000; // older than this, live data no longer moves trains
const JUMP = 600; // seconds of timetable: past this, a train is put in its new place at once
const NOTICE_FRESH = 20 * 60_000, NOTICE_EVERY = 5 * 60_000, NOTICE_URGENT = 2 * 60_000, IDLE = 10 * 60_000;
/** Notices name trains by number, which repeat daily: a notice speaks for the service dates it covers, today if it gives none. */
const covers = (a: Alert, date: string) => { const from = a.start === null ? dayNow() : dayNow(a.start), to = a.end === null ? (a.start === null ? dayNow() : from) : dayNow(a.end); const d = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}`; return d >= from && d <= to; };

/** Trains the board shows standing still near one another, with no notice about them yet. */
export interface Stall { where: string[]; runs: { run: Run; min: number; silent: boolean }[] }

export class LiveControl {
  private app: App; private serverReady = false; private history: History | null = null; private error = ''; private last = 0;
  notices: Notices | null = null; noticeError = '';
  private lastBoard = 0; private lastNotice = 0; private retryBoard = 0; private retryNotice = 0; private busyBoard = false; private busyNotice = false; private lastCheck = 0; private stopped = false; private lastInput = Date.now();
  onchange: () => void = () => undefined;
  /** Closed or disrupted stretches of line and the trains that run into them. */
  incidents: Incidents;
  constructor(app: App) {
    this.app = app; this.incidents = new Incidents(app);
    // Order of trust after hand corrections: live board, then what was seen before.
    app.data.hinter = (t, i) => {
      const c = t.calls[i], y = app.data.yards[c.c], key = `${c.c}|${t.no}`, live = this.active() ? app.liveState!.platforms[key] : undefined, past = live ? null : usual(this.history, key), p = live ?? past;
      if (!p || !y) return null;
      const tracks = y.t.flatMap((x, k) => (x.slice(1).some((r) => r.split('、').includes(p)) ? [k] : []));
      return tracks.length ? { tracks, src: live ? 'live' : 'history', weight: live ? 50000 : 8000 } : null;
    };
    app.data.livePlatform = (run, i) => (this.active() && this.today(run) ? app.liveState!.platforms[`${run.train.calls[i].c}|${run.train.no}`] ?? null : null);
    app.data.skip = (run) => this.cancelled(run);
    app.data.dim = (run) => this.held(run);
    for (const e of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(e, () => { this.lastInput = Date.now(); }, { passive: true, capture: true });
  }
  /**
   * Whether live data by train number speaks for this run: today's, or yesterday's if it ran past midnight by the timetable or,
   * running late, the board still reports it (a train due in at 23:56 and fifty minutes late is still out there).
   */
  today(r: Run) {
    const now = dateOf(Date.now());
    if (r.date === now) return true;
    return r.date === shift(now, -1) && (r.train.end > 86400 || this.owns(r));
  }
  /**
   * Whether the board's record for this number is this run's and not the same number's run of another day: its time at the
   * reported station, plus the delay, is within three hours of the report. A stuck train keeps last night's record past midnight.
   */
  owns(r: Run): boolean {
    const s = this.app.liveState, x = s?.trains[r.train.no]; if (!s || !x) return false;
    const now = dateOf(Date.now()); if (r.date !== now && r.date !== shift(now, -1)) return false;
    const c = r.train.calls.find((k) => k.c === x.station);
    if (!c) return r.date === now || r.train.end > 86400;
    return Math.abs(msOf(r.date, c.dep) + x.delay * 60_000 - (x.seen ?? s.at)) < 3 * 3600e3;
  }
  /** Delays only make sense when the clock shows the present. */
  active() { const { liveState: s, clock } = this.app; return !!s && clock.live && Date.now() - s.got < FRESH; }
  /** Notices too: looking back at another time, nothing is struck out. */
  noticesOn() { return !!this.notices && this.app.clock.live && Date.now() - this.notices.got < NOTICE_FRESH; }
  current(): Alert[] { return this.noticesOn() ? this.notices!.list : []; }
  /** A train that a current notice says does not run today. */
  cancelled(r: Run) { return this.noticesOn() && this.today(r) && (this.notices!.list.some((a) => a.cancelled.includes(r.train.no) && (covers(a, r.date) || covers(a, dateOf(Date.now())))) || this.boardOff(r)); }
  /** Stations where TRA's own boards show this train as cancelled. */
  offAt(r: Run): string[] { return this.noticesOn() && this.today(r) ? this.notices!.cancels?.[r.train.no] ?? [] : []; }
  /** Taken off the map on the boards' word only when it is not running: cancelled at its origin, or not on the live board and cancelled at its next stop. */
  private boardOff(r: Run) {
    const at = this.offAt(r); if (!at.length) return false;
    const { calls } = r.train, sec = this.app.clock.sec + (r.date === this.app.clock.date ? 0 : 86400), next = calls.find((c) => !c.pass && c.arr >= sec);
    return at.includes(calls[0].c) || (!this.reported(r) && !!next && at.includes(next.c));
  }
  /** Placed by the timetable but held back from a closed stretch, or where TRA last saw it: where it really is, nobody has said. */
  held(r: Run) { return this.holdOf(r) > 0; }
  private holdOf(r: Run) { const sec = this.app.clock.sec + (r.date === this.app.clock.date ? 0 : 86400), live = this.active() && this.owns(r) ? this.target(r) : 0; return Math.max(this.noticesOn() ? this.incidents.hold(r, sec, live) : 0, this.frozen(r, sec, live)); }
  /**
   * Minutes since TRA's board last updated this train while it goes on updating the others (it updates stopped trains every
   * minute too), 0 if it is not silent. A silent train has stopped somewhere it cannot report from; why, the board does not say.
   */
  silent(r: Run): number {
    if (!this.active() || !this.owns(r)) return 0;
    const s = this.app.liveState!, x = s.trains[r.train.no], m = x?.seen ? (s.at - x.seen) / 60_000 : 0;
    if (m < 10 || m > 360) return 0;
    // the board stops following some trains a few stations short of their end (七堵 for 基隆): those have arrived
    const { calls } = r.train, i = calls.findIndex((c) => c.c === x.station), next = calls[i + 1];
    if (i < 0 || !next || calls.length - 1 - i <= 2 || calls.at(-1)!.arr - calls[i].dep <= 15 * 60) return 0;
    // and does not follow trains onto lines it has no eyes on (平溪線 trains are last seen at 三貂嶺, every day)
    if (!this.follows(next.c)) return 0;
    // silent is not enough: an express on a long run can go quiet too. It must be ten minutes overdue at the next station.
    return s.at - (msOf(r.date, next.arr) + x.delay * 60_000) >= 10 * 60_000 ? Math.floor(m) : 0;
  }
  /** Stations the board has reported a train at, in any board this session. */
  private tracked = new Set<string>();
  /**
   * Whether the board follows trains at this station: it has reported one there, or it reports trains at three or more stations of
   * a line this station belongs to that no other line shares (all of them, for a line with fewer). Learned from the board, so a
   * line it starts or stops following is handled without a list of lines.
   */
  follows(code: string): boolean {
    if (this.tracked.has(code)) return true;
    if (this.followSize !== this.tracked.size) { this.followSize = this.tracked.size; this.followed.clear(); }
    let v = this.followed.get(code);
    if (v === undefined) {
      const lines = this.app.data.net.data.lines, on = (c: string) => lines.filter((l) => l.stops.some(([d]) => d === c)).length;
      v = lines.some((l) => { if (!l.stops.some(([c]) => c === code)) return false; const own = l.stops.map(([c]) => c).filter((c) => on(c) === 1), seen = own.filter((c) => this.tracked.has(c)).length; return own.length > 0 && seen >= Math.min(3, own.length); });
      this.followed.set(code, v);
    }
    return v;
  }
  private followed = new Map<string, boolean>(); private followSize = -1;
  /** A silent train waits where it was last seen: at that station, or a minute out of it if it had left. Not at its last stop. */
  private frozen(r: Run, sec: number, live: number) {
    if (!this.silent(r)) return 0;
    const x = this.app.liveState!.trains[r.train.no], { calls } = r.train, i = calls.findIndex((c) => c.c === x.station);
    if (i < 0 || i >= calls.length - 1) return 0;
    const limit = x.status === 2 ? Math.min(calls[i].dep + 60, calls[i + 1].arr - 30) : calls[i].dep;
    return Math.max(0, sec - live - limit);
  }
  /** "臺鐵看板 23:02 回報它離開隆田後，已 68 分鐘沒有更新", or ''. */
  silentText(r: Run): string {
    const m = this.silent(r); if (!m) return '';
    const x = this.app.liveState!.trains[r.train.no], at = new Date(x.seen! + 288e5).toISOString().slice(11, 16), name = this.app.name(x.station);
    return `臺鐵看板 ${at} 回報它${x.status === 2 ? `離開${name}` : x.status === 1 ? `停在${name}` : `正進入${name}`}後，已 ${m} 分鐘沒有更新`;
  }
  /** Seconds the hold adds, for the boards. */
  heldFor(r: Run) { return this.noticesOn() ? this.holdOf(r) : 0; }
  partly(r: Run) { return this.noticesOn() && this.today(r) && this.notices!.list.some((a) => a.partial.includes(r.train.no) && covers(a, dateOf(Date.now()))); }
  forTrain(r: Run): Alert[] { if (!this.noticesOn() || !this.today(r)) return []; const m = this.incidents.meet(r); return this.notices!.list.filter((a) => (a.trains.includes(r.train.no) && covers(a, dateOf(Date.now()))) || m?.s.alert.id === a.id); }
  forStation(code: string): Alert[] {
    const lines = this.app.data.net.data.lines, inside = (s: { a: string; b: string }) => lines.some((l) => { const i = l.stops.findIndex(([c]) => c === s.a), j = l.stops.findIndex(([c]) => c === s.b), k = l.stops.findIndex(([c]) => c === code); return i >= 0 && j >= 0 && k >= Math.min(i, j) && k <= Math.max(i, j); });
    return this.current().filter((a) => a.stations.includes(code) || a.sections.some(inside));
  }
  private options(): LiveOptions { try { return { seconds: 60, platforms: false, ...JSON.parse(localStorage.getItem('tra-live') ?? '{}') }; } catch { return { seconds: 60, platforms: false }; } }
  get serverHasKey() { return this.serverReady; }
  async init() {
    getJson<History>('platform-history.json').then((x) => { this.history = x; this.app.data.forget(); }).catch(() => undefined);
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) try {
      const s = (await (await fetch('/api/status')).json()) as { live?: boolean }; this.serverReady = !!s.live;
      const x = (await (await fetch('/api/platform-history')).json()) as History; if (Object.keys(x.items ?? {}).length) { this.history = x; this.app.data.forget(); }
    } catch { /* static hosting or dev server: no local service */ }
    this.use(this.serverReady ? 'server' : savedKey() ? 'tdx' : 'none');
  }
  use(kind: 'none' | 'server' | 'tdx') {
    const { app } = this, key = savedKey();
    app.liveState = null; this.notices = null; this.error = this.noticeError = ''; this.stopped = false; app.data.liveShift = null; app.data.forget(); this.drawn.clear(); this.stuck.clear(); this.still.clear(); this.carry.clear(); this.tracked.clear();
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
    const { app } = this, now = Date.now();
    if (app.live.kind === 'none' || this.stopped || !app.clock.live) return;
    const quiet = this.quiet(), idle = now - this.lastInput > IDLE && !app.follow, pace = app.liveState?.pace.factor ?? 1, every = this.options().seconds * 1000 * pace * (idle ? 5 : 1);
    const next = app.liveState?.next ?? 0, due = Math.max(this.lastBoard + every, Math.min(next + 3000, this.lastBoard + every * 4));
    if (!quiet && !this.busyBoard && now >= due && now >= this.retryBoard) {
      this.busyBoard = true; this.lastBoard = now;
      app.live.board(every - 5000, this.options().platforms).then((s) => { this.compare(app.liveState, s); for (const x of Object.values(s.trains)) this.tracked.add(x.station); app.liveState = s; this.error = ''; app.data.liveShift = (r) => (this.today(r) ? this.target(r) : 0); app.data.refreshLive(); }, (e) => this.failed(e, false)).finally(() => { this.busyBoard = false; this.onchange(); });
    }
    // while a line is closed or trains are cancelled, notices change by the minute: ask every two minutes (TDX's own update cycle)
    const urgent = this.current().some((a) => a.impact === 'blocked' || a.impact === 'single' || a.status === 0 || a.cancelled.length > 0) || Object.keys(this.notices?.cancels ?? {}).length > 0 || this.stalls().length > 0;
    const gap = urgent ? NOTICE_URGENT * pace : NOTICE_EVERY * pace * (idle ? 3 : 1) * (quiet ? 3 : 1);
    if (!this.busyNotice && now >= this.lastNotice + gap && now >= this.retryNotice) {
      this.busyNotice = true; this.lastNotice = now;
      app.live.notices(gap - 10_000).then((n) => { this.notices = n; this.noticeError = ''; app.data.forget(); }, (e) => this.failed(e, true)).finally(() => { this.busyNotice = false; this.onchange(); });
    }
  }
  private failed(e: unknown, notice: boolean) {
    const m = e instanceof TdxError ? e.message : '連不上即時資料', fatal = e instanceof TdxError && e.fatal;
    if (fatal) { this.stopped = true; this.error = m; this.app.toast(m); return; }
    if (notice) { this.noticeError = m; this.retryNotice = Date.now() + 120_000; } else { this.error = m; this.retryBoard = Date.now() + 30_000; }
  }
  /** No train should be running now by the timetable (small hours). */
  private quietAt = 0; private quietWas = false;
  private quiet() { const now = Date.now(); if (now - this.quietAt > 60_000) { this.quietAt = now; this.quietWas = this.app.data.active(this.app.clock.date, this.app.clock.sec, () => 0).length === 0; } return this.quietWas; }
  /** Reported delay in seconds, nudged (at most 90 s) to agree with the reported station status. */
  private target(r: Run): number {
    const s = this.app.liveState, x = s?.trains[r.train.no];
    if (!s || !x || !this.owns(r)) return 0;
    let d = x.delay * 60;
    const c = r.train.calls.find((k) => k.c === x.station), seen = ((s.at + 288e5) % 864e5) / 1000 + (r.date === dateOf(s.at) ? 0 : 86400);
    if (c) { const t = seen - d, want = x.status === 2 ? Math.max(t, c.dep) : x.status === 1 ? Math.min(Math.max(t, c.arr), c.dep) : Math.min(t, c.arr); if (Math.abs(want - t) <= 90) d = seen - want; }
    return Math.max(0, d);
  }
  /** The delay TRA's board gives, in minutes; null if it has not reported this train. */
  reportedMinutes(r: Run): number | null { return this.reported(r) ? this.app.liveState!.trains[r.train.no].delay : null; }
  /** Has the live board heard of this train today? */
  reported(r: Run) { return this.active() && this.owns(r); }
  /**
   * Where along its timetable a train is drawn, as a delay. Reports come once a minute and a held train's delay grows in steps, so
   * drawn straight it would run on and then back up. Instead a train never drives backwards: when the delay grows a little it stops
   * and waits for the timetable to catch up; when it grows by more than ten minutes it is moved there at once; when it shrinks it
   * catches up at most five times faster than real time. A train the board keeps reporting at the same station with a growing delay
   * is not moving at all, so it stays put until a report says otherwise.
   */
  delayOf(r: Run): number {
    if (!this.today(r)) return 0;
    const memo = this.drawn.get(r.key), carried = this.carry.get(r.key);
    if (!this.active() && !this.noticesOn() && carried === undefined) return 0;
    if (memo && memo.frame === this.frameNo) return memo.delay;
    const owned = this.active() && this.owns(r), live = owned ? this.target(r) : 0, sec = this.app.clock.sec + (r.date === this.app.clock.date ? 0 : 86400);
    const hold = Math.max(this.noticesOn() ? this.incidents.hold(r, sec, live) : 0, this.frozen(r, sec, live));
    // the line reopens: a train that waited leaves now, as late as it waited, until the board says how late it is
    if (owned) this.carry.delete(r.key); else if (hold === 0 && memo && memo.hold > 0) this.carry.set(r.key, memo.delay);
    const want = Math.max(live + hold, owned ? 0 : this.carry.get(r.key) ?? 0), aim = sec - want;
    // a big correction (the first notice, a board that had not caught up) is a move to the right place, not a drive backwards
    const t = memo === undefined || memo.t - aim > JUMP ? aim : aim < memo.t || this.stuck.has(r.train.no) ? memo.t : Math.min(aim, memo.t + this.step);
    this.drawn.set(r.key, { frame: this.frameNo, t, delay: sec - t, hold });
    return sec - t;
  }
  /** Delays kept for trains let go from a closed line that the board does not report: they leave late, they do not race. */
  private carry = new Map<string, number>();
  /** Trains the last two reports put at the same station with a growing delay. */
  stuckNow(r: Run) { return this.active() && this.owns(r) && this.stuck.has(r.train.no); }
  private still = new Map<string, number>();
  /** Minutes the board has shown this train standing at one place with its delay growing; 0 if it is moving. */
  stillFor(r: Run): number { if (!this.active() || !this.owns(r)) return 0; const from = this.still.get(r.train.no); return from === undefined ? 0 : Math.floor((this.app.liveState!.at - from) / 60_000); }
  /**
   * Trouble the board shows before any notice does: trains standing still for five minutes or more and at least ten minutes late,
   * or silent, grouped by where they stand (within three stations on a line). A group counts if it has two trains, or one silent
   * one. Trains a current notice already accounts for are left out. Facts from TRA's board; the grouping is ours.
   */
  stalls(): Stall[] {
    if (!this.active()) return [];
    const key = `${this.app.liveState!.at}|${this.notices?.got ?? ''}`;
    if (key !== this.stallKey) { this.stallKey = key; this.stallList = this.findStalls(); }
    return this.stallList;
  }
  private stallKey = ''; private stallList: Stall[] = [];
  private findStalls(): Stall[] {
    const { app } = this, s = app.liveState!, lines = app.data.net.data.lines, today = dateOf(Date.now()), found: { run: Run; min: number; silent: boolean; line: number; k: number; c: string }[] = [];
    for (const d of [shift(today, -1), today]) for (const run of app.data.day(d)) {
      const x = s.trains[run.train.no]; if (!x || !this.owns(run) || this.cancelled(run) || this.incidents.meet(run)) continue;
      const quiet = this.silent(run), still = this.stillFor(run);
      if (!(quiet || (still >= 5 && x.delay >= 10)) || (quiet && run.train.calls.at(-1)!.c === x.station)) continue;
      const line = lines.findIndex((l) => l.stops.some(([c]) => c === x.station)), k = line < 0 ? -1 : lines[line].stops.findIndex(([c]) => c === x.station);
      if (!found.some((f) => f.run.train.no === run.train.no)) found.push({ run, min: quiet || still, silent: !!quiet, line, k, c: x.station });
    }
    found.sort((a, b) => a.line - b.line || a.k - b.k);
    const groups: (typeof found)[] = [];
    for (const f of found) { const g = groups.at(-1), last = g?.at(-1); if (g && last && f.line >= 0 && last.line === f.line && f.k - last.k <= 3) g.push(f); else groups.push([f]); }
    return groups.filter((g) => g.length >= 2 || g.some((f) => f.silent)).map((g) => ({ where: [...new Set(g.map((f) => f.c))], runs: g.map(({ run, min, silent }) => ({ run, min, silent })) }));
  }
  private drawn = new Map<string, { frame: number; t: number; delay: number; hold: number }>(); private frameNo = 0; private step = 0; private stuck = new Set<string>();
  /** Called with each new board: compares it with the one before. */
  private compare(prev: LiveState | null, next: LiveState) {
    if (!prev || prev.at === next.at) return;
    this.stuck = new Set(Object.entries(next.trains).flatMap(([no, x]) => { const o = prev.trains[no]; return o && o.station === x.station && x.delay > o.delay ? [no] : []; }));
    // how long each has stood still: kept while it stays at the same place with a delay that does not shrink
    for (const [no, x] of Object.entries(next.trains)) { const o = prev.trains[no]; if (!o || o.station !== x.station || x.delay < o.delay || (x.delay === o.delay && !this.still.has(no))) this.still.delete(no); else if (this.stuck.has(no) && !this.still.has(no)) this.still.set(no, prev.at); }
    for (const no of this.still.keys()) if (!next.trains[no]) this.still.delete(no);
  }
  frame(now: number) {
    this.frameNo++; this.step = Math.min(1, (now - this.last) / 1000) * 6; this.last = now;
    if (!this.app.clock.live) this.drawn.clear(); // looking at another time: start afresh when back at now
    this.app.data.liveOn = this.active();
    if (now - this.lastCheck > 1000) { this.lastCheck = now; this.schedule(); }
  }
  /** Why polling is slower than chosen, if it is. */
  private slow(): string {
    const { app } = this;
    if (this.quiet()) return '目前沒有列車行駛，暫停查詢誤點';
    if (Date.now() - this.lastInput > IDLE && !app.follow) return '一段時間沒有操作，放慢查詢';
    return app.liveState?.pace.why ?? '';
  }
  status(): { text: string; warn: boolean } {
    const { app } = this, s = app.liveState;
    if (app.live.kind === 'none') return { text: app.live.label, warn: false };
    if (this.error) return { text: `${this.error}，目前顯示時刻表`, warn: true };
    if (!app.clock.live) return { text: '不是現在的時刻，未套用即時資料', warn: false };
    if (!s) return { text: this.quiet() ? '目前沒有列車行駛' : '正在取得即時資料', warn: false };
    if (!this.active()) return { text: '即時資料已過期，目前顯示時刻表', warn: true };
    const why = this.slow();
    return { text: `即時誤點 ${new Date(s.at + 288e5).toISOString().slice(11, 16)} 更新${why ? `（${why}）` : ''}`, warn: false };
  }
  /** The two fields and buttons that hold a visitor's own key; shared by the settings panel and the welcome screen. */
  keyForm(done: () => void): HTMLElement {
    const { app } = this, key = savedKey(), id = h('input', { type: 'text', value: key?.id ?? '', autocomplete: 'off', spellcheck: false, name: 'tdx-id', placeholder: '例如 abc123-1a2b3c4d-…' }), secret = h('input', { type: 'password', value: key?.secret ?? '', autocomplete: 'off', name: 'tdx-secret' });
    return h('form.key', { onsubmit: (e: Event) => { e.preventDefault(); const k = { id: id.value.trim(), secret: secret.value.trim() }; if (!k.id || !k.secret) return app.toast('請填入 Client ID 和 Client Secret'); saveKey(k); this.use('tdx'); app.toast('已開啟即時資料，幾秒內會出現誤點'); done(); } },
      h('label', {}, 'Client ID', id), h('label', {}, 'Client Secret', secret),
      h('div.actions', {}, h('button.primary', { type: 'submit' }, '開啟即時資料'), key ? h('button.second', { type: 'button', onclick: () => { saveKey(null); id.value = secret.value = ''; this.use('none'); app.toast('已清除這個瀏覽器的金鑰'); done(); } }, '清除金鑰') : null));
  }
  panel() {
    const { app } = this, o = this.options(), save = (x: Partial<LiveOptions>) => { localStorage.setItem('tra-live', JSON.stringify({ ...this.options(), ...x })); this.lastBoard = 0; this.onchange(); };
    const usage = h('p.note');
    const tick = () => { const s = app.liveState, t = `${this.status().text}${s ? `。${usageText(s)}` : ''}${this.noticeError ? `。營運公告：${this.noticeError}` : ''}`; if (usage.textContent !== t) usage.textContent = t; };
    tick();
    app.open('即時資料', h('div.live', {}, usage,
      this.serverReady ? h('p', {}, '本機伺服器已設定金鑰，會自動提供即時誤點與營運公告。') : h('div', {},
        h('p', {}, '填入自己的 TDX 金鑰就能看到即時誤點、營運通阻公告與停駛班次。金鑰只存在這個瀏覽器，只會送往 TDX。在共用電腦上請記得清除。'),
        this.keyForm(() => this.panel()), h('p.note', {}, h('button.link', { type: 'button', onclick: () => welcome(app, this, 'guide') }, '怎麼申請金鑰？'))),
      h('label', {}, '誤點查詢間隔', h('select', { onchange: (e: Event) => save({ seconds: +(e.target as HTMLSelectElement).value }) }, ...[[60, '60 秒'], [120, '2 分鐘'], [300, '5 分鐘']].map(([v, t]) => h('option', { value: String(v), selected: o.seconds === v }, String(t))))),
      h('label.switch', {}, h('input', { type: 'checkbox', checked: o.platforms, onchange: (e: Event) => save({ platforms: (e.target as HTMLInputElement).checked }) }), '同時查詢月台看板（用量約加倍；目前 TDX 多半沒有月台資料）'),
      h('p.note', {}, '為了讓免費額度撐過整個月：只在頁面看得到、時間軸停在「現在」時查詢；深夜沒有列車時暫停；十分鐘沒有操作會放慢；同一個瀏覽器開多個分頁只查一次；本月用量超前時自動拉長間隔。營運公告每 5 分鐘查一次。免費額度每月 3 點，以 60 秒查一次估算，大約夠看 50 小時（不含閒置與深夜放慢省下的部分）。'),
      this.serverReady ? h('button.second', { type: 'button', onclick: () => { if (this.history && Object.keys(this.history.items).length) download('platform-history.json', this.history); else app.toast('還沒有累積到月台紀錄'); } }, '匯出慣用月台') : null), { id: 'live', tick });
  }
}
