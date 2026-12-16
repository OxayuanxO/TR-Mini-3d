// Where real-time information comes from. The app only knows this interface, so a source can be swapped freely.
import { FREE_POINTS, points, Tdx, TdxError, type Board, type Store, type Usage } from '../../shared/tdx.ts';

export interface LiveState extends Board { usage: Usage; budget: number; got: number }
export interface LiveOptions { seconds: number; platforms: boolean }
export interface LiveSource {
  kind: 'none' | 'server' | 'tdx';
  label: string;
  start(update: (s: LiveState) => void, fail: (message: string, fatal: boolean) => void): void;
  stop(): void;
}
/** Timetable only: every position is computed from the published schedule. */
export class NoLive implements LiveSource {
  kind = 'none' as const;
  label = '時刻表模式，未含即時誤點';
  start() {}
  stop() {}
}
/** Asks every `seconds`, but only while the page is visible. */
abstract class Polling {
  private timer: ReturnType<typeof setTimeout> | undefined; private last = 0; private on = false; private busy = false;
  protected options: LiveOptions;
  constructor(options: LiveOptions) { this.options = options; }
  protected abstract ask(): Promise<LiveState>;
  start(update: (s: LiveState) => void, fail: (message: string, fatal: boolean) => void) {
    this.on = true;
    const tick = async () => {
      clearTimeout(this.timer);
      if (!this.on || this.busy || document.hidden) return;
      const wait = this.last + this.options.seconds * 1000 - Date.now();
      if (wait > 0) { this.timer = setTimeout(tick, wait); return; }
      this.busy = true; this.last = Date.now();
      try { const s = await this.ask(); if (this.on) update(s); } catch (e) { if (this.on) { const fatal = e instanceof TdxError && e.fatal; fail(e instanceof TdxError ? e.message : '連不上即時資料', fatal); if (fatal) this.stop(); } }
      this.busy = false;
      if (this.on) this.timer = setTimeout(tick, this.options.seconds * 1000);
    };
    this.wake = tick; document.addEventListener('visibilitychange', tick); void tick();
  }
  private wake: (() => void) | null = null;
  stop() { this.on = false; clearTimeout(this.timer); if (this.wake) document.removeEventListener('visibilitychange', this.wake); }
}
/** Local edition: the little server holds the key and shares one poll between all open pages. */
export class ServerLive extends Polling implements LiveSource {
  kind = 'server' as const;
  label = '即時誤點：本機伺服器';
  protected async ask(): Promise<LiveState> {
    const r = await fetch(`/api/live${this.options.platforms ? '?platforms=1' : ''}`, { cache: 'no-store' }), j = (await r.json()) as LiveState & { error?: string; fatal?: boolean };
    if (!r.ok) throw new TdxError(j.error ?? '本機伺服器沒有回應', j.fatal);
    return j;
  }
}
const KEY = 'tra-tdx-key', STATE = 'tra-tdx-state';
export const savedKey = (): { id: string; secret: string } | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };
export const saveKey = (k: { id: string; secret: string } | null) => { const old = localStorage.getItem(KEY), now = k && JSON.stringify(k); if (now) localStorage.setItem(KEY, now); else localStorage.removeItem(KEY); if (old !== now) { const s = browserStore.get(); browserStore.set({ usage: k ? s.usage : undefined }); } };
const browserStore: Store = { get: () => { try { return JSON.parse(localStorage.getItem(STATE) ?? '{}'); } catch { return {}; } }, set: (v) => localStorage.setItem(STATE, JSON.stringify(v)) };
/** The visitor's own key, kept in this browser and sent to TDX only. */
export class BrowserLive extends Polling implements LiveSource {
  kind = 'tdx' as const;
  label = '即時誤點：直連 TDX';
  private tdx: Tdx;
  constructor(key: { id: string; secret: string }, options: LiveOptions) { super(options); this.tdx = new Tdx(key.id, key.secret, browserStore); }
  protected async ask(): Promise<LiveState> { const b = await this.tdx.board(this.options.platforms); return { ...b, usage: this.tdx.usage(), budget: FREE_POINTS, got: Date.now() }; }
}
export const usageText = (s: LiveState) => `本月約用 ${points(s.usage).toFixed(2)}／${s.budget} 點（${s.usage.calls} 次，估算）`;
