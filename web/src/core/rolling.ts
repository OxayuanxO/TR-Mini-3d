// Which train set a run is drawn with. The timetable names the model for most expresses; everything else follows the editable rules in
// data/formations.json and is an estimate, unless someone picked the set by hand in this browser.
import type { Data, Run } from './data.ts';

export interface StockSet {
  name: string;
  /** Which of several colours of the same train this is. */ tone?: string;
  group: string;
  cars: string[];
  /** Pulled by a locomotive, which always leads. */ hauled?: boolean;
  /** Car numbers, when they do not simply count from 1. */ nums?: string[];
  text: string;
}
interface Rule {
  set?: string;
  among?: [string, number][];
  cls?: string[];
  no?: string[];
  lines?: string[];
  lat?: [number, number];
  /** Words TRA's own note on the train has to contain. */ note?: string;
  /** Days of the week, 0 = Sunday. */ days?: number[];
  /** Looks the train up in the depots' duties. */ duty?: boolean;
  /** Judges by the trains on the duties that are most like this one. */ like?: boolean;
  src?: 'official';
  why: string;
}
export interface Choice {
  id: string;
  src: 'official' | 'estimate' | 'manual';
  why: string;
  /** Where the colour comes from, always an estimate; `src` is about the model. */ tone?: string;
}
/** How trains go round day after day: see the notes in data/formations.json. */
interface Duty {
  by: string;
  runs: string;
}
interface Periods<D extends Duty> {
  periods: { from: string; duties: D[] }[];
}
type Tone = 'red' | 'green' | 'blue';
interface Tones extends Periods<Duty & { tones: Partial<Record<Tone, number>> }> {
  sets: Record<Tone, string>;
  fleet: Record<Tone, number>;
}
type Duties = Periods<Duty & { among: [string, number][] }>;
/** How often each set runs from or to a station and under each hundred of numbers, by the duties. */
interface Like {
  ends: Record<string, Record<string, number>>;
  nos: Record<string, Record<string, number>>;
  all: Record<string, number>;
}
export const fullName = (s: StockSet) => (s.tone ? `${s.name}（${s.tone}）` : s.name);
const KEY = 'tra-stock';
const hash = (s: string) => {
  let n = 2166136261;
  for (const c of s) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  return (n >>> 0) / 4294967296;
};
/** Picks from a weighted list; the same seed always gives the same pick. */
const draw = <T>(list: [T, number][], seed: string): T => {
  let left = hash(seed) * list.reduce((n, [, w]) => n + w, 0);
  for (const [x, w] of list) {
    if (left < w) return x;
    left -= w;
  }
  return list[0][0];
};
const dayOf = (date: string) => Math.round(Date.parse(`${date.replace(/(\d{4})(\d\d)/, '$1-$2-')}T00:00:00Z`) / 864e5);
/** The duty a train belongs to, and which of the trains on that duty has it on this date: whichever one runs the evening train today runs tomorrow's morning one too. */
const onDuty = <D extends Duty>(
  t: Periods<D> | null,
  run: Run,
  went: Record<string, string[]>,
): { d: D; seed: string } | null => {
  const c = run.train.calls,
    ran = went[run.train.no];
  if (ran && !ran.includes(`${c[0].c}>${c.at(-1)!.c}`)) return null; // the number has gone to another train since the duties were noted
  const date = run.date ?? '';
  for (const d of t?.periods.findLast((p) => p.from <= date)?.duties ?? []) {
    const days = d.runs.split('='),
      k = days.findIndex((x) => x.split('-').includes(run.train.no));
    if (k >= 0) return { d, seed: `${d.runs}${(((dayOf(date) - k) % days.length) + days.length) % days.length}` };
  }
  return null;
};
export class Rolling {
  sets: Record<string, StockSet>;
  local: Record<string, string> = {};
  version = 0;
  private rules: Rule[];
  private on = new Map<string, Set<string>>();
  private memo = new Map<string, Choice>();
  private data: Data;
  private tones: Tones | null;
  private duties: Duties | null;
  /** From where to where each number ran while the duties below were in force. */ private went: Record<
    string,
    string[]
  >;
  private like: Like | null;
  /** How TRA writes of the kinds of trains, and the set that is meant. */ private words: [RegExp, string][];
  /** What runs in a train's place today, in TRA's words. */
  instead: ((run: Run) => { by: string; a: string; b: string } | null) | null = null;
  constructor(
    data: Data,
    json: {
      sets: Record<string, StockSet>;
      rules: Rule[];
      tones?: Tones;
      duties?: Duties;
      went?: Record<string, string[]>;
      like?: Like;
      words?: [string, string][];
    },
  ) {
    this.data = data;
    this.tones = json.tones ?? null;
    this.duties = json.duties ?? null;
    this.went = json.went ?? {};
    this.like = json.like ?? null;
    this.words = (json.words ?? []).filter(([, id]) => json.sets[id]).map(([w, id]) => [new RegExp(w, 'i'), id]);
    this.sets = json.sets;
    this.rules = json.rules.filter((r) => r.duty || r.like || (r.among ?? [[r.set!, 1]]).every(([s]) => this.sets[s]));
    // the first stop of a branch is the junction, which every passing train touches
    for (const l of data.net.data.lines)
      this.on.set(l.name, new Set(l.stops.slice(/幹線|南迴/.test(l.name) ? 0 : 1).map(([c]) => c)));
    try {
      this.local = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, string>;
    } catch {
      this.local = {};
    }
  }
  private plain(cls: string) {
    return this.data.known?.(cls) ?? cls;
  }
  private fits(r: Rule, run: Run) {
    const t = run.train,
      c = t.calls;
    if (r.cls && !r.cls.includes(this.plain(t.cls))) return false;
    if (r.no && !r.no.includes(t.no)) return false;
    if (r.note && !run.note?.includes(r.note)) return false;
    if (r.days && !r.days.includes((dayOf(run.date ?? '') + 4) % 7)) return false;
    if (r.duty && !onDuty(this.duties, run, this.went)) return false;
    if (r.like && !this.like) return false;
    if (r.lines && !r.lines.some((l) => c.some((x) => !x.pass && this.on.get(l)?.has(x.c)))) return false;
    if (r.lat) {
      const a = [c[0].c, c.at(-1)!.c].map((x) => this.data.net.stations.get(x)?.p[1] ?? 0),
        m = (a[0] + a[1]) / 2;
      if (m < r.lat[0] || m > r.lat[1]) return false;
    }
    return true;
  }
  /** The trains the same cars run before and after this one on the day, nearest first. */
  private mates(run: Run): Run[] {
    const out: Run[] = [],
      seen = new Set([run.train.no]);
    let a: Run | null = run,
      b: Run | null = run;
    for (let n = 0; n < 12 && (a || b); n++) {
      a = (a && this.data.mate?.(a, -1)?.run) || null;
      b = (b && this.data.mate?.(b, 1)?.run) || null;
      for (const x of [a, b])
        if (x && !seen.has(x.train.no)) {
          seen.add(x.train.no);
          out.push(x);
        }
    }
    return out;
  }
  /** A local that is on no duty: with the cars of the train it goes on from or into, if that one is; otherwise with those most usual for its stations and numbers. With one number in ten taken off the duties this names the right cars for some 70 % of them, with whole duties gone for 45 %; drawing lots by the size of the fleets did for 28 % (test-use.ts). */
  private judge(run: Run): Choice {
    const mates = this.mates(run);
    for (const m of mates) {
      const d = onDuty(this.duties, m, this.went);
      if (d)
        return {
          id: draw(d.d.among, d.seed),
          src: 'estimate',
          why: `編組運用表沒有這班車；折返時刻與 ${m.train.no} 次相接，依那班車（${d.d.by}）推估是同一組`,
        };
    }
    const { ends, nos, all } = this.like!,
      total = Object.values(all).reduce((a, b) => a + b, 0),
      score: Record<string, number> = Object.fromEntries(
        Object.keys(all)
          .filter((k) => this.sets[k])
          .map((k) => [k, Math.log(all[k] / total + 0.001)]),
      ),
      list = [run, ...mates];
    for (const { train: t } of list)
      for (const [w, m] of [
        [0.4, ends[t.calls[0].c]],
        [0.4, ends[t.calls.at(-1)!.c]],
        [0.6, nos[Math.floor(+t.no / 100)]],
      ] as const) {
        if (!m) continue;
        const n = Object.values(m).reduce((a, b) => a + b, 0);
        for (const k of Object.keys(score)) {
          const p = all[k] / total;
          score[k] += (w / Math.sqrt(list.length)) * Math.log(((m[k] ?? 0) + 3 * p) / (n + 3) / (p + 0.001) + 1e-4);
        }
      }
    return {
      id: Object.keys(score).reduce((a, b) => (score[b] > score[a] ? b : a)),
      src: 'estimate',
      why: '編組運用表沒有這班車；依起訖站、車次相近的列車和前後折返的班次，推估最常用的車型',
    };
  }
  /** What the rules say, leaving out choices made by hand. */
  guess(run: Run): Choice {
    const key = `${run.train.id}/${run.date}/${run.note ?? ''}`,
      hit = this.memo.get(key);
    if (hit) return hit;
    const r = this.rules.find((x) => this.fits(x, run));
    if (r?.like) {
      const c = this.judge(run);
      this.memo.set(key, c);
      return c;
    }
    const by = r?.duty ? onDuty(this.duties, run, this.went) : null,
      strange = !!r?.cls && this.plain(run.train.cls) !== run.train.cls,
      list: [string, number][] = by?.d.among ?? r?.among ?? [[r?.set ?? 'emu500', 1]],
      id = draw(list, by?.seed ?? run.train.no);
    const out: Choice = {
      id,
      src: strange ? 'estimate' : (r?.src ?? 'estimate'),
      why: strange
        ? `臺鐵新增的車種代碼 ${run.train.cls}，先以同類的 ${this.sets[id].name} 表示`
        : by
          ? `這班車由${by.d.by}的車擔任，${list.length === 1 ? `運用表排的是 ${this.sets[id].name}` : `那裡有${list.map(([s, n]) => `${/^\w/.test(this.sets[s].name) ? ' ' : ''}${this.sets[s].name}${/\w$/.test(this.sets[s].name) ? ' ' : ''}${n} ${/4$/.test(s) ? '組' : '列'}`).join('、')}輪流跑，依數量抽選`}`
          : (r?.why ?? '沒有資料'),
      ...(id === this.tones?.sets.red ? this.toneOf(run) : {}),
    };
    this.memo.set(key, out);
    return out;
  }
  /** Which colour of EMU3000: by the depot whose duty this train is on. The special four-colour sets have a class of their own. */
  private toneOf(run: Run): { id: string; tone: string } {
    const t = this.tones!,
      name = { red: '紅', green: '綠', blue: '藍' },
      all = (w: Partial<Record<Tone, number>>) => Object.entries(w) as [Tone, number][],
      own = onDuty(t, run, this.went),
      mate = own ? undefined : this.mates(run).find((m) => onDuty(t, m, this.went)),
      on = own ?? (mate ? onDuty(t, mate, this.went) : null);
    if (!on)
      return {
        id: t.sets[draw(all(t.fleet), `${run.train.no}${run.date}`)],
        tone: '編組運用表沒有這班車，依全車隊各色組數抽選',
      };
    const list = all(on.d.tones);
    if (mate)
      return {
        id: t.sets[draw(list, on.seed)],
        tone: `編組運用表沒有這班車；折返時刻與 ${mate.train.no} 次相接，依那班車（${on.d.by}）推估是同一組`,
      };
    return {
      id: t.sets[draw(list, on.seed)],
      tone:
        list.length === 1
          ? `這班車由${on.d.by}的車擔任，那裡的 EMU3000 都是${name[list[0][0]]}色`
          : `這班車由${on.d.by}的車擔任，那裡有${list.map(([x, n]) => `${name[x]}色 ${n} 組`).join('、')}，依比例抽選`,
    };
  }
  of(run: Run): Choice {
    const own = this.local[run.train.no],
      x = this.instead?.(run),
      id = x && this.words.find(([w]) => w.test(x.by))?.[1];
    if (x && id) return { id, src: 'official', why: `臺鐵單一車次頁寫著今天${x.a}到${x.b}改由 ${x.by} 替駛` };
    return own && this.sets[own] ? { id: own, src: 'manual', why: '你在這個瀏覽器指定的' } : this.guess(run);
  }
  /** Picks a set for a train number, or goes back to the rules. */
  choose(no: string, id: string | null) {
    if (id) this.local[no] = id;
    else delete this.local[no];
    localStorage.setItem(KEY, JSON.stringify(this.local));
    this.version++;
  }
}
