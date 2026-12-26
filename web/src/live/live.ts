// Where real-time information comes from. The app only knows this interface, so a source can be swapped freely.
// When to ask is decided elsewhere (livepanel.ts); a source only answers.
import { nowMs } from '../core/now.ts';
import {
  FREE_POINTS,
  keepNewer,
  points,
  Tdx,
  TdxError,
  type AlertFeed,
  type Board,
  type Pace,
  type Store,
  type Usage,
} from '../../../shared/tdx.ts';

export interface LiveState extends Board {
  usage: Usage;
  budget: number;
  got: number;
  pace: Pace;
}
export interface Notices extends AlertFeed {
  got: number;
}
export interface LiveOptions {
  seconds: number;
  platforms: boolean;
}
export interface LiveSource {
  kind: 'none' | 'server' | 'tdx';
  label: string;
  /** `maxAge`: an answer this recent, already fetched by another tab or page, is good enough. */
  board(maxAge: number, platforms: boolean): Promise<LiveState>;
  notices(maxAge: number): Promise<Notices>;
}
/** Timetable only: every position is computed from the published schedule. */
export class NoLive implements LiveSource {
  kind = 'none' as const;
  label = '時刻表模式，未含即時誤點';
  board(): Promise<LiveState> {
    return Promise.reject(new TdxError('沒有即時資料來源', true));
  }
  notices(): Promise<Notices> {
    return Promise.reject(new TdxError('沒有即時資料來源', true));
  }
}
const answer = async <T>(r: Response, none: string): Promise<T> => {
  const j = (await r.json().catch(() => ({}))) as T & { error?: string; fatal?: boolean };
  if (!r.ok) throw new TdxError(j.error ?? none, j.fatal);
  return j;
};
/** Local edition: the little server holds the key and shares one poll between all open pages. */
export class ServerLive implements LiveSource {
  kind = 'server' as const;
  label = '即時誤點：本機伺服器';
  async board(_: number, platforms: boolean) {
    return answer<LiveState>(
      await fetch(`/api/live${platforms ? '?platforms=1' : ''}`, { cache: 'no-store' }),
      '本機伺服器沒有回應',
    );
  }
  async notices() {
    return answer<Notices>(await fetch('/api/alerts', { cache: 'no-store' }), '本機伺服器沒有回應');
  }
}

const KEY = 'tra-tdx-key',
  STATE = 'tra-tdx-state',
  SHARED = 'tra-live-shared';
const read = <T>(k: string, none: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(k) ?? 'null') as T) ?? none;
  } catch {
    return none;
  }
};
export const savedKey = (): { id: string; secret: string } | null => read(KEY, null);
export const saveKey = (k: { id: string; secret: string } | null) => {
  const old = localStorage.getItem(KEY),
    now = k && JSON.stringify(k);
  if (now) localStorage.setItem(KEY, now);
  else localStorage.removeItem(KEY);
  if (old !== now) {
    const s = browserStore.get();
    browserStore.set({ usage: k ? s.usage : undefined });
    localStorage.removeItem(SHARED);
  }
};
const browserStore: Store = { get: () => read(STATE, {}), set: (v) => localStorage.setItem(STATE, JSON.stringify(v)) };
interface Shared {
  board?: { v: LiveState; got: number; platforms: boolean };
  notices?: { v: Notices; got: number };
  busy?: Record<string, number>;
}
/**
 * Tabs of the same browser share one key, so they share answers too: before calling TDX a tab looks for a recent answer
 * from another tab, and marks the call it is making so that the others wait for it instead of repeating it.
 */
async function shared<T>(
  what: 'board' | 'notices',
  maxAge: number,
  ok: (e: NonNullable<Shared[typeof what]>) => boolean,
  ask: () => Promise<T>,
  flag = false,
): Promise<T> {
  const s = read<Shared>(SHARED, {}),
    hit = s[what],
    now = nowMs();
  if (hit && now - hit.got < maxAge && ok(hit)) return hit.v as T;
  if (hit && now - (s.busy?.[what] ?? 0) < 20_000) return hit.v as T; // another tab is asking right now
  localStorage.setItem(SHARED, JSON.stringify({ ...s, busy: { ...s.busy, [what]: now } }));
  try {
    const v = await ask(),
      t = read<Shared>(SHARED, {});
    localStorage.setItem(
      SHARED,
      JSON.stringify({ ...t, [what]: { v, got: nowMs(), platforms: flag }, busy: { ...t.busy, [what]: 0 } }),
    );
    return v;
  } catch (e) {
    const t = read<Shared>(SHARED, {});
    localStorage.setItem(SHARED, JSON.stringify({ ...t, busy: { ...t.busy, [what]: 0 } }));
    throw e;
  }
}
/** The visitor's own key, kept in this browser and sent to TDX only. */
export class BrowserLive implements LiveSource {
  kind = 'tdx' as const;
  label = '即時誤點：直連 TDX';
  private tdx: Tdx;
  constructor(key: { id: string; secret: string }, host?: string) {
    this.tdx = new Tdx(key.id, key.secret, browserStore, FREE_POINTS, host);
  }
  board(maxAge: number, platforms: boolean) {
    return shared(
      'board',
      maxAge,
      (e) => !platforms || !!(e as Shared['board'])!.platforms,
      async () => {
        const b = keepNewer(read<Shared>(SHARED, {}).board?.v, await this.tdx.board(platforms));
        /* what another tab, or this page before it was loaded again, already knew */ return {
          ...b,
          platforms: platforms ? b.platforms : {},
          usage: this.tdx.usage(),
          budget: FREE_POINTS,
          got: nowMs(),
          pace: this.tdx.pace(),
        };
      },
      platforms,
    ).then((s) => ({ ...s, usage: this.tdx.usage(), pace: this.tdx.pace() }));
  }
  notices(maxAge: number) {
    return shared(
      'notices',
      maxAge,
      (e) => (e.v as Notices).list.every((a) => a.cause) /* not what a tab with an older version left */,
      async () => ({ ...(await this.tdx.alerts()), got: nowMs() }),
    );
  }
}
export const usageText = (s: LiveState) =>
  `本月約用 ${points(s.usage).toFixed(2)}／${s.budget} 點，今天 ${s.usage.dayCalls ?? 0} 次（估算）`;
