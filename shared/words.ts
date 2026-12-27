// Reading the words of TRA's notices and news. Only what they state is used: a train counts as not running only if a sentence names it and says so.
/** blocked: trains cannot pass; single: one track for both directions; slow: delays only; restored: running again. */
export type Impact = 'blocked' | 'single' | 'slow' | 'restored' | '';

const NUM =
  /(?:第\s*)?((?:\d{1,4}\s*(?:次)?\s*[、,，及和與／/]\s*)*\d{1,4})\s*(?:次|車次)|車次\s*[:：]?\s*((?:\d{1,4}\s*[、,，及和與／/]?\s*)+)/g;
export const STOP = /停駛|停開|取消行駛|不行駛|停運|取消班次|取消開行/, // "取消停靠某站" is a skipped stop, not a cancelled train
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
export const uniq = (xs: string[]) => [...new Set(xs)];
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
export const HOPE = IMPACT.soon;
/** A notice bit by bit, each with the state of the line it speaks of, if any. */
export const states = (text: string) =>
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
export function impactOf(text: string): Impact {
  let now: Impact = '',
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
/** "發生時間：115年12月26日15時09分", as TRA's news gives it below the title. */
export function beganOf(text: string): number | null {
  const m =
    /發生時間\s*[:：]?\s*(\d{2,4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日[^\d\n]{0,6}(\d{1,2})\s*[:：時]\s*(\d{2})/.exec(
      text,
    );
  if (!m) return null;
  const [y, mo, d, hh, mm] = m.slice(1).map(Number),
    at = Date.UTC(y < 1911 ? y + 1911 : y, mo - 1, d, hh - 8, mm);
  return mo > 12 || d > 31 || hh > 23 || mm > 59 ? null : at;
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
export function closedTrack(text: string): 'east' | 'west' | '' {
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
export function causeOf(text: string): { no: string; what: string }[] {
  const out = new Map<string, string>();
  for (const s of text.replace(/[(（][^)）]*[)）]/g, '').split(/[。，；,;\n]+/)) {
    const m = new RegExp(`(\\d{1,4})\\s*次([^、]{0,30}?)(${HARM})`).exec(s);
    if (m && !/電車線|電力|號誌|轉轍|道岔|設備|軌道|鋼軌|路線|平交道|影響|\d\s*次/.test(m[2]))
      out.set(String(+m[1]), what(m[3]));
  }
  return [...out].map(([no, w]) => ({ no, what: w }));
}

const LIST = String.raw`(?<list>(?:(?<!\d)\d{1,4}(?!\d)\s*次?\s*[、及和與,，]?\s*)+)`,
  ENDS = String.raw`(?<from>[一-鿿]{2,8})\s*[=＝～~-]\s*(?<to>[一-鿿]{2,5}?)\s*`,
  ENDS_THEN_TRAINS = new RegExp(`${ENDS}間?\\s*${LIST}`, 'g'),
  TRAINS_THEN_ENDS = new RegExp(`${LIST}${ENDS}間`, 'g');

export interface Off {
  no: string;
  /** The day it is of, "20261227". */ date: string;
  /** The two ends the words give, as written: other words may come before the first. */ from: string;
  to: string;
}
/**
 * Trains taken off for a day that the words name: "明(27)日新營=潮州間3117次(新營05時02分開)、…及高雄=嘉義間3118次(…)停駛", or with the train first: "3168次潮州=嘉義間(…)停駛".
 * Such a sentence comes in the news before or without the boards. Only one that gives a single day, and both ends for every train, is read; a further
 * item of the same list need not say the day again. Whether those are the ends of the whole run is for the timetable to say.
 */
export function datedOff(text: string, ref: number | null): Off[] {
  if (ref === null) return [];
  let day = ''; // of the sentence just read, for the next
  return text
    .split(/[。；\n]/)
    .filter((s) => s.trim())
    .flatMap((s) => {
      const before = day,
        days = uniq(
          [...s.matchAll(/[(（]\s*(?:\d{1,2}[/月])?(\d{1,2})\s*日?\s*[)）]\s*日?|\d{1,2}[/月](\d{1,2})\s*日?/g)].map(
            (m) => m[1] ?? m[2],
          ),
        );
      day = '';
      if (!/停駛\s*$/.test(s) || /預[計估定]|可能|視|除|改|折返|截短|延後|恢復/.test(s.replace(/恢復通車前/, '')))
        return [];
      if (days.length > 1 || (!days.length && (!before || /[今昨明後翌次]日|每日|即日/.test(s)))) return [];
      const at = Array.from({ length: 8 }, (_, i) => new Date(ref + 288e5 + (i - 1) * 864e5)).find(
          (d) => d.getUTCDate() === +days[0],
        ),
        date = days.length ? at?.toISOString().slice(0, 10).replace(/-/g, '') : before;
      if (!date) return [];
      const bare = s.replace(/[(（][^)）]*[)）]/g, ' '),
        named = uniq([...bare.matchAll(/(\d{1,4})\s*次/g)].map((m) => String(+m[1]))),
        // the train first and then from where to where, or the other way round
        ahead = bare.search(/\d\s*次/) < bare.search(/[=＝～~-]/),
        out = [...bare.matchAll(ahead ? TRAINS_THEN_ENDS : ENDS_THEN_TRAINS)].flatMap(({ groups: g }) =>
          [...g!.list.matchAll(/\d+/g)].map(([no]) => ({ no: String(+no), date, from: g!.from, to: g!.to })),
        );
      if (!out.length || !named.every((no) => out.some((x) => x.no === no))) return [];
      day = date;
      return out;
    });
}
