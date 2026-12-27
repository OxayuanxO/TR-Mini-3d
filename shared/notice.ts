// TRA's notices, news and closed lines from its own pages and from TDX, turned into one form the page can show and use.
import { HUB, URLS } from './config.ts';
import {
  beganOf,
  causeOf,
  closedTrack,
  datedOff,
  expectOf,
  HOPE,
  impactOf,
  readNotice,
  sinceOf,
  states,
  STOP,
  uniq,
  type Off,
} from './words.ts';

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
  /** Trains it takes off on a day it names. */ off?: Off[];
  /** What the words say about the line, since TDX's own Level does not (a fatal accident that closed the line came as "light", 2026-12-16):
   * blocked = trains cannot pass, single = one track for both directions, slow = delays only, restored = running again. */
  impact: 'blocked' | 'single' | 'slow' | 'restored' | '';
  /** The end time is TDX's "until further notice" stand-in (23:59:59), not a promise. */ openEnd: boolean;
  /** When the trouble began if the text says so ("自23:03起"); TDX's StartTime is when the notice took effect, which can be later. */ since:
    number | null;
  /** When it happened, if the words give day and time. */ began?: number;
  /** When the text expects the line back ("預計01:30恢復通車"), if it says. */ expect: number | null;
  /** Buses replace trains somewhere ("公路接駁"). */ bridge: boolean;
  /** The track out of use while the other takes both directions, if the words say which: 東正線 is the one of 逆行 (odd numbers), 西正線 that of 順行. */ closed:
    'east' | 'west' | '';
  /** Trains the words give as the trouble itself, not as delayed by it, and what happened to them. */ cause: {
    no: string;
    what: string;
  }[];
  /** From TRA's news (最新消息), not from its notices. */ news?: boolean;
  /** Where it was read; TDX if not given. */ from?: Origin;
  /** The place in TRA's own words ("新營-林鳳營"), where its page gives one. */ place?: string;
  /** No longer listed since then, though nobody has said that it is over. */ gone?: number;
  /** When the first notice on it came, if this one took its place. */ first?: number;
}
export type Origin = 'lines' | 'news' | 'tdx';
/** A row of TRA's page of closed lines (路線運行狀態). Times in seconds. */
export interface LineItem {
  line: string;
  place: string;
  text: string;
  /** What it says of the end: "評估中" or a time. */ expect: string;
  /** The page's own word for how bad it is, from the colour of its mark: "列車延誤 (Delay)". */ level: string;
  at: number;
  gone?: number;
  first?: number;
}
/** A piece of TRA's news (最新消息), from its page or from TDX. */
export interface NewsItem {
  id: string;
  title: string;
  text: string;
  url: string;
  at: number;
  updated?: number;
  gone?: number;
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
export const nextUpdate = (j: { UpdateTime?: string; UpdateInterval?: number }) => {
  const at = time(j.UpdateTime),
    s = j.UpdateInterval ?? 0;
  return at && s > 0 && s <= 3600 ? at + s * 1000 : undefined;
};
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
export const time = (s: unknown) => {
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
    // "operating normally" is no notice; "restored to normal" is, so that the trouble does not vanish without a word. How long it is shown is for the page to say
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
    if (impact === 'restored' && at !== null && now - at > HUB.after) return [];
    return [
      {
        id: str(a.AlertID) || `${title}|${str(a.PublishTime)}`,
        title: title || effect || text.slice(0, 40),
        text,
        effect,
        reason,
        url: /^https?:\/\//.test(str(a.AlertURL)) ? str(a.AlertURL) : '',
        from: 'tdx',
        ...(typeof a.gone === 'number' ? { gone: a.gone * 1000 } : {}),
        ...(typeof a.first === 'number' ? { first: a.first * 1000 } : {}),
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

const LINES_URL = `${URLS.railway}/tip/tip007/tip711/blockList`;
const TROUBLE =
  /事故|出軌|脫軌|故障|異常|異狀|脫落|斷裂|搶修|搶通|撞|侵入|感電|受阻|中斷|不通|坍方|土石流|落石|淹水|積水|翻覆|傾倒|倒塌|地震|颱風|豪大?雨|堰塞湖|高低差/;
/** The news in TDX's own form. */
export function newsItems(j: unknown): NewsItem[] {
  const list = ((j ?? {}) as { Newses?: unknown }).Newses;
  return (Array.isArray(list) ? list : []).flatMap((x): NewsItem[] => {
    const a = (x ?? {}) as Record<string, unknown>,
      title = str(a.Title).replace(/\s+/g, ' '),
      at = time(a.PublishTime),
      updated = time(a.UpdateTime);
    return title && at !== null
      ? [
          {
            id: str(a.NewsID) || `${title}|${at}`,
            title,
            text: str(a.Description),
            url: /^https?:\/\//.test(str(a.NewsURL)) ? str(a.NewsURL) : '',
            at: at / 1000,
            ...(updated === null ? {} : { updated: updated / 1000 }),
          },
        ]
      : [];
  });
}
export const parseNews = (j: unknown, now = Date.now()): Alert[] => readNews(newsItems(j), now);
/** Whether a title may be about trains that cannot run as they should: most of TRA's news is about jobs, tickets and extra trains. */
export const mayMatter = (title: string) => TROUBLE.test(title) || /停駛/.test(title);
/**
 * TRA's news about trains that cannot run as they should, as notices. Titles are brought up to date, the text below often tells the
 * whole day, so the title goes first. News is seldom taken back: how long it counts is for the page to judge.
 */
export function readNews(list: NewsItem[], now = Date.now()): Alert[] {
  return list
    .flatMap((a): Alert[] => {
      const full = a.title.replace(/\s+/g, ' ').trim(),
        { text } = a,
        at = a.at * 1000,
        all = `${full}。${text}`;
      if (!full || now - at > 864e5 || at > now + 3600e3) return [];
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
          : below === 'restored' && (HOPE.test(full) || STOP.test(full))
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
        began = beganOf(text),
        start = broad
          ? null
          : (sinceOf(impact === said ? full : all, at) ??
            (impact === 'restored' ? null : firstTime(all.replace(/預[計估定][^，。；]*/g, ''), at)));
      return [
        {
          id: a.id,
          title,
          text,
          effect: '',
          reason: '',
          url: a.url,
          status: 2,
          level: 0,
          direction: -1,
          start: null,
          end: null,
          published: at,
          updated: a.updated ? a.updated * 1000 : null,
          stations: [],
          lines: [],
          sections: [],
          trains: read.trains,
          cancelled: [],
          partial: [],
          /* which trains do not run now comes from the boards; those of a day the words name are kept with it */
          off: datedOff(text, at),
          impact,
          expect: expectOf(full, at) ?? expectOf(text, at),
          bridge: /公路(?:汽車)?接駁/.test(all),
          openEnd: false,
          since: start,
          closed: impact === 'single' ? closedTrack(all) : '',
          cause: causeOf(full).length ? causeOf(full) : causeOf(text),
          news: true,
          from: 'news',
          ...(began !== null && began <= at ? { began } : {}),
          ...(a.gone ? { gone: a.gone * 1000 } : {}),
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

/** The rows of TRA's page of closed lines as notices. The page gives the place, the words and TRA's own rating; the rest is read from the words. */
export function readLines(list: LineItem[], now = Date.now()): Alert[] {
  return list.flatMap((x): Alert[] => {
    const at = x.at * 1000,
      { text } = x,
      place = x.place.replace(/\s+/g, ''),
      said = /恢復正常/.test(x.level) ? 'restored' : impactOf(text) || (/延誤/.test(x.level) ? 'slow' : '');
    if ((!text && !place) || at > now + 3600e3) return [];
    if (said === 'restored' && now - at > HUB.after) return [];
    const read = readNotice(text, []),
      why = (/(?:受|因)([^，。；]{2,40}?)影響/.exec(text)?.[1] ?? '').replace(/^.*?[=＝－—–~～至到-].*?間/, '').trim();
    return [
      {
        id: `${x.line}|${place}|${x.at}`,
        title: why ? `${why}：${place}` : place || text.slice(0, 40),
        text,
        effect: '',
        reason: why,
        url: LINES_URL,
        status: 2,
        level: /甲級/.test(x.level) ? 1 : /乙級/.test(x.level) ? 2 : 0,
        direction: -1,
        start: null,
        end: null,
        published: at,
        updated: at,
        stations: [],
        lines: x.line ? [x.line] : [],
        sections: [],
        ...read,
        impact: said,
        expect: expectOf(text, at) ?? expectOf(`預計恢復時間:${x.expect}`, at),
        bridge: /公路(?:汽車)?接駁|接駁(?:車|巴士|專車)/.test(text),
        openEnd: false,
        since: sinceOf(text, at),
        closed: said === 'single' ? closedTrack(text) : '',
        cause: causeOf(text),
        from: 'lines',
        place,
        ...(x.gone ? { gone: x.gone * 1000 } : {}),
        ...(x.first ? { first: x.first * 1000 } : {}),
      },
    ];
  });
}

/** The red note on TRA's page of one train: "本日132車次彰化=七堵改PP替駛 本列車臺南-彰化間停駛". Stations by name. */
export function readTrainNote(note: string): {
  off: [string, string][];
  instead: { a: string; b: string; by: string }[];
} {
  const off: [string, string][] = [],
    instead: { a: string; b: string; by: string }[] = [],
    FROM_TO = '(?:本列車|車次)?([一-鿿]{2,6}?)站?\\s*[=＝－—–~～至到-]\\s*([一-鿿]{2,6}?)站?\\s*間?';
  for (const part of note.split(/[。；;，,\s]+/)) {
    const a = new RegExp(`${FROM_TO}(?:暫時|臨時)?停駛`).exec(part);
    if (a) off.push([a[1], a[2]]);
    const b = new RegExp(`${FROM_TO}改(?:由|以|用)?([^替]{1,14}?)(?:列車|車組)?(?:替駛|代駛|行駛)`).exec(part);
    if (b) instead.push({ a: b[1], b: b[2], by: b[3] });
  }
  return { off, instead };
}
