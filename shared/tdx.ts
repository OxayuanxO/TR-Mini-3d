// Minimal TDX client used by both the local server and the visitor's own browser. The key only ever goes to TDX.
// Free plan (checked 2026-12-16 at tdx.transportdata.tw/pricing): 3 points a month, 5 calls a minute per key,
// calls and bytes are counted together, and the service stops for the month at 105 %.
export interface Usage { month: string; calls: number; bytes: number; /** Taipei date of the day counters. */ day?: string; dayCalls?: number; dayBytes?: number }
/** Delay in minutes; status 0 approaching, 1 at the station, 2 departed. */
export interface LiveTrain { delay: number; station: string; status: number; /** When TRA last updated this train; a stopped train is updated every minute, a silent one is not. */ seen?: number }
export interface Board {
  at: number; trains: Record<string, LiveTrain>; /** "station|train" → platform, only for trains about to arrive or leave. */ platforms: Record<string, string>;
  /** When TDX expects to have newer data; asking before then returns the same thing. */ next?: number;
}
export interface Section { a: string; b: string; an: string; bn: string; note: string }
/** One TRA operations notice (營運通阻), reduced to what the app shows and uses. */
export interface Alert {
  id: string; title: string; text: string; effect: string; reason: string; url: string;
  /** 0 whole line stopped, 1 normal, 2 disrupted. */ status: number; /** 1 severe, 2 moderate, 3 light, 0 not given. */ level: number;
  /** 0 南下, 1 北上, 2 both, -1 not given. */ direction: number;
  start: number | null; end: number | null; published: number | null; updated: number | null;
  stations: string[]; lines: string[]; sections: Section[];
  /** Every train the notice names or lists. */ trains: string[];
  /** Trains the notice itself says do not run at all. */ cancelled: string[];
  /** Trains the notice says do not run over part of their route. */ partial: string[];
  /** What the words say about the line, since TDX's own Level does not (a fatal accident that closed the line came as "light", 2026-12-16):
   * blocked = trains cannot pass, single = one track for both directions, slow = delays only, restored = running again. */
  impact: 'blocked' | 'single' | 'slow' | 'restored' | '';
  /** The end time is TDX's "until further notice" stand-in (23:59:59), not a promise. */ openEnd: boolean;
  /** When the trouble began if the text says so ("自23:03起"); TDX's StartTime is when the notice took effect, which can be later. */ since: number | null;
  /** When the text expects the line back ("預計01:30恢復通車"), if it says. */ expect: number | null;
  /** Buses replace trains somewhere ("公路接駁"). */ bridge: boolean;
}
export interface AlertFeed { at: number; list: Alert[]; next?: number; /** Trains TRA's own station boards mark as cancelled: train → stations. Absent when that query failed. */ cancels?: Record<string, string[]> }
export interface Pace { factor: number; why: string }
export interface Store { get(): { token?: string; until?: number; usage?: Usage }; set(v: { token?: string; until?: number; usage?: Usage }): void }
export const FREE_POINTS = 3;
/** One point per 1,500 calls plus one per 150 MB. Bytes are what came over the wire when the server says so. */
export const points = (u: Usage | undefined) => (u ? u.calls / 1500 + u.bytes / 150e6 : 0);
const taipei = (ms = Date.now()) => new Date(ms + 288e5).toISOString();
export const monthNow = (ms = Date.now()) => taipei(ms).slice(0, 7);
export const dayNow = (ms = Date.now()) => taipei(ms).slice(0, 10);
export class TdxError extends Error { fatal: boolean; constructor(message: string, fatal = false) { super(message); this.fatal = fatal; } }

/**
 * How much slower than asked to poll so the month's points last the month. Use while spending keeps pace with the calendar
 * is free; ahead of it, polling slows in steps. A month of 30 days at 60 s would need about 15 points.
 */
export function pace(u: Usage, budget: number, now = Date.now()): Pace {
  const d = new Date(now + 288e5), days = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  const elapsed = (d.getUTCDate() - 1 + (d.getUTCHours() * 60 + d.getUTCMinutes()) / 1440) / days, spent = points(u) / budget;
  if (spent <= elapsed + 0.15) return { factor: 1, why: '' };
  if (spent <= elapsed + 0.35) return { factor: 2, why: '本月用量超前，查詢間隔加倍' };
  return { factor: 4, why: '本月用量明顯超前，查詢間隔放慢為四倍' };
}

