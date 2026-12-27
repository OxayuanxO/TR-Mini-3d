// Where real-time information comes from: the site's own service at /api, and TDX directly for a visitor who has a key of their own.
// When to ask is decided in feed.ts; here is only how, and what an answer means.
import { nowMs, setClock } from '../core/now.ts';
import { isAnswer, toBoard, type Answer, type Hint, type Page } from '../../../shared/live.ts';
import { parseAlerts, readLines, readNews, type AlertFeed, type Origin } from '../../../shared/notice.ts';
import { FREE_POINTS, keepNewer, points, Tdx, type Board, type Store, type Usage } from '../../../shared/tdx.ts';
import type { Ran } from '../../../shared/ran.ts';
import type { Slip } from '../../../shared/slips.ts';
import { LIVE } from '../../../shared/config.ts';

export interface LiveState extends Board {
  got: number;
  /** Milliseconds until the next board, at the present pace. */ every: number;
  /** With a visitor's own key: what it has used this month. */ usage?: Usage;
  /** From the service: trains that fell further behind lately. */ slips?: Slip[];
}
export interface Notices extends AlertFeed {
  got: number;
  /** When each source was last read, and whether the last attempt went well. */
  read: Partial<Record<Origin, { at: number; ok: boolean }>>;
  hints: Hint[];
  highSpeed: { at: number; ok: boolean; text: string } | null;
  /** TRA's pages of single trains, by train number. */ pages: Record<string, Page>;
}

const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
/** Anything but a readable answer of the right version within eight seconds is no answer. */
async function api(path: string): Promise<{ v?: number }> {
  const sent = Date.now();
  let r: Response;
  try {
    r = await fetch(`${base}api/${path}`, { cache: 'no-store', signal: AbortSignal.timeout(LIVE.patience) });
  } catch (e) {
    throw new Error((e as Error).name === 'TimeoutError' ? '即時服務 8 秒內沒有回應' : '連不上即時服務');
  }
  if (!r.ok) throw new Error(`即時服務回應 HTTP ${r.status}`);
  let j: { v?: number; now?: number } | null;
  try {
    j = (await r.json()) as typeof j;
  } catch {
    throw new Error('即時服務的回應無法解讀');
  }
  if (typeof j?.now === 'number') setClock(j.now * 1000 - 500, sent, Date.now());
  return j ?? {};
}
/** `have`: the time of the board this page holds already. */
export async function askSite(have: number): Promise<Answer> {
  const j = await api(`live?have=${have}`);
  if (!isAnswer(j)) throw new Error('即時服務的回應格式不同');
  return j;
}
/** What the boards said on a day, from hour `from` on, as far as somebody looked. */
export async function askDay(date: string, from = 0): Promise<Ran> {
  const j = (await api(`day/${date}?from=${from}`)) as Partial<Ran>;
  if (j.day !== date || typeof j.hours !== 'object') throw new Error('即時服務的回應格式不同');
  return { v: 1, day: date, hours: j.hours, off: j.off ?? {} };
}
export async function askTrain(no: string, date: string): Promise<{ state: string; page: Page | null }> {
  const j = (await api(`train/${no}?date=${date}`)) as { state?: string; page?: Page | null };
  if (typeof j.state !== 'string') throw new Error('即時服務的回應格式不同');
  return { state: j.state, page: j.page && Array.isArray(j.page.off) ? j.page : null };
}
/** The service's times are by its own clock; `by` turns them into this page's. */
const by = (a: Answer) => nowMs() - a.now * 1000;
export function boardOf(a: Answer, had: LiveState | null): LiveState | null {
  const got = { got: a.got * 1000 + by(a), every: a.every * 1000 };
  if (a.trains?.length) return { ...toBoard(a.trains, a.at), ...got, slips: a.slips ?? [] };
  return !a.trains && had ? { ...had, ...got } : null;
}
export function noticesOf(a: Answer): Notices {
  const now = nowMs(),
    at = (s: { at: number; ok: boolean }) => ({ at: s.at ? s.at * 1000 + by(a) : 0, ok: s.ok }),
    read = { lines: at(a.lines), tdx: at(a.alerts), news: at(a.news) };
  return {
    at: a.now * 1000,
    got: Math.max(...Object.values(read).map((x) => x.at)),
    list: [
      ...readLines(a.lines.list, now),
      ...parseAlerts({ Alerts: a.alerts.list }, now).list,
      ...readNews(a.news.list, now),
    ],
    ...(a.cancels ? { cancels: a.cancels } : {}),
    read,
    hints: a.hints.filter((h) => !h.until || h.until * 1000 > now),
    highSpeed: a.highSpeed,
    pages: a.pages ?? {},
  };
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
  notices?: { v: AlertFeed; got: number };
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
export class OwnKey {
  private tdx: Tdx;
  constructor(key: { id: string; secret: string }, host?: string) {
    this.tdx = new Tdx(key.id, key.secret, browserStore, FREE_POINTS, host);
  }
  /** `maxAge`: an answer this recent, already fetched by another tab, is good enough. */
  async board(maxAge: number, platforms: boolean): Promise<LiveState> {
    const s = await shared(
      'board',
      maxAge,
      (e) => !platforms || !!(e as Shared['board'])!.platforms,
      async () => {
        const b = keepNewer(read<Shared>(SHARED, {}).board?.v, await this.tdx.board(platforms));
        /* what another tab, or this page before it was loaded again, already knew */
        return { ...b, platforms: platforms ? b.platforms : {}, got: nowMs(), every: maxAge };
      },
      platforms,
    );
    return { ...s, every: maxAge, usage: this.tdx.usage() };
  }
  /** Only for when the site's own service does not answer. */
  async notices(maxAge: number): Promise<Notices> {
    const f = await shared(
      'notices',
      maxAge,
      (e) => (e.v as AlertFeed).list.every((a) => a.cause) /* not what a tab with an older version left */,
      () => this.tdx.alerts(),
    );
    return { ...f, got: nowMs(), read: { tdx: { at: nowMs(), ok: true } }, hints: [], highSpeed: null, pages: {} };
  }
  /** How much slower to ask, so that the points last the month. */
  get slower() {
    return this.tdx.pace().factor;
  }
}
export const usageText = (u: Usage) =>
  `本月約用 ${points(u).toFixed(2)}／${FREE_POINTS} 點，今天 ${u.dayCalls ?? 0} 次（估算）`;
