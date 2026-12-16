// Turns a live source on and off, applies delays and platforms, and holds the settings panel.
import { h } from './dom.ts';
import type { App } from './app.ts';
import { dateOf, shift } from './clock.ts';
import type { Run } from './data.ts';
import { getJson } from './http.ts';
import { BrowserLive, NoLive, saveKey, savedKey, ServerLive, usageText, type LiveOptions, type LiveState } from './live.ts';
import { usual, type History } from '../../shared/tdx.ts';
import { download } from './correct.ts';

const FRESH = 5 * 60_000; // older than this, live data no longer moves trains
export class LiveControl {
  private app: App; private serverReady = false; private history: History | null = null; private error = ''; private shown = new Map<string, number>(); private last = 0;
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
  }
  private today(r: Run) { const now = dateOf(Date.now()); return r.date === now || (r.date === shift(now, -1) && r.train.end > 86400); }
  /** Delays only make sense when the clock shows the present. */
  active() { const { liveState: s, clock } = this.app; return !!s && clock.live && Date.now() - s.got < FRESH; }
  private options(): LiveOptions { try { return { seconds: 60, platforms: false, ...JSON.parse(localStorage.getItem('tra-live') ?? '{}') }; } catch { return { seconds: 60, platforms: false }; } }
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
    app.live.stop(); app.liveState = null; this.error = ''; app.data.liveShift = null; app.data.forget();
    app.live = kind === 'server' ? new ServerLive(this.options()) : kind === 'tdx' && key ? new BrowserLive(key, this.options()) : new NoLive();
    app.live.start((s: LiveState) => { app.liveState = s; this.error = ''; app.data.liveShift = (r) => (this.today(r) ? this.target(r) : 0); app.data.refreshLive(); this.onchange(); }, (m, fatal) => { this.error = m; if (fatal) app.toast(m); this.onchange(); });
    this.onchange();
  }
  /** Reported delay in seconds, nudged (at most 90 s) to agree with the reported station status. */
  private target(r: Run): number {
    const s = this.app.liveState, x = s?.trains[r.train.no];
    if (!s || !x) return 0;
    let d = x.delay * 60;
    const c = r.train.calls.find((k) => k.c === x.station), seen = ((s.at + 288e5) % 864e5) / 1000 + (r.date === dateOf(s.at) ? 0 : 86400);
    if (c) { const t = seen - d, want = x.status === 2 ? Math.max(t, c.dep) : x.status === 1 ? Math.min(Math.max(t, c.arr), c.dep) : Math.min(t, c.arr); if (Math.abs(want - t) <= 90) d = seen - want; }
    return Math.max(0, d);
  }
  delayOf(r: Run): number {
    if (!this.active() || !this.today(r)) return 0;
    const want = this.target(r), was = this.shown.get(r.key);
    if (was === undefined) { this.shown.set(r.key, want); return want; }
    const now = was + Math.sign(want - was) * Math.min(Math.abs(want - was), this.step); // glide to a new delay instead of jumping
    this.shown.set(r.key, now);
    return now;
  }
  private step = 0;
  frame(now: number) { this.step = Math.min(1, (now - this.last) / 1000) * 6; this.last = now; if (!this.app.clock.live) this.shown.clear(); this.app.data.liveOn = this.active(); }
  status(): { text: string; warn: boolean } {
    const { app } = this, s = app.liveState;
    if (app.live.kind === 'none') return { text: app.live.label, warn: false };
    if (this.error) return { text: `${this.error}，目前顯示時刻表`, warn: true };
    if (!s) return { text: '正在取得即時資料', warn: false };
    if (!app.clock.live) return { text: '不是現在的時刻，未套用即時誤點', warn: false };
    if (!this.active()) return { text: '即時資料已過期，目前顯示時刻表', warn: true };
    return { text: `即時誤點 ${new Date(s.at + 288e5).toISOString().slice(11, 16)} 更新`, warn: false };
  }
  panel() {
    const { app } = this, key = savedKey(), o = this.options(), save = (x: Partial<LiveOptions>) => { localStorage.setItem('tra-live', JSON.stringify({ ...this.options(), ...x })); this.use(app.live.kind); };
    const id = h('input', { type: 'text', value: key?.id ?? '', autocomplete: 'off', spellcheck: false, name: 'tdx-id' }), secret = h('input', { type: 'password', value: key?.secret ?? '', autocomplete: 'off', name: 'tdx-secret' }), usage = h('p.note');
    const tick = () => { const s = app.liveState; usage.textContent = `${this.status().text}${s ? `。${usageText(s)}` : ''}`; };
    tick();
    app.open('即時資料', h('div.live', {}, usage,
      this.serverReady ? h('p', {}, '本機伺服器已設定金鑰，會自動提供即時誤點。') : h('form', { onsubmit: (e: Event) => { e.preventDefault(); const k = { id: id.value.trim(), secret: secret.value.trim() }; if (!k.id || !k.secret) return app.toast('請填入 Client ID 和 Client Secret'); saveKey(k); this.use('tdx'); tick(); } },
        h('p', {}, '填入自己的 TDX 金鑰就能看到即時誤點。金鑰只存在這個瀏覽器，只會送往 TDX。在共用電腦上請記得清除。'),
        h('label', {}, 'Client ID', id), h('label', {}, 'Client Secret', secret),
        h('div.actions', {}, h('button.primary', { type: 'submit' }, '開啟即時資料'), h('button.second', { type: 'button', onclick: () => { saveKey(null); id.value = secret.value = ''; this.use('none'); tick(); app.toast('已清除這個瀏覽器的金鑰'); } }, '清除金鑰')),
        h('p.note', {}, h('a', { href: 'https://tdx.transportdata.tw/register', target: '_blank', rel: 'noopener' }, '免費申請 TDX 金鑰'))),
      h('label', {}, '查詢間隔', h('select', { onchange: (e: Event) => save({ seconds: +(e.target as HTMLSelectElement).value }) }, ...[[60, '60 秒'], [120, '2 分鐘'], [300, '5 分鐘']].map(([v, t]) => h('option', { value: String(v), selected: o.seconds === v }, String(t))))),
      h('label.switch', {}, h('input', { type: 'checkbox', checked: o.platforms, onchange: (e: Event) => save({ platforms: (e.target as HTMLInputElement).checked }) }), '同時查詢月台看板（用量約加倍）'),
      h('p.note', {}, '只有頁面開著、看得到時才會查詢。免費額度每月 3 點，60 秒查一次大約可用 70 小時；加查月台約 35 小時。'),
      this.serverReady ? h('button.second', { type: 'button', onclick: () => { if (this.history && Object.keys(this.history.items).length) download('platform-history.json', this.history); else app.toast('還沒有累積到月台紀錄'); } }, '匯出慣用月台') : null), { id: 'live', tick });
  }
}