export class Tdx {
  private id: string; private secret: string; private store: Store; private host: string; private budget: number;
  constructor(id: string, secret: string, store: Store, budget = FREE_POINTS, host = 'https://tdx.transportdata.tw') { this.id = id; this.secret = secret; this.store = store; this.budget = budget; this.host = host; }
  usage(): Usage {
    const u = this.store.get().usage, now = Date.now(), m = u?.month === monthNow(now) ? u : { month: monthNow(now), calls: 0, bytes: 0 };
    return m.day === dayNow(now) ? m : { ...m, day: dayNow(now), dayCalls: 0, dayBytes: 0 };
  }
  pace(): Pace { return pace(this.usage(), this.budget); }
  private count(bytes: number) { const u = this.usage(); this.store.set({ ...this.store.get(), usage: { ...u, calls: u.calls + 1, bytes: u.bytes + bytes, dayCalls: (u.dayCalls ?? 0) + 1, dayBytes: (u.dayBytes ?? 0) + bytes } }); }
  /** A token lives 24 hours; it is kept and reused, as TDX asks. */
  private async token(): Promise<string> {
    const s = this.store.get();
    if (s.token && (s.until ?? 0) > Date.now() + 60_000) return s.token;
    const r = await fetch(`${this.host}/auth/realms/TDXConnect/protocol/openid-connect/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'client_credentials', client_id: this.id, client_secret: this.secret }) });
    if (r.status === 400 || r.status === 401) throw new TdxError('TDX 不接受這組金鑰，請確認 Client ID 與 Client Secret', true);
    if (!r.ok) throw new TdxError(`TDX 登入失敗（HTTP ${r.status}）`);
    const j = (await r.json()) as { access_token: string; expires_in: number };
    this.store.set({ ...this.store.get(), token: j.access_token, until: Date.now() + j.expires_in * 1000 });
    return j.access_token;
  }
  private async get<T>(path: string): Promise<T> {
    if (points(this.usage()) >= this.budget * 0.97) throw new TdxError('本月的 TDX 免費額度快用完，已停止查詢，下個月 1 日恢復', true);
    // Compressed replies cost fewer points. Browsers ask for compression by themselves and do not let a page set this header.
    const ask = async () => fetch(`${this.host}/api/basic/${path}`, { headers: { authorization: `Bearer ${await this.token()}`, ...(typeof document === 'undefined' ? { 'accept-encoding': 'gzip, br' } : {}) }, cache: 'no-store' });
    let r = await ask();
    if (r.status === 401) { const { usage } = this.store.get(); this.store.set({ usage }); r = await ask(); } // expired token: sign in once more
    const text = await r.text(), wire = Number(r.headers.get('content-length'));
    this.count(wire > 0 && wire <= text.length ? wire : text.length);
    if (r.status === 429) throw new TdxError('TDX 查詢太頻繁，稍後再試');
    if (r.status === 403) throw new TdxError('TDX 拒絕查詢，可能是本月額度已用完', true);
    if (!r.ok) throw new TdxError(`TDX 回應 HTTP ${r.status}`);
    try { return JSON.parse(text) as T; } catch { throw new TdxError('TDX 回應的格式無法解讀'); }
  }
  async board(withPlatforms: boolean): Promise<Board> {
    interface T { TrainNo: string; StationID: string; TrainStationStatus?: number; DelayTime?: number; UpdateTime?: string }
    interface S { TrainNo: string; StationID: string; Platform?: string }
    const t = await this.get<{ SrcUpdateTime?: string; UpdateTime?: string; UpdateInterval?: number; TrainLiveBoards?: T[] }>('v3/Rail/TRA/TrainLiveBoard?%24select=TrainNo%2CStationID%2CTrainStationStatus%2CDelayTime%2CUpdateTime&%24format=JSON');
    const out: Board = { at: time(t.SrcUpdateTime) ?? time(t.UpdateTime) ?? Date.now(), trains: {}, platforms: {}, next: nextUpdate(t) };
    for (const x of t.TrainLiveBoards ?? []) { const seen = time(x.UpdateTime); out.trains[x.TrainNo] = { delay: x.DelayTime ?? 0, station: x.StationID, status: x.TrainStationStatus ?? 2, ...(seen !== null ? { seen } : {}) }; }
    if (withPlatforms) { const s = await this.get<{ StationLiveBoards?: S[] }>('v3/Rail/TRA/StationLiveBoard?%24select=TrainNo%2CStationID%2CPlatform&%24format=JSON'); for (const x of s.StationLiveBoards ?? []) if (x.Platform?.trim() && x.Platform.trim() !== '00') out.platforms[`${x.StationID}|${x.TrainNo}`] = x.Platform.trim(); }
    return out;
  }
  /** Notices, plus TRA's own per-train cancellations from the station boards (a few hundred bytes; empty on a normal day). */
  async alerts(): Promise<AlertFeed> {
    const feed = parseAlerts(await this.get<unknown>('v3/Rail/TRA/Alert?%24format=JSON'));
    try { feed.cancels = parseCancels(await this.get<unknown>('v3/Rail/TRA/StationLiveBoard?%24select=StationID%2CTrainNo%2CRunningStatus&%24filter=RunningStatus%20eq%202&%24format=JSON')); } catch (e) { if (e instanceof TdxError && e.fatal) throw e; }
    return feed;
  }
}
const nextUpdate = (j: { UpdateTime?: string; UpdateInterval?: number }) => { const at = time(j.UpdateTime), s = j.UpdateInterval ?? 0; return at && s > 0 && s <= 3600 ? at + s * 1000 : undefined; };

// --- reading notices. Only what a notice states is used: a train counts as not running only if a sentence names it and says so.
const NUM = /(?:第\s*)?((?:\d{1,4}\s*(?:次)?\s*[、,，及和與／/]\s*)*\d{1,4})\s*(?:次|車次)|車次\s*[:：]?\s*((?:\d{1,4}\s*[、,，及和與／/]?\s*)+)/g;
const STOP = /停駛|停開|取消行駛|不行駛|停運|取消班次|取消開行/, // "取消停靠某站" is a skipped stop, not a cancelled train
  BACK = /恢復|照常|正常行駛|不停駛|復駛/;
const SECTION = /[一-鿿]{1,6}\s*(?:站)?\s*(?:<?-+>?|[－—–~～至到=＝])\s*[一-鿿]{1,6}\s*(?:站)?\s*(?:間|區間)|區間|部分路段|部份路段|間停駛|接駁/;
const LISTED = /下列|以下|上述|所列|如下|受影響(?:之|的)?車次|影響車次/;
// "共 12 車次" counts trains rather than naming one, so numbers right after a counting word are skipped.
const numbers = (s: string) => { const out: string[] = []; for (const m of s.matchAll(NUM)) { if (/[共計约約達有逾近]\s*$/.test(s.slice(Math.max(0, m.index - 3), m.index))) continue; for (const n of (m[1] ?? m[2] ?? '').split(/[^\d]+/)) if (n) out.push(String(+n)); } return out; };
const uniq = (xs: string[]) => [...new Set(xs)];
export function readNotice(text: string, listed: string[]): { trains: string[]; cancelled: string[]; partial: string[] } {
  const cancelled: string[] = [], partial: string[] = [], named: string[] = [];
  for (const s of text.split(/[。；;\n\r]+/)) {
    const ns = numbers(s); named.push(...ns);
    if (!STOP.test(s) || BACK.test(s)) continue;
    const part = SECTION.test(s), list = ns.length ? ns : LISTED.test(s) ? listed : [];
    (part ? partial : cancelled).push(...list);
  }
  const p = uniq(partial).filter((n) => !cancelled.includes(n));
  return { trains: uniq([...listed, ...named]), cancelled: uniq(cancelled), partial: p };
}
const IMPACT = { single: /單線雙向|單線運轉|單線行車|單線通車|單線運行/, blocked: /路線不通|不通|中斷|無法通行|停止營運|暫停營運|全線停駛|雙向停駛|阻斷|封鎖/, restored: /恢復(?:雙線)?(?:通車|正常|行駛|營運)|已排除|已搶通|搶通完成/, soon: /預計|預估|預定|可望|將於|待/ };
/** Read from the words, newest state first: a notice updated to "restored to single track" is single, not blocked. */
export function impactOf(text: string): Alert['impact'] {
  if (IMPACT.single.test(text)) return 'single';
  if (text.split(/[。；;\n]+/).some((s) => IMPACT.restored.test(s) && !IMPACT.soon.test(s)) && !/仍|尚未/.test(text)) return 'restored';
  if (IMPACT.blocked.test(text)) return 'blocked';
  return /延誤|誤點|慢行|晚點/.test(text) ? 'slow' : '';
}
/** "自23:03起" read against the notice's latest time (an updated notice speaks of the hours since): the same day, or the day before if that would be after the notice. */
export function sinceOf(text: string, ref: number | null): number | null {
  const m = /自\s*(\d{1,2})\s*[:：時]\s*(\d{2})\s*分?\s*起/.exec(text);
  if (!m || ref === null || +m[1] > 23 || +m[2] > 59) return null;
  const day = Date.parse(`${new Date(ref + 288e5).toISOString().slice(0, 10)}T00:00:00+08:00`), at = day + (+m[1] * 3600 + +m[2] * 60) * 1000;
  return at > ref + 3 * 3600e3 ? at - 864e5 : at; // a little after the notice is the same day (written ahead); far after is last night
}
/** "預計01:30恢復通車" read forward from the notice: the same day, or the next if that time has already passed. */
export function expectOf(text: string, ref: number | null): number | null {
  const m = /預[計估定]\s*(?:於|在)?\s*(?:今|明)?\s*(?:[(（]\s*\d{1,2}\s*[)）])?\s*日?\s*(?:凌晨|上午|中午|下午|晚上|晚間|夜間)?\s*(\d{1,2})\s*[:：時]\s*(\d{2})?\s*分?\s*(?:前|左右|許)?\s*(?:恢復|搶通|通車|復駛|修復|排除)/.exec(text);
  if (!m || ref === null) return null;
  let hh = +m[1]; const mm = +(m[2] ?? 0), pm = /下午|晚上|晚間/.test(m[0]) && hh < 12;
  if (pm) hh += 12;
  if (hh > 23 || mm > 59) return null;
  const day = Date.parse(`${new Date(ref + 288e5).toISOString().slice(0, 10)}T00:00:00+08:00`) + (/明/.test(m[0]) ? 864e5 : 0), at = day + (hh * 3600 + mm * 60) * 1000;
  return at < ref - 3600e3 ? at + 864e5 : at;
}
/** TRA's station boards: "station|train" rows with RunningStatus 2 (cancelled). */
export function parseCancels(j: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const x of ((j ?? {}) as { StationLiveBoards?: unknown }).StationLiveBoards as Record<string, unknown>[] ?? []) if (x && x.RunningStatus === 2) { const no = String(+str(x.TrainNo) || str(x.TrainNo)), st = str(x.StationID); if (no && st) (out[no] ??= []).push(st); }
  return out;
}
// TDX fills a time it does not have with "0001-01-01T00:00:00+08:06"; read literally, an open-ended notice would look long over.
const time = (s: unknown) => { const v = typeof s === 'string' ? Date.parse(s) : NaN; return Number.isFinite(v) && v > Date.UTC(2000, 0) ? v : null; };
const str = (s: unknown) => (typeof s === 'string' ? s.trim() : '');
/** Turns the Alert API reply into notices worth showing. A quiet day may come back as no list, an empty list, or "operating normally". */
export function parseAlerts(j: unknown, now = Date.now()): AlertFeed {
  const o = (j ?? {}) as { UpdateTime?: string; UpdateInterval?: number; SrcUpdateTime?: string; Alerts?: unknown };
  const list = (Array.isArray(o.Alerts) ? o.Alerts : []).flatMap((x): Alert[] => {
    const a = (x ?? {}) as Record<string, unknown>, sc = (a.Scope ?? {}) as Record<string, unknown>, arr = (k: string) => (Array.isArray(sc[k]) ? (sc[k] as Record<string, unknown>[]) : []);
    // Descriptions may open with a "隆田 <--> 善化 : " header that repeats the section; Effect may be a bare number code (254).
    const title = str(a.Title), text = str(a.Description).replace(/^[^\n:：]{1,24}<-*>[^\n:：]{1,24}\s*[:：]\s*/, '').trim(), effect = /^\d*$/.test(str(a.Effect)) ? '' : str(a.Effect), reason = str(a.Reason), listed = uniq(arr('Trains').map((t) => String(+str(t.TrainNo) || str(t.TrainNo))).filter(Boolean));
    const read = readNotice([title, text, effect].join('。'), listed), status = typeof a.Status === 'number' ? a.Status : 2, end = time(a.EndTime);
    if (end !== null && end < now) return [];
    // "operating normally" is no notice; "restored to normal" is, for three hours, so the trouble does not vanish without a word
    const all = [title, text, effect].join('。'), impact = impactOf(all), at = time(a.UpdateTime) ?? time(a.PublishTime) ?? time(a.StartTime);
    const quiet = status === 1 && !read.cancelled.length && !read.partial.length && (impact === '' || impact === 'slow') && (!title || /正常/.test(title + text));
    if (quiet || (!title && !text && !effect)) return [];
    if (impact === 'restored' && at !== null && now - at > 3 * 3600e3) return [];
    return [{
      id: str(a.AlertID) || `${title}|${str(a.PublishTime)}`, title: title || effect || text.slice(0, 40), text, effect, reason, url: /^https?:\/\//.test(str(a.AlertURL)) ? str(a.AlertURL) : '',
      status, level: [1, 2, 3].includes(a.Level as number) ? (a.Level as number) : 0, direction: [0, 1, 2].includes(a.Direction as number) ? (a.Direction as number) : -1,
      start: time(a.StartTime), end, published: time(a.PublishTime), updated: time(a.UpdateTime),
      stations: uniq(arr('Stations').map((s) => str(s.StationID)).filter(Boolean)), lines: uniq([...arr('Lines').map((l) => str(l.LineName)), ...arr('Routes').map((l) => str(l.RouteName))].filter(Boolean)),
      sections: arr('LineSections').map((l) => ({ a: str(l.StartingStationID), b: str(l.EndingStationID), an: str((l.StartingStationName as { Zh_tw?: string } | undefined)?.Zh_tw ?? l.StartingStationName), bn: str((l.EndingStationName as { Zh_tw?: string } | undefined)?.Zh_tw ?? l.EndingStationName), note: str(l.Description) })).filter((l) => l.a || l.b),
      ...read, impact, expect: expectOf(all, time(a.UpdateTime) ?? time(a.PublishTime) ?? time(a.StartTime)), bridge: /公路(?:汽車)?接駁|接駁(?:車|巴士|專車)|改以.{0,6}接駁/.test(all), openEnd: end !== null && new Date(end + 288e5).toISOString().slice(11, 19) === '23:59:59', since: sinceOf(text, time(a.UpdateTime) ?? time(a.PublishTime) ?? time(a.StartTime)),
    }];
  });
  const rank = (a: Alert) => (a.status === 0 || a.cancelled.length || a.impact === 'blocked' ? 0 : a.impact === 'single' ? 1 : a.impact === 'restored' ? 5 : a.level || 4) + (a.start !== null && a.start > now ? 10 : 0);
  list.sort((a, b) => rank(a) - rank(b) || (b.published ?? 0) - (a.published ?? 0));
  return { at: time(o.SrcUpdateTime) ?? time(o.UpdateTime) ?? now, list, next: nextUpdate(o) };
}

/** Usual platforms learned from the live board: "station|train" → { platform: times seen }. */
export interface History { updated: string; items: Record<string, Record<string, number>> }
export const usual = (h: History | null, key: string): string | null => { const e = Object.entries(h?.items[key] ?? {}).sort((a, b) => b[1] - a[1]); return e.length && e[0][1] >= 2 && e[0][1] > (e[1]?.[1] ?? 0) * 2 ? e[0][0] : null; };
