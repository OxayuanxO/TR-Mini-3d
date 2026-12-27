// The one place that asks for live data on behalf of everybody. Nothing is asked unless somebody looks; many who look at once are one
// question; what is old is given at once and replaced behind their backs. Knows nothing of Cloudflare, so that it can be tested by itself.
import { HUB, URLS } from '../shared/config.ts';
import { toRows, VERSION, type Answer, type Hint, type Mode, type Page, type State } from '../shared/live.ts';
import { time, type LineItem } from '../shared/notice.ts';
import { noteBoard, type Hour } from '../shared/ran.ts';
import { Slips, type Saved } from '../shared/slips.ts';
import { dayNow, monthNow, type Board } from '../shared/tdx.ts';
import { ahead, daysLeft, pace, seen, type Pace, type Watched } from './budget.ts';
import { Keys, TdxTrouble, type Outside, type Secrets, type Shelf } from './keys.ts';
import { asleep, crowded, mood, told, type Mood, type Places } from './mode.ts';
import { trainPage } from './pages.ts';
import * as ask from './sources.ts';

type Name = 'lines' | 'board' | 'news' | 'cancels' | 'alerts' | 'copy' | 'highSpeed' | 'warnings';
/** In the order of importance: TDX takes only a few calls a minute. */
const NAMES: Name[] = ['lines', 'board', 'news', 'cancels', 'alerts', 'copy', 'highSpeed', 'warnings'],
  PAID = new Set<Name>(['board', 'cancels', 'alerts', 'copy', 'highSpeed']);
/** How a source is doing: last read well, last tried, failures in a row. */
interface Health {
  at: number;
  tried: number;
  fails: number;
  why?: string;
}
type Raw = Record<string, unknown>;
type Kept = Page & { was: number };
interface Values {
  lines: LineItem[];
  board: Board & { got: number; slips?: Saved };
  news: ask.Told[];
  cancels: Record<string, string[]>;
  alerts: Raw[];
  highSpeed: string;
  warnings: Hint[];
}
const NEW: Health = { at: 0, tried: 0, fails: 0 };

export class Desk {
  private out: Outside;
  private shelf: Shelf;
  private keys: Keys;
  private places: () => Promise<Places | null>;
  private where: Places | null = null;
  private flying = new Map<Name, Promise<void>>();
  private pagesAt: number[] = [];
  private pagesFlying = new Map<string, Promise<Kept | null>>();
  private lastMode: Mode | null = null;
  constructor(out: Outside, shelf: Shelf, secrets: Secrets, places: () => Promise<Places | null>) {
    this.out = out;
    this.shelf = shelf;
    this.places = places;
    this.keys = new Keys(shelf, out, secrets);
    this.keys.onspend = (cost) => {
      if (this.mood.mode !== 'calm') return;
      const day = dayNow(out.now()),
        spent = shelf.get<{ day: string; calm: number }>('spent');
      shelf.put('spent', { day, calm: (spent?.day === day ? spent.calm : 0) + cost });
    };
  }
  private value<K extends keyof Values>(k: K): Values[K] | undefined {
    return this.shelf.get<Values[K]>(k);
  }
  private health(n: Name): Health {
    return this.shelf.get<Health>(`health-${n}`) ?? NEW;
  }

