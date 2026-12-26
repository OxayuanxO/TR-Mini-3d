// Minimal TDX client used by both the local server and the visitor's own browser. The key only ever goes to TDX.
// Free plan (checked 2026-12-16 at tdx.transportdata.tw/pricing): 3 points a month, 5 calls a minute per key,
// calls and bytes are counted together, and the service stops for the month at 105 %.
import { URLS } from './config.ts';
import { nextUpdate, parseAlerts, parseCancels, parseNews, time, type Alert, type AlertFeed } from './notice.ts';

export interface Usage {
  month: string;
  calls: number;
  bytes: number;
  /** Taipei date of the day counters. */ day?: string;
  dayCalls?: number;
  dayBytes?: number;
}
/** Delay in minutes; status 0 approaching, 1 at the station, 2 departed. */
export interface LiveTrain {
  delay: number;
  station: string;
  status: number;
  /** When TRA last updated this train; a stopped train is updated every minute, a silent one is not. */ seen?: number;
}
export interface Board {
  at: number;
  trains: Record<string, LiveTrain>;
  /** "station|train" → platform, only for trains about to arrive or leave. */ platforms: Record<string, string>;
  /** When TDX expects to have newer data; asking before then returns the same thing. */ next?: number;
}
/**
 * TRA's board can go back in time: at 20:31 on 2026-12-25 it gave 477 and 2253 at 香山 with reports half an hour old, a minute after it had them
 * at 竹南, and had them at 竹南 again in the next answer; others were missing from one answer only. The newest report of a train
 * stands, and one that is left out keeps its last report for a few minutes. Taken as it comes, trains would jump back 12 km.
 */
export function keepNewer<B extends Board>(prev: Board | null | undefined, next: B): B {
  if (!prev || next.at < prev.at) return next;
  const trains = { ...next.trains };
  for (const [no, was] of Object.entries(prev.trains)) {
    const now = trains[no],
      age = next.at - (was.seen ?? 0);
    if (was.seen && (now ? !!now.seen && now.seen < was.seen && age < 3 * 3600e3 : age < 6 * 60e3)) trains[no] = was;
  }
  return { ...next, trains };
}
export interface Pace {
  factor: number;
  why: string;
}
export interface Store {
  get(): { token?: string; until?: number; usage?: Usage };
  set(v: { token?: string; until?: number; usage?: Usage }): void;
}
export const FREE_POINTS = 3;
/** One point per 1,500 calls plus one per 150 MB. Bytes are what came over the wire when the server says so. */
export const points = (u: Usage | undefined) => (u ? u.calls / 1500 + u.bytes / 150e6 : 0);
const taipei = (ms = Date.now()) => new Date(ms + 288e5).toISOString();
export const monthNow = (ms = Date.now()) => taipei(ms).slice(0, 7);
export const dayNow = (ms = Date.now()) => taipei(ms).slice(0, 10);
export class TdxError extends Error {
  fatal: boolean;
  constructor(message: string, fatal = false) {
    super(message);
    this.fatal = fatal;
  }
}

/**
 * How much slower than asked to poll so the month's points last the month. Use while spending keeps pace with the calendar
 * is free; ahead of it, polling slows in steps. A month of 30 days at 60 s would need about 15 points.
 */
export function pace(u: Usage, budget: number, now = Date.now()): Pace {
  const d = new Date(now + 288e5),
    days = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  const elapsed = (d.getUTCDate() - 1 + (d.getUTCHours() * 60 + d.getUTCMinutes()) / 1440) / days,
    spent = points(u) / budget;
  if (spent <= elapsed + 0.15) return { factor: 1, why: '' };
  if (spent <= elapsed + 0.35) return { factor: 2, why: '本月用量超前，查詢間隔加倍' };
  return { factor: 4, why: '本月用量明顯超前，查詢間隔放慢為四倍' };
}

