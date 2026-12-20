// Which train set a run is drawn with. The timetable names the model for most expresses; everything else follows the editable rules in
// data/formations.json and is an estimate, unless someone picked the set by hand in this browser.
import type { Data, Run } from './data.ts';

export interface StockSet { name: string; /** Which of several colours of the same train this is. */ tone?: string; group: string; cars: string[]; /** Pulled by a locomotive, which always leads. */ hauled?: boolean; text: string }
interface Rule { set?: string; among?: [string, number][]; cls?: string[]; no?: string[]; lines?: string[]; lat?: [number, number]; src?: 'official'; why: string }
export interface Choice { id: string; src: 'official' | 'estimate' | 'manual'; why: string; /** Where the colour comes from, always an estimate; `src` is about the model. */ tone?: string }
/** How EMU3000 sets go round: see the note in data/formations.json. */
type Tone = 'red' | 'green' | 'blue' | 'mix';
interface Tones { sets: Record<Tone, string>; fleet: Record<Tone, number>; periods: { from: string; duties: { by: string; tones: Partial<Record<Tone, number>>; runs: string }[] }[] }
export const fullName = (s: StockSet) => (s.tone ? `${s.name}（${s.tone}）` : s.name);
const KEY = 'tra-stock';
const hash = (s: string) => { let n = 2166136261; for (const c of s) n = Math.imul(n ^ c.charCodeAt(0), 16777619); return (n >>> 0) / 4294967296; };
export class Rolling {
  sets: Record<string, StockSet>; local: Record<string, string> = {}; version = 0;
  private rules: Rule[]; private on = new Map<string, Set<string>>(); private memo = new Map<string, Choice>(); private data: Data; private tones: Tones | null;
  constructor(data: Data, json: { sets: Record<string, StockSet>; rules: Rule[]; tones?: Tones }) {
    this.data = data; this.tones = json.tones ?? null; this.sets = json.sets; this.rules = json.rules.filter((r) => (r.among ?? [[r.set!, 1]]).every(([s]) => this.sets[s]));
    // the first stop of a branch is the junction, which every passing train touches
    for (const l of data.net.data.lines) this.on.set(l.name, new Set(l.stops.slice(/幹線|南迴/.test(l.name) ? 0 : 1).map(([c]) => c)));
    try { this.local = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, string>; } catch { this.local = {}; }
  }
  private fits(r: Rule, run: Run) {
    const t = run.train, c = t.calls; if (r.cls && !r.cls.includes(t.cls)) return false; if (r.no && !r.no.includes(t.no)) return false;
    if (r.lines && !r.lines.some((l) => c.some((x) => !x.pass && this.on.get(l)?.has(x.c)))) return false;
    if (r.lat) { const a = [c[0].c, c.at(-1)!.c].map((x) => this.data.net.stations.get(x)?.p[1] ?? 0), m = (a[0] + a[1]) / 2; if (m < r.lat[0] || m > r.lat[1]) return false; }
    return true;
  }
  /** What the rules say, leaving out choices made by hand. */
  guess(run: Run): Choice {
    const key = `${run.train.id}/${run.date}`, hit = this.memo.get(key); if (hit) return hit;
    const r = this.rules.find((x) => this.fits(x, run)), list = r?.among ?? [[r?.set ?? 'emu500', 1]]; let left = hash(run.train.no) * list.reduce((n, [, w]) => n + w, 0), id = list[0][0];
    for (const [s, w] of list) { if (left < w) { id = s; break; } left -= w; }
    const out: Choice = { id, src: r?.src ?? 'estimate', why: r?.why ?? '沒有資料', ...(id === this.tones?.sets.red ? this.toneOf(run) : {}) }; this.memo.set(key, out); return out;
  }
  /**
   * Which colour of EMU3000: by the depot whose duty this train is on. A set goes through its duty day after day, so whichever one
   * runs the evening train today runs tomorrow's morning one too, in the same colour.
   */
  private toneOf(run: Run): { id: string; tone: string } {
    const t = this.tones!, name = { red: '紅', green: '綠', blue: '藍', mix: '四彩' }, draw = (w: Partial<Record<Tone, number>>, seed: string) => { const l = Object.entries(w) as [Tone, number][]; let left = hash(seed) * l.reduce((n, [, k]) => n + k, 0); for (const [tone, k] of l) { if (left < k) return tone; left -= k; } return l[0][0]; };
    const period = t.periods.findLast((p) => p.from <= (run.date ?? '')), day = Math.round(Date.parse(`${(run.date ?? '').replace(/(\d{4})(\d\d)/, '$1-$2-')}T00:00:00Z`) / 864e5);
    for (const d of period?.duties ?? []) {
      const days = d.runs.split('='), k = days.findIndex((x) => x.split('-').includes(run.train.no)); if (k < 0) continue;
      const set = (((day - k) % days.length) + days.length) % days.length, tone = draw(d.tones, `${d.runs}${set}`), all = Object.entries(d.tones) as [Tone, number][];
      return { id: t.sets[tone], tone: all.length === 1 ? `這班車由${d.by}的車擔任，那裡的 EMU3000 ${all[0][0] === 'mix' ? '特仕車都是四彩' : `都是${name[all[0][0]]}色`}` : `這班車由${d.by}的車擔任，那裡有${all.map(([x, n]) => `${name[x]}色 ${n} 組`).join('、')}，依比例抽選` };
    }
    return { id: t.sets[draw(t.fleet, `${run.train.no}${run.date}`)], tone: '編組運用表沒有這班車，依全車隊各色組數抽選' };
  }
  of(run: Run): Choice { const own = this.local[run.train.no]; return own && this.sets[own] ? { id: own, src: 'manual', why: '你在這個瀏覽器指定的' } : this.guess(run); }
  /** Picks a set for a train number, or goes back to the rules. */
  choose(no: string, id: string | null) { if (id) this.local[no] = id; else delete this.local[no]; localStorage.setItem(KEY, JSON.stringify(this.local)); this.version++; }
}