  // --- when to ask
  private get mood(): Mood {
    return this.shelf.get<Mood>('mood') ?? { mode: 'calm', sign: 0, clear: 0 };
  }
  mode(): Mode {
    return asleep(this.where, this.value('board') ?? null, this.out.now()) ? 'night' : this.mood.mode;
  }
  /** TRA's own page of closed lines, or its news, cannot be read: TDX is asked instead. */
  private lost(n: 'lines' | 'news') {
    return this.health(n).fails >= HUB.giveUp;
  }
  /** Points of the month and what is used of them, those spent on past days taken off. */
  private purse() {
    const { used, of } = this.keys.purse(),
      past = this.where?.spent;
    return { used, of: past?.month === monthNow(this.out.now()) ? Math.max(0, of - past.points) : of };
  }
  private pace(): Pace {
    const day = dayNow(this.out.now()),
      { used, of } = this.purse(),
      spent = this.shelf.get<{ day: string; calm: number }>('spent');
    return pace(
      this.mood.mode,
      { of, used, today: spent?.day === day ? spent.calm : 0, days: daysLeft(day) },
      ahead(this.shelf.get<Watched>('watched') ?? seen(undefined, day, this.out.now())),
      this.lost('lines'),
    );
  }
  /** Milliseconds between two questions to a source at present; null: not to be asked. */
  private every(n: Name, mode: Mode, p: Pace): number | null {
    const night = mode === 'night',
      slow = night ? 3 : 1;
    if (n === 'lines') return HUB.lines * (night ? 5 : 1);
    if (n === 'news') return HUB.news * slow;
    if (n === 'warnings') return HUB.warnings * slow;
    if (!this.keys.usable) return null;
    if (n === 'copy') return this.lost('news') ? p.copy : null;
    if (n === 'highSpeed') return mode === 'trouble' && p.board !== null ? HUB.highSpeed : null;
    if (n === 'alerts') return p.alerts;
    return night ? null : n === 'board' ? p.board : p.cancels;
  }
  private due(n: Name, mode: Mode, p: Pace): number {
    const every = this.every(n, mode, p),
      h = this.health(n);
    if (every === null) return Infinity;
    if (!h.fails) return h.at + every;
    const own = (n === 'lines' || n === 'news') && h.fails >= HUB.giveUp;
    return h.tried + (own ? HUB.tryAgain : HUB.waits[Math.min(h.fails, HUB.waits.length) - 1]);
  }