/** What is asked of TDX, below /api/basic/. Only the fields used: they are counted by the byte. */
export const PATHS = {
  board:
    'v3/Rail/TRA/TrainLiveBoard?%24select=TrainNo%2CStationID%2CTrainStationStatus%2CDelayTime%2CUpdateTime&%24format=JSON',
  platforms: 'v3/Rail/TRA/StationLiveBoard?%24select=TrainNo%2CStationID%2CPlatform&%24format=JSON',
  cancels:
    'v3/Rail/TRA/StationLiveBoard?%24select=StationID%2CTrainNo%2CRunningStatus&%24filter=RunningStatus%20eq%202&%24format=JSON',
  alerts: 'v3/Rail/TRA/Alert?%24format=JSON',
  /** TRA's news of the last day. */
  news: (now: number) =>
    `v3/Rail/TRA/News?%24select=NewsID%2CTitle%2CDescription%2CNewsURL%2CPublishTime%2CUpdateTime&%24filter=${encodeURIComponent(`PublishTime ge ${taipei(now - 864e5).slice(0, 19)}+08:00`)}&%24format=JSON`,
  highSpeed: 'v2/Rail/THSR/AlertInfo?%24format=JSON',
};
/** TDX's board of all trains. */
export function readBoard(j: unknown): Board {
  const t = (j ?? {}) as {
    SrcUpdateTime?: string;
    UpdateTime?: string;
    UpdateInterval?: number;
    TrainLiveBoards?: {
      TrainNo: string;
      StationID: string;
      TrainStationStatus?: number;
      DelayTime?: number;
      UpdateTime?: string;
    }[];
  };
  const out: Board = {
    at: time(t.SrcUpdateTime) ?? time(t.UpdateTime) ?? Date.now(),
    trains: {},
    platforms: {},
    next: nextUpdate(t),
  };
  for (const x of t.TrainLiveBoards ?? []) {
    const seen = time(x.UpdateTime),
      had = out.trains[x.TrainNo];
    if (had?.seen && seen !== null && seen < had.seen) continue; // some trains have two rows, in any order
    out.trains[x.TrainNo] = {
      delay: x.DelayTime ?? 0,
      station: x.StationID,
      status: x.TrainStationStatus ?? 2,
      ...(seen !== null ? { seen } : {}),
    };
  }
  return out;
}

