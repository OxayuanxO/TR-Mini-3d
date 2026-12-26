// Minimal TDX client used by both the local server and the visitor's own browser. The key only ever goes to TDX.
// Free plan (checked 2026-12-16 at tdx.transportdata.tw/pricing): 3 points a month, 5 calls a minute per key,
// calls and bytes are counted together, and the service stops for the month at 105 %.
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
export interface Section {
  a: string;
  b: string;
  an: string;
  bn: string;
  note: string;
}
/** One TRA operations notice (營運通阻), reduced to what the app shows and uses. */
export interface Alert {
  id: string;
  title: string;
  text: string;
  effect: string;
  reason: string;
  url: string;
  /** 0 whole line stopped, 1 normal, 2 disrupted. */ status: number;
  /** 1 severe, 2 moderate, 3 light, 0 not given. */ level: number;
  /** 0 南下, 1 北上, 2 both, -1 not given. */ direction: number;
  start: number | null;
  end: number | null;
  published: number | null;
  updated: number | null;
  stations: string[];
  lines: string[];
  sections: Section[];
  /** Every train the notice names or lists. */ trains: string[];
  /** Trains the notice itself says do not run at all. */ cancelled: string[];
  /** Trains the notice says do not run over part of their route. */ partial: string[];
  /** What the words say about the line, since TDX's own Level does not (a fatal accident that closed the line came as "light", 2026-12-16):
   * blocked = trains cannot pass, single = one track for both directions, slow = delays only, restored = running again. */
  impact: 'blocked' | 'single' | 'slow' | 'restored' | '';
  /** The end time is TDX's "until further notice" stand-in (23:59:59), not a promise. */ openEnd: boolean;
  /** When the trouble began if the text says so ("自23:03起"); TDX's StartTime is when the notice took effect, which can be later. */ since:
    number | null;
  /** When the text expects the line back ("預計01:30恢復通車"), if it says. */ expect: number | null;
  /** Buses replace trains somewhere ("公路接駁"). */ bridge: boolean;
  /** The track out of use while the other takes both directions, if the words say which: 東正線 is the one of 逆行 (odd numbers), 西正線 that of 順行. */ closed:
    'east' | 'west' | '';
  /** Trains the words give as the trouble itself, not as delayed by it, and what happened to them. */ cause: {
    no: string;
    what: string;
  }[];
  /** From TRA's news (最新消息), not from its notices. */ news?: boolean;
  /** What TRA's news says of the same trouble, where a notice covers it. */ also?: { title: string; url: string }[];
}
export interface AlertFeed {
  at: number;
  list: Alert[];
  next?: number;
  /** Trains TRA's own station boards mark as cancelled: train → stations. Absent when that query failed. */ cancels?: Record<
    string,
    string[]
  >;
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

export class Tdx {
  private id: string;
  private secret: string;
  private store: Store;
  private host: string;
  private budget: number;
  constructor(id: string, secret: string, store: Store, budget = FREE_POINTS, host = 'https://tdx.transportdata.tw') {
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
          ...(typeof document === 'undefined' ? { 'accept-encoding': 'gzip, br' } : {}),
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
    interface T {
      TrainNo: string;
      StationID: string;
      TrainStationStatus?: number;
      DelayTime?: number;
      UpdateTime?: string;
    }
    interface S {
      TrainNo: string;
      StationID: string;
      Platform?: string;
    }
    const t = await this.get<{
      SrcUpdateTime?: string;
      UpdateTime?: string;
      UpdateInterval?: number;
      TrainLiveBoards?: T[];
    }>(
      'v3/Rail/TRA/TrainLiveBoard?%24select=TrainNo%2CStationID%2CTrainStationStatus%2CDelayTime%2CUpdateTime&%24format=JSON',
    );
    const out: Board = {
      at: time(t.SrcUpdateTime) ?? time(t.UpdateTime) ?? Date.now(),
      trains: {},
      platforms: {},
      next: nextUpdate(t),
    };
    for (const x of t.TrainLiveBoards ?? []) {
      const seen = time(x.UpdateTime),
        had = out.trains[x.TrainNo];
      if (had?.seen && seen !== null && seen < had.seen) continue;
      /* some trains have two rows, in any order */ out.trains[x.TrainNo] = {
        delay: x.DelayTime ?? 0,
        station: x.StationID,
        status: x.TrainStationStatus ?? 2,
        ...(seen !== null ? { seen } : {}),
      };
    }
    if (withPlatforms) {
      const s = await this.get<{ StationLiveBoards?: S[] }>(
        'v3/Rail/TRA/StationLiveBoard?%24select=TrainNo%2CStationID%2CPlatform&%24format=JSON',
      );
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
    const from = encodeURIComponent(`PublishTime ge ${taipei(now - 864e5).slice(0, 19)}+08:00`),
      had = this.news?.list ?? [];
    this.news = { list: had, got: now };
    try {
      this.news = {
        list: parseNews(
          await this.get<unknown>(
            `v3/Rail/TRA/News?%24select=NewsID%2CTitle%2CDescription%2CNewsURL%2CPublishTime%2CUpdateTime&%24filter=${from}&%24format=JSON`,
          ),
          now,
        ),
        got: now,
      };
    } catch (e) {
      if (e instanceof TdxError && e.fatal) throw e;
      this.news.got = 0; /* asked too often, or no answer: again with the next notices */
    }
    return this.news.list;
  }
  /** Notices, plus TRA's own per-train cancellations from the station boards (a few hundred bytes; empty on a normal day), plus its news. */
  async alerts(): Promise<AlertFeed> {
    const feed = parseAlerts(await this.get<unknown>('v3/Rail/TRA/Alert?%24format=JSON'));
    try {
      feed.cancels = parseCancels(
        await this.get<unknown>(
          'v3/Rail/TRA/StationLiveBoard?%24select=StationID%2CTrainNo%2CRunningStatus&%24filter=RunningStatus%20eq%202&%24format=JSON',
        ),
      );
    } catch (e) {
      if (e instanceof TdxError && e.fatal) throw e;
    }
    feed.list.push(...(await this.told()));
    return feed;
  }
}
const nextUpdate = (j: { UpdateTime?: string; UpdateInterval?: number }) => {
  const at = time(j.UpdateTime),
    s = j.UpdateInterval ?? 0;
  return at && s > 0 && s <= 3600 ? at + s * 1000 : undefined;
};

// --- reading notices. Only what a notice states is used: a train counts as not running only if a sentence names it and says so.
const NUM =
  /(?:第\s*)?((?:\d{1,4}\s*(?:次)?\s*[、,，及和與／/]\s*)*\d{1,4})\s*(?:次|車次)|車次\s*[:：]?\s*((?:\d{1,4}\s*[、,，及和與／/]?\s*)+)/g;
const STOP = /停駛|停開|取消行駛|不行駛|停運|取消班次|取消開行/, // "取消停靠某站" is a skipped stop, not a cancelled train
  BACK = /恢復|照常|正常行駛|不停駛|復駛/;
const SECTION =
  /[一-鿿]{1,6}\s*(?:站)?\s*(?:<?-+>?|[－—–~～至到=＝])\s*[一-鿿]{1,6}\s*(?:站)?\s*(?:間|區間)|區間|部分路段|部份路段|間停駛|接駁/;
const LISTED = /下列|以下|上述|所列|如下|受影響(?:之|的)?車次|影響車次/;
// "共 12 車次" counts trains rather than naming one, so numbers right after a counting word are skipped.
const numbers = (t: string) => {
  const out: string[] = [],
    s = t.replace(/[(（]\s*(\d{1,4})\s*[)）](?=\s*次)/g, '$1');
  /* "(3122)次" */ for (const m of s.matchAll(NUM)) {
    if (/[共計约約達有逾近]\s*$/.test(s.slice(Math.max(0, m.index - 3), m.index))) continue;
    for (const n of (m[1] ?? m[2] ?? '').split(/[^\d]+/)) if (n) out.push(String(+n));
  }
  return out;
};
const uniq = (xs: string[]) => [...new Set(xs)];
export function readNotice(
  text: string,
  listed: string[],
): { trains: string[]; cancelled: string[]; partial: string[] } {
  const cancelled: string[] = [],
    partial: string[] = [],
    named: string[] = [];
  const take = (s: string, ns: string[]) => {
    const whole = [...s.matchAll(/(\d{1,4})\s*次?\s*(?:列車)?\s*全程(?:停駛|取消)/g)].map((m) => String(+m[1]));
    cancelled.push(...whole);
    (SECTION.test(s) ? partial : cancelled).push(
      ...(ns.length ? ns : LISTED.test(s) ? listed : []).filter((n) => !whole.includes(n)),
    );
  };
  for (const s of text.split(/[。；;\n\r]+/)) {
    const ns = numbers(s);
    named.push(...ns);
    if (!STOP.test(s)) continue;
    if (!BACK.test(s)) {
      take(s, ns);
      continue;
    }
    // "105次停駛，其餘照常行駛", "1288次苗栗=竹南間停駛，竹南=基隆間照常行駛": both in one sentence. What runs must be something else than what stops, or nothing is taken from it
    const bits = s.split(/[，,]/);
    if (
      bits.some(
        (b) => BACK.test(b) && (STOP.test(b) || !(/其餘|其他|另/.test(b) || SECTION.test(b) || numbers(b).length)),
      )
    )
      continue;
    let who: string[] = [];
    for (const b of bits) {
      const n = numbers(b);
      if (n.length) who = n;
      if (STOP.test(b)) take(b, who);
    }
  }
  const p = uniq(partial).filter((n) => !cancelled.includes(n));
  return { trains: uniq([...listed, ...named]), cancelled: uniq(cancelled), partial: p };
}
const RUN = '(?:行車|行駛|通車|通行|運轉|運行|運作|營運)',
  IMPACT = {
    single: new RegExp(`單線(?:雙向|${RUN})`),
    blocked: /不通|中斷|無法通行|(?:停止|暫停)營運|全線停駛|雙向停駛|阻斷|封鎖/,
    /** Trains stop on a stretch: the line is closed, unless the sentence is about certain trains. */ halted:
      new RegExp(
        `(?:間|全線|路線|雙向|雙線|^列車|^各級列車)[^，]{0,8}(?:(?:停止|暫停)${RUN}|停駛)|^(?:暫時)?(?:停止|暫停)${RUN}`,
      ),
    restored: new RegExp(
      `恢復(?:雙線|全線|雙向|正常|全面)*(?:正常|雙線|雙向|${RUN})|已[^，]{0,14}(?:排除|搶通|修復)|搶通完成`,
    ),
    soon: /預計|預估|預定|可望|將於|待|評估|尚未|無法|未能/,
  };
/** A notice bit by bit, each with the state of the line it speaks of, if any. */
const states = (text: string) =>
  text.split(/[。；;\n]+/).flatMap((line) => {
    const some = numbers(line).length > 0 || /部分|部份/.test(line);
    return line
      .split(/[，,]+/)
      .map((s, i, bits) => ({
        s,
        is: IMPACT.single.test(s)
          ? ('single' as const)
          : IMPACT.restored.test(s) &&
              !IMPACT.soon.test(s) &&
              !(
                /\d\s*次/.test(s) && !/[間線]|雙向|事故|故障|障礙/.test(s)
              ) /* a train that runs again, not the line */ &&
              !(
                i &&
                /預[計估定]/.test(bits[i - 1]) &&
                !/已/.test(bits[i - 1])
              ) /* "預估於明日04時30分搶通，恢復雙線行車" */
            ? ('restored' as const)
            : IMPACT.blocked.test(s) || (!some && IMPACT.halted.test(s))
              ? ('blocked' as const)
              : ('' as const),
      }));
  });
/**
 * Read from the words. An updated notice tells the story in order ("自19:40起單線雙向行車，已於21:10恢復雙線行車"), so the last state it
 * names stands. One track closed beside another in use is single-track running, whichever is said first.
 */
export function impactOf(text: string): Alert['impact'] {
  let now: Alert['impact'] = '',
    stays = false;
  for (const { s, is } of states(text)) {
    if (!is) continue;
    if (is === 'restored' && stays) continue;
    if (is === 'blocked' && now === 'single' && /[東西]正線|單邊|一線/.test(s)) continue;
    now = is;
    stays = is !== 'restored' && /仍/.test(s);
  }
  return now || (/延誤|誤點|慢行|慢速|減速|限速|晚點|晚分/.test(text) ? 'slow' : '');
}
/** The stretch of the text that tells since when things are as they are: for a line that is open again, only what is said of that. */
function telling(text: string): string {
  const all = states(text),
    k = all.findLastIndex((x) => x.is === 'restored');
  if (impactOf(text) !== 'restored') return text;
  let i = k;
  while (i > 0 && (!all[i - 1].is || all[i - 1].is === 'restored')) i--;
  return all
    .slice(i, k + 1)
    .map((x) => x.s)
    .join('，');
}
const DAY = '(?:今|昨|本|明)?日?\\s*(?:\\d{1,2}\\s*[/月]\\s*\\d{1,2}\\s*日?|[(（]\\s*\\d{1,2}\\s*[)）]\\s*日?)?\\s*',
  PART = '(凌晨|清晨|上午|中午|下午|晚上|晚間|夜間)?\\s*',
  TIME = '(\\d{1,2})\\s*[:：時點]\\s*(\\d{2})?\\s*分?';
const hourOf = (part: string | undefined, h: string) =>
  /下午|晚上|晚間|夜間/.test(part ?? '') && +h < 12 ? +h + 12 : +h;
// no look-behind here: Safari before 16.4 would not load the page at all
const FROM = new RegExp(`(預[計估定]\\s*)?(?:自|從|於)?\\s*${DAY}${PART}${TIME}\\s*(?:起|發生)`, 'g'),
  DONE = new RegExp(`()已\\s*(?:自|從|於)?\\s*${DAY}${PART}${TIME}`),
  OPEN = new RegExp(`()(?:於|至)\\s*${DAY}${PART}${TIME}\\s*(?:恢復|搶修完|完成|搶通|放行)`);
/** "自23:03起" read against the notice's latest time (an updated notice speaks of the hours since): the same day, or the day before if that would be after the notice. */
export function sinceOf(text: string, ref: number | null): number | null {
  const say = telling(text),
    back = impactOf(text) === 'restored',
    m =
      [...say.matchAll(FROM)].find((x) => !x[1] && !(back && x[0].endsWith('發生'))) ??
      (back ? (DONE.exec(say) ?? OPEN.exec(say)) : null),
    hh = m ? hourOf(m[2], m[3]) : 99,
    mm = +(m?.[4] ?? 0);
  if (!m || ref === null || hh > 23 || mm > 59) return null;
  const day = Date.parse(`${new Date(ref + 288e5).toISOString().slice(0, 10)}T00:00:00+08:00`),
    at = day + (hh * 3600 + mm * 60) * 1000;
  return at > ref + 3 * 3600e3 ? at - 864e5 : at; // a little after the notice is the same day (written ahead); far after is last night
}
/** "預計01:30恢復通車" read forward from the notice: the same day, or the next if that time has already passed. */
export function expectOf(text: string, ref: number | null): number | null {
  const m =
    /預[計估定]\s*(?:於|在)?\s*(?:今|明)?\s*(?:[(（]\s*\d{1,2}\s*[)）]|\d{1,2}(?=\s*日))?\s*日?\s*(?:凌晨|上午|中午|下午|晚上|晚間|夜間)?\s*(\d{1,2})\s*[:：時]\s*(\d{2})?\s*分?\s*(?:前|左右|許)?\s*(?:恢復|搶通|搶修|通車|復駛|修復|排除|完成)/.exec(
      text,
    ) ??
    /預[計估定](?:恢復|修復|搶通|通車)(?:時間)?\s*[:：為於]?\s*(?:今|明)?日?\s*(?:凌晨|上午|中午|下午|晚上|晚間)?\s*(\d{1,2})\s*[:：時]\s*(\d{2})?/.exec(
      text,
    );
  if (!m || ref === null) return null;
  let hh = +m[1];
  const mm = +(m[2] ?? 0),
    pm = /下午|晚上|晚間/.test(m[0]) && hh < 12;
  if (pm) hh += 12;
  if (hh > 23 || mm > 59) return null;
  const day =
      Date.parse(`${new Date(ref + 288e5).toISOString().slice(0, 10)}T00:00:00+08:00`) + (/明/.test(m[0]) ? 864e5 : 0),
    at = day + (hh * 3600 + mm * 60) * 1000;
  return at < ref - 3600e3 ? at + 864e5 : at;
}
/** "以東正線單線雙向行車" names the track in use, "西正線封鎖" the one that is not. */
export function closedTrack(text: string): Alert['closed'] {
  const use = /([東西])\s*(?:正)?線\s*(?:為|採|以)?\s*單線/.exec(text);
  if (use) return use[1] === '東' ? 'west' : 'east';
  const shut = /([東西])正線[^。，；,;]{0,20}(?:封鎖|不通|故障|中斷|脫落|斷裂|無電|受阻|出軌|異狀|事故|搶修)/.exec(
    text,
  );
  return shut ? (shut[1] === '東' ? 'east' : 'west') : '';
}
const HARM = '出軌|脫軌|車輛故障|集電弓故障|動力異常|故障|異常|撞及|擦撞|撞',
  what = (w: string) => (/軌/.test(w) ? '出軌' : /撞/.test(w) ? '碰撞' : '故障');
/** "西正線128次車輛故障", "132次(3000型自強號)於柳營站內…轉向架出軌", "民眾侵入路線遭149次撞及". Not "402次因電車線故障": that is the line. */
export function causeOf(text: string): Alert['cause'] {
  const out = new Map<string, string>();
  for (const s of text.replace(/[(（][^)）]*[)）]/g, '').split(/[。，；,;\n]+/)) {
    const m = new RegExp(`(\\d{1,4})\\s*次([^、]{0,30}?)(${HARM})`).exec(s);
    if (m && !/電車線|電力|號誌|轉轍|道岔|設備|軌道|鋼軌|路線|平交道|影響|\d\s*次/.test(m[2]))
      out.set(String(+m[1]), what(m[3]));
  }
  return [...out].map(([no, w]) => ({ no, what: w }));
}
/** TRA's station boards: "station|train" rows with RunningStatus 2 (cancelled). */
export function parseCancels(j: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const x of (((j ?? {}) as { StationLiveBoards?: unknown }).StationLiveBoards as Record<string, unknown>[]) ?? [])
    if (x && x.RunningStatus === 2) {
      const no = String(+str(x.TrainNo) || str(x.TrainNo)),
        st = str(x.StationID);
      if (no && st) (out[no] ??= []).push(st);
    }
  return out;
}
// TDX fills a time it does not have with "0001-01-01T00:00:00+08:06"; read literally, an open-ended notice would look long over.
const time = (s: unknown) => {
  const v = typeof s === 'string' ? Date.parse(s) : NaN;
  return Number.isFinite(v) && v > Date.UTC(2000, 0) ? v : null;
};
const str = (s: unknown) => (typeof s === 'string' ? s.trim() : '');
/** Turns the Alert API reply into notices worth showing. A quiet day may come back as no list, an empty list, or "operating normally". */
export function parseAlerts(j: unknown, now = Date.now()): AlertFeed {
  const o = (j ?? {}) as { UpdateTime?: string; UpdateInterval?: number; SrcUpdateTime?: string; Alerts?: unknown };
  const list = (Array.isArray(o.Alerts) ? o.Alerts : []).flatMap((x): Alert[] => {
    const a = (x ?? {}) as Record<string, unknown>,
      sc = (a.Scope ?? {}) as Record<string, unknown>,
      arr = (k: string) => (Array.isArray(sc[k]) ? (sc[k] as Record<string, unknown>[]) : []);
    // Descriptions may open with a "隆田 <--> 善化 : " header that repeats the section; Effect may be a bare number code (254).
    const title = str(a.Title),
      text = str(a.Description)
        .replace(/^[^\n:：]{1,24}<-*>[^\n:：]{1,24}\s*[:：]\s*/, '')
        .trim(),
      effect = /^\d*$/.test(str(a.Effect)) ? '' : str(a.Effect),
      reason = str(a.Reason),
      listed = uniq(
        arr('Trains')
          .map((t) => String(+str(t.TrainNo) || str(t.TrainNo)))
          .filter(Boolean),
      );
    const read = readNotice([title, text, effect].join('。'), listed),
      status = typeof a.Status === 'number' ? a.Status : 2,
      end = time(a.EndTime);
    if (end !== null && end < now) return [];
    // "operating normally" is no notice; "restored to normal" is, for three hours, so the trouble does not vanish without a word
    const all = [title, text, effect].join('。'),
      impact = impactOf(all),
      at = time(a.UpdateTime) ?? time(a.PublishTime) ?? time(a.StartTime);
    const quiet =
      status === 1 &&
      !read.cancelled.length &&
      !read.partial.length &&
      (impact === '' || impact === 'slow') &&
      (!title || /正常/.test(title + text));
    if (quiet || (!title && !text && !effect)) return [];
    if (impact === 'restored' && at !== null && now - at > 3 * 3600e3) return [];
    return [
      {
        id: str(a.AlertID) || `${title}|${str(a.PublishTime)}`,
        title: title || effect || text.slice(0, 40),
        text,
        effect,
        reason,
        url: /^https?:\/\//.test(str(a.AlertURL)) ? str(a.AlertURL) : '',
        status,
        level: [1, 2, 3].includes(a.Level as number) ? (a.Level as number) : 0,
        direction: [0, 1, 2].includes(a.Direction as number) ? (a.Direction as number) : -1,
        start: time(a.StartTime),
        end,
        published: time(a.PublishTime),
        updated: time(a.UpdateTime),
        closed: impact === 'single' ? closedTrack(all) : '',
        cause: causeOf(all),
        stations: uniq(
          arr('Stations')
            .map((s) => str(s.StationID))
            .filter(Boolean),
        ),
        lines: uniq(
          [...arr('Lines').map((l) => str(l.LineName)), ...arr('Routes').map((l) => str(l.RouteName))].filter(Boolean),
        ),
        sections: arr('LineSections')
          .map((l) => ({
            a: str(l.StartingStationID),
            b: str(l.EndingStationID),
            an: str((l.StartingStationName as { Zh_tw?: string } | undefined)?.Zh_tw ?? l.StartingStationName),
            bn: str((l.EndingStationName as { Zh_tw?: string } | undefined)?.Zh_tw ?? l.EndingStationName),
            note: str(l.Description),
          }))
          .filter((l) => l.a || l.b),
        ...read,
        impact,
        expect: expectOf(all, time(a.UpdateTime) ?? time(a.PublishTime) ?? time(a.StartTime)),
        bridge: /公路(?:汽車)?接駁|接駁(?:車|巴士|專車)|改以.{0,6}接駁/.test(all),
        openEnd: end !== null && new Date(end + 288e5).toISOString().slice(11, 19) === '23:59:59',
        since: sinceOf(text, time(a.UpdateTime) ?? time(a.PublishTime) ?? time(a.StartTime)),
      },
    ];
  });
  const rank = (a: Alert) =>
    (a.status === 0 || a.cancelled.length || a.impact === 'blocked'
      ? 0
      : a.impact === 'single'
        ? 1
        : a.impact === 'restored'
          ? 5
          : a.level || 4) + (a.start !== null && a.start > now ? 10 : 0);
  list.sort((a, b) => rank(a) - rank(b) || (b.published ?? 0) - (a.published ?? 0));
  return { at: time(o.SrcUpdateTime) ?? time(o.UpdateTime) ?? now, list, next: nextUpdate(o) };
}