  // --- asking
  private async read(n: Name, now: number): Promise<void> {
    const s = now / 1000,
      put = <K extends keyof Values>(k: K, v: Values[K]) => this.shelf.put(k, v);
    if (n === 'board') {
      const had = this.value('board'),
        b = await ask.board(this.keys, had),
        slips = new Slips(had?.slips);
      for (const [no, x] of Object.entries(b.trains)) slips.add(no, x.station, x.delay, (x.seen ?? b.at) / 1000);
      put('board', { ...b, got: this.out.now(), slips: slips.save(b.at / 1000) });
      this.record(b);
    } else if (n === 'cancels') {
      const list = await ask.cancels(this.keys),
        k = `off/${dayNow(now).replaceAll('-', '')}`,
        had = this.shelf.get<Record<string, string[]>>(k) ?? {},
        more = Object.entries(list).filter(([no, at]) => at.some((c) => !had[no]?.includes(c)));
      put(n, list);
      if (more.length)
        this.shelf.put(k, {
          ...had,
          ...Object.fromEntries(more.map(([no, at]) => [no, [...new Set([...(had[no] ?? []), ...at])]])),
        });
    } else if (n === 'lines') {
      const was = this.value(n),
        list = await ask.lines(this.out),
        id = (x: LineItem) => `${x.line}|${x.place}|${x.at}|${x.text}`,
        known = new Set(was?.map(id));
      put(
        n,
        ask.keepGone(
          was ?? [],
          list,
          id,
          (x) => x.place,
          s,
          (x) => x.at,
        ),
      );
      // something new: TDX has the codes of the stations, and soon this notice as well
      if (list.some((x) => !known.has(id(x)))) this.shelf.put('health-alerts', { ...this.health('alerts'), at: 0 });
    } else if (n === 'news') put(n, await ask.news(this.out, this.value(n) ?? [], now));
    else if (n === 'copy') put('news', ask.together(this.value('news') ?? [], await ask.newsCopy(this.keys, now), s));
    else if (n === 'alerts') {
      const sections = (a: Raw) =>
        JSON.stringify(
          ((a.Scope as { LineSections?: Raw[] } | undefined)?.LineSections ?? []).map((x) =>
            [x.StartingStationID, x.EndingStationID].sort(),
          ),
        ).replace('[]', '');
      put(
        n,
        ask.keepGone(
          this.value(n) ?? [],
          await ask.alerts(this.keys),
          (a) => String(a.AlertID),
          sections,
          s,
          (a) => (time(a.PublishTime) ?? NaN) / 1000 || null,
        ),
      );
    } else if (n === 'highSpeed') put(n, await ask.highSpeed(this.keys));
    else put(n, await ask.weather(this.out, now));
  }
  /** Takes down what the board says, hour by hour, so that a page can show the day as it went. What nobody asked for is not there. */
  private record(b: Board) {
    const day = dayNow(b.at),
      hour = `ran/${day.replaceAll('-', '')}/${new Date(b.at + 288e5).toISOString().slice(11, 13)}`,
      had = this.shelf.get<Hour>(hour),
      h = had ?? {};
    noteBoard(h, b, Date.parse(`${day}T00:00:00+08:00`));
    if (!had) {
      const oldest = dayNow(b.at - HUB.record * 864e5).replaceAll('-', '');
      for (const kind of ['ran', 'off'])
        for (const [k] of this.shelf.raw(`${kind}/`)) if (k.slice(4, 12) < oldest) this.shelf.drop(k);
    }
    this.shelf.put(hour, h);
  }
  private async fetchOne(n: Name): Promise<void> {
    const now = this.out.now(),
      h = this.health(n);
    try {
      await this.read(n, now);
      this.shelf.put(`health-${n}`, { at: this.out.now(), tried: now, fails: 0 });
      if (h.fails) this.out.log({ event: 'source', name: n, ok: true, after: h.fails });
    } catch (e) {
      const why = e instanceof TdxTrouble ? e.kind : String((e as Error)?.message ?? e).slice(0, 80);
      this.shelf.put(`health-${n}`, { at: h.at, tried: now, fails: h.fails + 1, why });
      if (!h.fails || h.fails + 1 === HUB.giveUp) this.out.log({ event: 'source', name: n, ok: false, why });
    }
    this.feel(n === 'board' && !this.health(n).fails);
  }
  private feel(newBoard: boolean) {
    const now = this.out.now(),
      b = this.value('board'),
      sign =
        told(this.value('lines') ?? [], this.value('news') ?? [], this.value('alerts') ?? [], now) ||
        (!!b && now - b.got < HUB.stale && crowded(b, this.where)),
      was = this.mood,
      next = mood(was, sign, newBoard, now);
    if (next !== was) this.shelf.put('mood', next);
    const m = this.mode();
    if (this.lastMode && this.lastMode !== m) this.out.log({ event: 'mode', from: this.lastMode, to: m });
    this.lastMode = m;
  }
  /** Asks whatever is due and not being asked already. */
  private start(): Promise<unknown> | null {
    const mode = this.mode(),
      p = this.pace(),
      now = this.out.now(),
      jobs: Promise<void>[] = [];
    let calls = 0;
    for (const n of NAMES) {
      if (this.flying.has(n) || this.due(n, mode, p) > now) continue;
      if (PAID.has(n) && !this.keys.room(++calls)) continue;
      const job = this.fetchOne(n).finally(() => this.flying.delete(n));
      this.flying.set(n, job);
      jobs.push(job);
    }
    return jobs.length ? Promise.all(jobs).then(() => this.suspects()) : null;
  }