export class Tdx {
  private id: string;
  private secret: string;
  private store: Store;
  private host: string;
  private budget: number;
  constructor(id: string, secret: string, store: Store, budget = FREE_POINTS, host: string = URLS.tdx) {
    this.id = id;
    this.secret = secret;
    this.store = store;
    this.budget = budget;
    this.host = host;
  }
  usage(): Usage {
    const u = this.store.get().usage,
      now = Date.now(),
      m = u?.month === monthNow(now) ? u : { month: monthNow(now), calls: 0, bytes: 0 };
    return m.day === dayNow(now) ? m : { ...m, day: dayNow(now), dayCalls: 0, dayBytes: 0 };
  }
  pace(): Pace {
    return pace(this.usage(), this.budget);
  }
  private count(bytes: number) {
    const u = this.usage();
    this.store.set({
      ...this.store.get(),
      usage: {
        ...u,
        calls: u.calls + 1,
        bytes: u.bytes + bytes,
        dayCalls: (u.dayCalls ?? 0) + 1,
        dayBytes: (u.dayBytes ?? 0) + bytes,
      },
    });
  }
  /** A token lives 24 hours; it is kept and reused, as TDX asks. */
  private async token(): Promise<string> {
    const s = this.store.get();
    if (s.token && (s.until ?? 0) > Date.now() + 60_000) return s.token;
    const r = await fetch(`${this.host}/auth/realms/TDXConnect/protocol/openid-connect/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: this.id, client_secret: this.secret }),
    });
    if (r.status === 400 || r.status === 401)
      throw new TdxError('TDX 不接受這組金鑰，請確認 Client ID 與 Client Secret', true);
    if (!r.ok) throw new TdxError(`TDX 登入失敗（HTTP ${r.status}）`);
    const j = (await r.json()) as { access_token: string; expires_in: number };
    this.store.set({ ...this.store.get(), token: j.access_token, until: Date.now() + j.expires_in * 1000 });
    return j.access_token;
  }
  private async get<T>(path: string): Promise<T> {
    if (points(this.usage()) >= this.budget * 0.97)
      throw new TdxError('本月的 TDX 免費額度快用完，已停止查詢，下個月 1 日恢復', true);
    // Compressed replies cost fewer points. Browsers ask for compression by themselves and do not let a page set this header.
    const ask = async () =>
      fetch(`${this.host}/api/basic/${path}`, {
        headers: {
          authorization: `Bearer ${await this.token()}`,
          ...(!('document' in globalThis) ? { 'accept-encoding': 'gzip, br' } : {}),
        },
        cache: 'no-store',
      });
    let r = await ask();
    if (r.status === 401) {
      const { usage } = this.store.get();
      this.store.set({ usage });
      r = await ask();
    } // expired token: sign in once more
    const text = await r.text(),
      wire = Number(r.headers.get('content-length'));
    this.count(wire > 0 && wire <= text.length ? wire : text.length);
    if (r.status === 429) throw new TdxError('TDX 查詢太頻繁，稍後再試');
    if (r.status === 403) throw new TdxError('TDX 拒絕查詢，可能是本月額度已用完', true);
    if (!r.ok) throw new TdxError(`TDX 回應 HTTP ${r.status}`);
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new TdxError('TDX 回應的格式無法解讀');
    }
  }
  async board(withPlatforms: boolean): Promise<Board> {
    interface S {
      TrainNo: string;
      StationID: string;
      Platform?: string;
    }
    const out = readBoard(await this.get<unknown>(PATHS.board));
    if (withPlatforms) {
      const s = await this.get<{ StationLiveBoards?: S[] }>(PATHS.platforms);
      for (const x of s.StationLiveBoards ?? [])
        if (x.Platform?.trim() && x.Platform.trim() !== '00')
          out.platforms[`${x.StationID}|${x.TrainNo}`] = x.Platform.trim();
    }
    return out;
  }
  private news: { list: Alert[]; got: number } | null = null;
  /**
   * TRA's news of the last day. It writes there about every serious accident, and sometimes only there: when 132 came off the rails at 柳營 at 15:08 on
   * 2026-12-26 its news had it at 16:00, its notices never. An empty answer on most days, so every ten minutes costs next to nothing.
   */
  private async told(now = Date.now()): Promise<Alert[]> {
    if (this.news && now - this.news.got < (this.news.list.length ? 5 : 10) * 60_000 - 5000) return this.news.list;
    const had = this.news?.list ?? [];
    this.news = { list: had, got: now };
    try {
      this.news = { list: parseNews(await this.get<unknown>(PATHS.news(now)), now), got: now };
    } catch (e) {
      if (e instanceof TdxError && e.fatal) throw e;
      this.news.got = 0; /* asked too often, or no answer: again with the next notices */
    }
    return this.news.list;
  }
  /** Notices, plus TRA's own per-train cancellations from the station boards (a few hundred bytes; empty on a normal day), plus its news. */
  async alerts(): Promise<AlertFeed> {
    const feed = parseAlerts(await this.get<unknown>(PATHS.alerts));
    try {
      feed.cancels = parseCancels(await this.get<unknown>(PATHS.cancels));
    } catch (e) {
      if (e instanceof TdxError && e.fatal) throw e;
    }
    feed.list.push(...(await this.told()));
    return feed;
  }
}

/** Usual platforms learned from the live board: "station|train" → { platform: times seen }. */
export interface History {
  updated: string;
  items: Record<string, Record<string, number>>;
}
export const usual = (h: History | null, key: string): string | null => {
  const e = Object.entries(h?.items[key] ?? {}).sort((a, b) => b[1] - a[1]);
  return e.length && e[0][1] >= 2 && e[0][1] > (e[1]?.[1] ?? 0) * 2 ? e[0][0] : null;
};