const TROUBLE =
  /事故|出軌|脫軌|故障|異常|異狀|脫落|斷裂|搶修|搶通|撞|侵入|感電|受阻|中斷|不通|坍方|土石流|落石|淹水|積水|翻覆|傾倒|倒塌|地震|颱風|豪大?雨|堰塞湖|高低差/;
/**
 * TRA's news about trains that cannot run as they should, as notices. Most of its news is about jobs, tickets and extra trains. Titles are brought up to
 * date, the text below often tells the whole day, so the title goes first. News is seldom taken back: how long it counts is for the page to judge (see newsNow).
 */
export function parseNews(j: unknown, now = Date.now()): Alert[] {
  const list = ((j ?? {}) as { Newses?: unknown }).Newses;
  return (Array.isArray(list) ? list : [])
    .flatMap((x): Alert[] => {
      const a = (x ?? {}) as Record<string, unknown>,
        full = str(a.Title).replace(/\s+/g, ' '),
        text = str(a.Description),
        at = time(a.PublishTime),
        all = `${full}。${text}`;
      if (!full || at === null || now - at > 864e5 || at > now + 3600e3) return [];
      // "除…外，其餘列車正常行駛" for a typhoon, or two stretches with different fates, is no state of one line; and hope in the title is not undone by the text
      const said = impactOf(full),
        below = impactOf(text),
        kinds = new Set(
          states(full)
            .map((x) => x.is)
            .filter(Boolean),
        ),
        broad =
          (/因應|其餘|各級列車|明\s*[(（日]/.test(
            full.replace(/預[計估定][^，；]*/g, ''),
          ) /* "預估於明日04時30分搶通" is of tonight */ &&
            !(said === 'restored' && !/停駛/.test(full))) ||
          (kinds.size > 1 &&
            new Set([...full.matchAll(/([一-鿿]{2})[=＝]([一-鿿]{2})/g)].map((m) => [m[1], m[2]].sort().join())).size >
              1);
      if (broad && !/停駛|停止|不通|減速|慢行|機動|封閉|搶修/.test(full)) return []; // "第9報 全線各級列車正常行駛"
      const impact: Alert['impact'] = broad
        ? ''
        : said && said !== 'slow'
          ? said
          : below === 'restored' && (IMPACT.soon.test(full) || STOP.test(full))
            ? said
            : below || said;
      if (
        !(TROUBLE.test(full) || (/停駛/.test(full) && /颱風|豪大?雨|地震/.test(text))) ||
        !(impact || broad || /停駛|延誤|搶修|折返|接駁/.test(all))
      )
        return [];
      const title = full
          .replace(/^(?:今|昨)?(?:日)?\s*[(（]\s*[\d/]+\s*[)）]\s*日?\s*/, '')
          .replace(/^[今昨]日\s*(?=\d{1,4}\s*次)/, '')
          .replace(/^(?:國營)?(?:臺|台)鐵(?:公司)?(?=\S)/, ''),
        read = readNotice(all, []),
        start = broad
          ? null
          : (sinceOf(impact === said ? full : all, at) ??
            (impact === 'restored' ? null : firstTime(all.replace(/預[計估定][^，。；]*/g, ''), at)));
      return [
        {
          id: str(a.NewsID) || `${title}|${at}`,
          title,
          text,
          effect: '',
          reason: '',
          url: /^https?:\/\//.test(str(a.NewsURL)) ? str(a.NewsURL) : '',
          status: 2,
          level: 0,
          direction: -1,
          start: null,
          end: null,
          published: at,
          updated: time(a.UpdateTime),
          stations: [],
          lines: [],
          sections: [],
          trains: read.trains,
          cancelled: [],
          partial: [],
          /* which trains do not run comes from the boards: news speaks of days to come too */ impact,
          expect: expectOf(full, at) ?? expectOf(text, at),
          bridge: /公路(?:汽車)?接駁/.test(all),
          openEnd: false,
          since: start,
          closed: impact === 'single' ? closedTrack(all) : '',
          cause: causeOf(full).length ? causeOf(full) : causeOf(text),
          news: true,
        },
      ];
    })
    .sort((a, b) => b.published! - a.published!);
}
/** The first time of day a piece of news gives, before it was published: when it happened. */
function firstTime(text: string, ref: number): number | null {
  const day = Date.parse(`${new Date(ref + 288e5).toISOString().slice(0, 10)}T00:00:00+08:00`);
  for (const m of text.matchAll(/(\d{1,2})\s*[:：時]\s*(\d{2})/g)) {
    const at = day + (+m[1] * 60 + +m[2]) * 60_000;
    if (+m[1] < 24 && +m[2] < 60 && at <= ref) return at;
  }
  return null;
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
