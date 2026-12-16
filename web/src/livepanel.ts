// Turns a live source on and off, decides when to ask it, applies delays, platforms and notices, and holds the settings panel.
import { h } from './dom.ts';
import type { App } from './app.ts';
import { dateOf, shift } from './clock.ts';
import type { Run } from './data.ts';
import { getJson } from './http.ts';
import { BrowserLive, NoLive, saveKey, savedKey, ServerLive, usageText, type LiveOptions, type LiveState, type Notices } from './live.ts';
import { dayNow, TdxError, usual, type Alert, type History } from '../../shared/tdx.ts';
import { download } from './correct.ts';
import { welcome } from './welcome.ts';

const FRESH = 5 * 60_000; // older than this, live data no longer moves trains
const NOTICE_FRESH = 20 * 60_000, NOTICE_EVERY = 5 * 60_000, IDLE = 10 * 60_000;
/** Notices name trains by number, which repeat daily: a notice speaks for the service dates it covers, today if it gives none. */
const covers = (a: Alert, date: string) => { const from = a.start === null ? dayNow() : dayNow(a.start), to = a.end === null ? (a.start === null ? dayNow() : from) : dayNow(a.end); const d = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}`; return d >= from && d <= to; };

export class LiveControl {
  private app: App; private serverReady = false; private history: History | null = null; private error = ''; private shown = new Map<string, number>(); private last = 0;
  notices: Notices | null = null; noticeError = '';
  private lastBoard = 0; private lastNotice = 0; private retryBoard = 0; private retryNotice = 0; private busyBoard = false; private busyNotice = false; private lastCheck = 0; private stopped = false; private lastInput = Date.now();
  onchange: () => void = () => undefined;
  constructor(app: App) {
    this.app = app;
    // Order of trust after hand corrections: live board, then what was seen before.
    app.data.hinter = (t, i) => {
      const c = t.calls[i], y = app.data.yards[c.c], key = `${c.c}|${t.no}`, live = this.active() ? app.liveState!.platforms[key] : undefined, past = live ? null : usual(this.history, key), p = live ?? past;
      if (!p || !y) return null;
      const tracks = y.t.flatMap((x, k) => (x.slice(1).some((r) => r.split('、').includes(p)) ? [k] : []));
      return tracks.length ? { tracks, src: live ? 'live' : 'history', weight: live ? 50000 : 8000 } : null;
    };
    app.data.livePlatform = (run, i) => (this.active() && this.today(run) ? app.liveState!.platforms[`${run.train.calls[i].c}|${run.train.no}`] ?? null : null);
    app.data.skip = (run) => this.cancelled(run);
    for (const e of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(e, () => { this.lastInput = Date.now(); }, { passive: true, capture: true });
  }
  private today(r: Run) { const now = dateOf(Date.now()); return r.date === now || (r.date === shift(now, -1) && r.train.end > 86400); }
  /** Delays only make sense when the clock shows the present. */
  active() { const { liveState: s, clock } = this.app; return !!s && clock.live && Date.now() - s.got < FRESH; }
  /** Notices too: looking back at another time, nothing is struck out. */
  noticesOn() { return !!this.notices && this.app.clock.live && Date.now() - this.notices.got < NOTICE_FRESH; }
  current(): Alert[] { return this.noticesOn() ? this.notices!.list : []; }
  /** A train that a current notice says does not run today. */
  cancelled(r: Run) { return this.noticesOn() && this.today(r) && this.notices!.list.some((a) => a.cancelled.includes(r.train.no) && (covers(a, r.date) || covers(a, dateOf(Date.now())))); }
  partly(r: Run) { return this.noticesOn() && this.today(r) && this.notices!.list.some((a) => a.partial.includes(r.train.no) && covers(a, dateOf(Date.now()))); }
  forTrain(r: Run): Alert[] { return this.noticesOn() && this.today(r) ? this.notices!.list.filter((a) => a.trains.includes(r.train.no) && covers(a, dateOf(Date.now()))) : []; }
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
    app.liveState = null; this.notices = null; this.error = this.noticeError = ''; this.stopped = false; app.data.liveShift = null; app.data.forget();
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
      app.live.board(every - 5000, this.options().platforms).then((s) => { app.liveState = s; this.error = ''; app.data.liveShift = (r) => (this.today(r) ? this.target(r) : 0); app.data.refreshLive(); }, (e) => this.failed(e, false)).finally(() => { this.busyBoard = false; this.onchange(); });
    }
    const gap = NOTICE_EVERY * pace * (idle ? 3 : 1) * (quiet ? 3 : 1);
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
    if (!s || !x) return 0;
    let d = x.delay * 60;
    const c = r.train.calls.find((k) => k.c === x.station), seen = ((s.at + 288e5) % 864e5) / 1000 + (r.date === dateOf(s.at) ? 0 : 86400);
    if (c) { const t = seen - d, want = x.status === 2 ? Math.max(t, c.dep) : x.status === 1 ? Math.min(Math.max(t, c.arr), c.dep) : Math.min(t, c.arr); if (Math.abs(want - t) <= 90) d = seen - want; }
    return Math.max(0, d);
  }
  /** Has the live board heard of this train today? */
  reported(r: Run) { return this.active() && this.today(r) && !!this.app.liveState!.trains[r.train.no]; }
  delayOf(r: Run): number {
    if (!this.active() || !this.today(r)) return 0;
    const want = this.target(r), was = this.shown.get(r.key);
    if (was === undefined) { this.shown.set(r.key, want); return want; }
    const now = was + Math.sign(want - was) * Math.min(Math.abs(want - was), this.step); // glide to a new delay instead of jumping
    this.shown.set(r.key, now);
    return now;
  }
  private step = 0;
  frame(now: number) {
    this.step = Math.min(1, (now - this.last) / 1000) * 6; this.last = now; if (!this.app.clock.live) this.shown.clear(); this.app.data.liveOn = this.active();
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
