// A desk with a clock of its own and made-up sources: TRA's pages and TDX's answers as saved on 2026-12-26, or broken on purpose.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Desk } from '../../../worker/desk.ts';
import type { Secrets, Shelf } from '../../../worker/keys.ts';
import type { Places } from '../../../worker/mode.ts';

const root = new URL('../../../', import.meta.url).pathname;
export const saved = JSON.parse(gunzipSync(readFileSync(`${root}tests/data/pages.json.gz`)).toString()) as Record<
  string,
  string
>;
export const network = JSON.parse(readFileSync(`${root}data/rail/network.json`, 'utf8')) as {
  stations: { c: string; n: string; p: [number, number] }[];
};
export const places: Places = { at: Object.fromEntries(network.stations.map((s) => [s.c, s.p])), quiet: {} };
export const at = (s: string) => Date.parse(`${s}+08:00`);
export type Reply = [status: number, body: string] | 'silent' | Promise<[number, string]>;
export type Source =
  | 'token'
  | 'board'
  | 'cancels'
  | 'alerts'
  | 'copy'
  | 'highSpeed'
  | 'lines'
  | 'newsList'
  | 'newsText'
  | 'train'
  | 'warnings';
const which = (url: string): Source =>
  /openid-connect\/token/.test(url)
    ? 'token'
    : /TrainLiveBoard/.test(url)
      ? 'board'
      : /StationLiveBoard/.test(url)
        ? 'cancels'
        : /THSR/.test(url)
          ? 'highSpeed'
          : /TRA\/Alert/.test(url)
            ? 'alerts'
            : /TRA\/News/.test(url)
              ? 'copy'
              : /blockList/.test(url)
                ? 'lines'
                : /newsList/.test(url)
                  ? 'newsList'
                  : /newsDtl/.test(url)
                    ? 'newsText'
                    : /querybytrainno/.test(url)
                      ? 'train'
                      : 'warnings';
/** The board with every time in it moved to `now`, as if recorded then; `change` may alter it. */
export function boardAt(now: number, change: (rows: Record<string, unknown>[]) => void = () => undefined): string {
  const j = JSON.parse(saved.board),
    by = now - 20_000 - Date.parse(j.SrcUpdateTime),
    move = (s: string) => new Date(Date.parse(s) + by + 288e5).toISOString().slice(0, 19) + '+08:00';
  for (const k of ['UpdateTime', 'SrcUpdateTime']) j[k] = move(j[k]);
  for (const t of j.TrainLiveBoards) t.UpdateTime = move(t.UpdateTime);
  change(j.TrainLiveBoards);
  return JSON.stringify(j);
}
/** Everybody on time. */
export const onTime = (now: number) =>
  boardAt(now, (rows) => rows.forEach((r) => (r.DelayTime = Number(r.DelayTime) % 3)));
export const NO_LINES = saved.lines.replace(/<tr>\s*<td[\s\S]*?<\/tr>/g, '');
export const NO_NEWS = saved.newsList.replace(/今（26）日[^<]*/g, '臺鐵便當特賣活動');
export const KEYS: Secrets = { TDX_CLIENT_ID: 'first-key-id', TDX_CLIENT_SECRET: 'first-key-secret' };
export const SPARE = { TDX_CLIENT_ID_2: 'second-key-id', TDX_CLIENT_SECRET_2: 'second-key-secret' };

export function setup(start: string, secrets: Secrets = KEYS) {
  const shelf = new Map<string, string>(),
    calls: { source: Source; at: number; url: string; key: string }[] = [],
    log: Record<string, unknown>[] = [],
    tokens = new Map<string, string>();
  const w = {
    now: at(start),
    calls,
    log,
    shelf,
    /** Real milliseconds every answer takes. */ slow: 0,
    reply: {} as Partial<Record<Source, (url: string, key: string, now: number) => Reply>>,
    places: places as Places | null,
    count: (s: Source) => calls.filter((c) => c.source === s).length,
    later: [] as Promise<unknown>[],
    desk: null as unknown as Desk,
    /** As after a new deployment: only what was put on the shelf is left. */
    restart() {
      const kept: Shelf = {
        get: <T>(k: string) => (shelf.has(k) ? (JSON.parse(shelf.get(k)!) as T) : undefined),
        put: (k, v) => void shelf.set(k, JSON.stringify(v)),
        raw: (begin) => [...shelf].filter(([k]) => k.startsWith(begin)).sort(([a], [b]) => (a < b ? -1 : 1)),
        drop: (k) => void shelf.delete(k),
      };
      w.desk = new Desk(
        { now: () => w.now, fetch: go, log: (e) => void log.push(e) },
        kept,
        secrets,
        async () => w.places,
      );
    },
    /** One question of a page, and all that follows from it. */
    async ask(have = 0) {
      const a = await w.desk.live(have, (p) => void w.later.push(p));
      return a;
    },
    async settle() {
      while (w.later.length) await w.later.pop();
    },
    /** Looks for `minutes`, asking whenever the last answer said to. */
    async watch(minutes: number, each: (a: Awaited<ReturnType<Desk['live']>>, now: number) => void = () => undefined) {
      const end = w.now + minutes * 60_000;
      let have = 0;
      while (w.now < end) {
        const a = await w.ask(have);
        await w.settle();
        have = a.at;
        each(a, w.now);
        w.now += a.next * 1000 + 1000;
      }
    },
  };
  const usual: Record<Source, (url: string, key: string, now: number) => Reply> = {
    token: (_, key) => {
      tokens.set(`token-of-${key}`, key);
      return [200, JSON.stringify({ access_token: `token-of-${key}`, expires_in: 86400 })];
    },
    board: (_, __, now) => [200, onTime(now)],
    cancels: () => [200, JSON.stringify({ StationLiveBoards: [] })],
    alerts: () => [200, JSON.stringify({ UpdateTime: '2026-12-26T19:00:00+08:00', Alerts: [] })],
    copy: () => [200, JSON.stringify({ Newses: [] })],
    highSpeed: () => [200, '[{"Title":"全線正常營運","Status":"","Description":""}]'],
    lines: () => [200, NO_LINES],
    newsList: () => [200, NO_NEWS],
    newsText: () => [200, saved.news132],
    train: (url) => {
      const no = /trainNo=(\w+)/.exec(url)![1];
      return [200, saved[`train${no}`] ?? '<input id="trainNo">'];
    },
    warnings: () => [200, saved.warnings],
  };
  async function go(url: string, init: RequestInit = {}): Promise<Response> {
    const source = which(url),
      auth = String((init.headers as Record<string, string> | undefined)?.authorization ?? ''),
      key =
        source === 'token'
          ? (new URLSearchParams(String(init.body)).get('client_id') ?? '')
          : (tokens.get(auth.replace('Bearer ', '')) ?? '');
    calls.push({ source, at: w.now, url, key });
    const r = (w.reply[source] ?? usual[source])(url, key, w.now);
    if (w.slow) await new Promise((x) => setTimeout(x, w.slow));
    if (r === 'silent') throw new DOMException('timed out', 'TimeoutError');
    const [status, body] = await r;
    return new Response(body, { status });
  }
  w.restart();
  return w;
}