  // --- answering
  /** `have`: the time of the board the page holds, 0 on its first question. `later`: keeps work going after the answer. */
  async live(have: number, later: (p: Promise<unknown>) => void): Promise<Answer> {
    this.where ??= await this.places();
    const now = this.out.now(),
      day = dayNow(now),
      w = this.shelf.get<Watched>('watched'),
      note = seen(w, day, now);
    if (note !== w) this.shelf.put('watched', note);
    const started = this.start();
    if (started) later(started);
    // Who has something on the screen already waits a moment for what is new; who comes first gets what there is, unless it is very old.
    const b = this.value('board'),
      old = !b || now - b.got > HUB.stale,
      wait = [...this.flying].filter(
        ([n]) => have > 0 || (n === 'board' && old) || (n === 'lines' && !this.health(n).at),
      );
    if (wait.length) await this.patience(Promise.all(wait.map(([, p]) => p)));
    return this.answer(have);
  }
  private async patience(p: Promise<unknown>): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([p, new Promise<void>((r) => (timer = setTimeout(r, HUB.patience)))]);
    if (timer !== undefined) clearTimeout(timer);
  }
  private state(p: Pace): State {
    if (!this.keys.usable) return 'off';
    if (p.board === null) return 'budget';
    if (this.health('board').fails) return 'held';
    return p.slow ? 'budget' : 'live';
  }
  private answer(have: number): Answer {
    const now = this.out.now(),
      mode = this.mode(),
      p = this.pace(),
      b = this.value('board'),
      at = b ? Math.round(b.at / 1000) : 0,
      // the others come along when one of these is asked for
      soon = Math.min(...(['lines', 'board'] as const).map((n) => this.due(n, mode, p))) - now,
      read = <T>(n: 'lines' | 'news' | 'alerts', list: T[] | undefined, ok = !this.health(n).fails) => ({
        at: Math.round(this.health(n).at / 1000),
        ok: ok && this.health(n).at > 0,
        list: list ?? [],
      }),
      news = (this.value('news') ?? []).map(({ read: _, ...x }) => x);
    return {
      v: VERSION,
      now: Math.round(now / 1000),
      next: this.flying.size ? 5 : Math.round(Math.min(600, Math.max(30, soon / 1000 + 2))),
      state: this.state(p),
      mode,
      at,
      got: b ? Math.round(b.got / 1000) : 0,
      every: Math.round((p.board ?? HUB.board.slowest) / 1000),
      trains: b && have === at ? null : b ? toRows(b) : [],
      ...(b?.slips && have !== at ? { slips: b.slips.lost } : {}),
      cancels: this.value('cancels') ?? null,
      lines: read('lines', this.value('lines')),
      news:
        this.health('copy').at > this.health('news').at
          ? { at: Math.round(this.health('copy').at / 1000), ok: !this.health('copy').fails, list: news }
          : read('news', news),
      alerts: read('alerts', this.value('alerts')),
      hints: now - this.health('warnings').at < HUB.stale ? (this.value('warnings') ?? []) : [],
      highSpeed:
        now - this.health('highSpeed').at < HUB.stale
          ? {
              at: Math.round(this.health('highSpeed').at / 1000),
              ok: !this.value('highSpeed'),
              text: this.value('highSpeed') ?? '',
            }
          : null,
      pages: Object.fromEntries(
        Object.entries(this.pages())
          .filter(([, x]) => x.off.length || /停駛|替駛|代駛|折返|改/.test(x.note))
          .map(([k, { was: _, ...x }]) => [k.split('/')[1], x]),
      ),
    };
  }

  /** What was taken down on a day from hour `from` on: the stored texts side by side. */
  day(date: string, from: number): string {
    const hours = this.shelf.raw(`ran/${date}/`).filter(([k]) => +k.slice(13) >= from),
      [off] = this.shelf.raw(`off/${date}`);
    return `{"v":${VERSION},"now":${Math.round(this.out.now() / 1000)},"day":"${date}","hours":{${hours
      .map(([k, text]) => `"${k.slice(13)}":${text}`)
      .join()}},"off":${off?.[1] ?? '{}'}}`;
  }

  // --- the pages of single trains
  private pages(): Record<string, Kept> {
    return this.shelf.get<Record<string, Kept>>('pages') ?? {};
  }
  /** The day a train of the board belongs to: before four in the morning it is still yesterday's. */
  private serviceDay() {
    return dayNow(this.out.now() - 4 * 3600e3).replaceAll('-', '');
  }
  private room() {
    this.pagesAt = this.pagesAt.filter((t) => this.out.now() - t < 60_000);
    return this.pagesAt.length < HUB.train.aMinute;
  }
  private readTrain(no: string, date: string): Promise<Kept | null> {
    const key = `${date}/${no}`,
      busy = this.pagesFlying.get(key);
    if (busy) return busy;
    this.pagesAt.push(this.out.now());
    const day = `${date.slice(0, 4)}/${date.slice(4, 6)}/${date.slice(6)}`,
      job = ask
        .page(this.out, `${URLS.railway}/tip/tip001/tip112/querybytrainno?rideDate=${day}&trainNo=${no}`)
        .then((html) => {
          const x = trainPage(html, date, Math.round(this.out.now() / 1000)),
            all = this.pages(),
            oldest = dayNow(this.out.now() - 28 * 3600e3).replaceAll('-', '');
          const kept = x && { ...x, was: this.value('board')?.trains[no]?.delay ?? 0 };
          if (kept)
            this.shelf.put(
              'pages',
              Object.fromEntries(
                Object.entries({ ...all, [key]: kept })
                  .filter(([k]) => k.slice(0, 8) >= oldest)
                  .sort((a, b) => a[1].at - b[1].at)
                  .slice(-150),
              ),
            );
          return kept;
        })
        .finally(() => this.pagesFlying.delete(key));
    this.pagesFlying.set(key, job);
    return job;
  }
  /** Trains the boards cancel, and in times of trouble those that fall further and further behind: TRA's page says from where to where, and what runs instead. */
  private async suspects(): Promise<void> {
    const date = this.serviceDay(),
      all = this.pages(),
      now = this.out.now(),
      b = this.value('board'),
      list = new Map<string, number>();
    for (const no of Object.keys(this.value('cancels') ?? {})) list.set(no, 1000);
    if (this.mood.mode === 'trouble' && b)
      for (const [no, t] of Object.entries(b.trains)) {
        const grown = t.delay - (all[`${date}/${no}`]?.was ?? 0);
        if (grown >= HUB.trouble.late && b.at - (t.seen ?? 0) < HUB.trouble.heard)
          list.set(no, (list.get(no) ?? 0) + grown);
      }
    const next = [...list]
      .filter(([no]) => {
        const had = all[`${date}/${no}`];
        return /^\d{1,4}[A-Z]?$/.test(no) && (!had || now - had.at * 1000 > HUB.train.again);
      })
      .sort((a, b) => b[1] - a[1])
      .slice(0, HUB.train.atOnce);
    for (const [no] of next) {
      if (!this.room()) return;
      await this.readTrain(no, date).catch(() => null);
    }
  }
  /** For one visitor who looks at a train. */
  async train(
    no: string,
    date: string,
  ): Promise<{ v: number; state: 'ok' | 'none' | 'busy' | 'down'; page: Page | null }> {
    const had = this.pages()[`${date}/${no}`],
      say = (state: 'ok' | 'none' | 'busy' | 'down', x: Kept | null | undefined) => {
        if (!x) return { v: VERSION, state, page: null };
        const { was: _, ...page } = x;
        return { v: VERSION, state, page };
      };
    if (had && this.out.now() - had.at * 1000 < HUB.train.keep) return say('ok', had);
    if (!this.room() && !this.pagesFlying.has(`${date}/${no}`)) return say('busy', had);
    try {
      const x = await this.readTrain(no, date);
      return say(x ? 'ok' : 'none', x);
    } catch {
      return say('down', had);
    }
  }
  /** For the daily check and for people who look after the site. Says nothing about the keys but which one is in use. */
  report() {
    const p = this.pace(),
      { used, of } = this.purse();
    return {
      v: VERSION,
      now: Math.round(this.out.now() / 1000),
      state: this.state(p),
      mode: this.mode(),
      key: this.keys.report(),
      points: { used: +used.toFixed(3), of },
      sources: Object.fromEntries(
        NAMES.map((n) => {
          const h = this.health(n);
          return [n, { at: Math.round(h.at / 1000), fails: h.fails, ...(h.why ? { why: h.why } : {}) }];
        }),
      ),
    };
  }
}
