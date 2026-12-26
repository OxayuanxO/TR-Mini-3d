// Live data for the local edition. TDX is asked only when a page asks, at most once per interval, and what it says is kept on this computer.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { Tdx, TdxError, type AlertFeed, type Board, type History, type Store } from '../shared/tdx.ts';

const dir = `${new URL('../', import.meta.url).pathname}local/`,
  stateFile = `${dir}tdx-state.json`,
  historyFile = `${dir}platform-history.json`;
const readJson = <T>(f: string, none: T): T => {
  try {
    return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as T) : none;
  } catch {
    return none;
  }
};
const write = (f: string, v: unknown) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${f}.tmp`, JSON.stringify(v), { mode: 0o600 });
  renameSync(`${f}.tmp`, f);
};
let state = readJson<ReturnType<Store['get']>>(stateFile, {});
const store: Store = {
  get: () => state,
  set: (v) => {
    state = v;
    write(stateFile, v);
  },
};
const id = process.env.TDX_CLIENT_ID?.trim(),
  secret = process.env.TDX_CLIENT_SECRET?.trim(),
  budget = Number(process.env.TDX_MONTHLY_POINTS) || 3,
  interval = Math.max(60, Number(process.env.TDX_INTERVAL) || 60) * 1000;
const tdx = id && secret ? new Tdx(id, secret, store, budget, process.env.TDX_HOST || undefined) : null;
export const hasKey = !!tdx;
export const platformHistory = () => readJson<History>(historyFile, { updated: '', items: {} });

let cache: { board: Board; got: number; platforms: boolean } | null = null,
  pending: Promise<void> | null = null,
  failed: { at: number; error: TdxError } | null = null;
const seen = new Set<string>();
const taipei = (ms: number) => new Date(ms + 288e5).toISOString();
function record(b: Board) {
  mkdirSync(`${dir}delays`, { recursive: true });
  const day = taipei(b.at).slice(0, 10),
    rows = Object.entries(b.trains).filter(([no, t]) => {
      const k = `${day}|${no}|${t.station}|${t.status}|${t.delay}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  if (seen.size > 60_000) seen.clear();
  if (rows.length)
    appendFileSync(
      `${dir}delays/${day}.csv`,
      rows.map(([no, t]) => `${taipei(b.at).slice(11, 19)},${no},${t.station},${t.status},${t.delay}\n`).join(''),
    );
  const fresh = Object.entries(b.platforms).filter(([k]) => {
    const d = `${day}|${k}`;
    if (seen.has(d)) return false;
    seen.add(d);
    return true;
  });
  if (fresh.length) {
    const h = platformHistory();
    for (const [k, p] of fresh) {
      const e = (h.items[k] ??= {});
      e[p] = (e[p] ?? 0) + 1;
    }
    h.updated = taipei(b.at).slice(0, 19);
    write(historyFile, h);
  }
}
export async function live(platforms: boolean): Promise<{ code: number; body: unknown }> {
  if (!tdx) return { code: 503, body: { error: '本機伺服器還沒有設定 TDX 金鑰', fatal: true } };
  if (failed && Date.now() - failed.at < 30_000)
    return { code: 502, body: { error: failed.error.message, fatal: failed.error.fatal } };
  // Every open page shares one poll. TDX's own update time is respected so the same data is never fetched twice.
  const stale =
    !cache ||
    (Date.now() - cache.got >= interval * tdx.pace().factor - 2000 &&
      Date.now() >= Math.min((cache.board.next ?? 0) + 3000, cache.got + interval * 4));
  if (stale || (platforms && !cache?.platforms)) {
    pending ??= tdx
      .board(platforms)
      .then((board) => {
        cache = { board, got: Date.now(), platforms };
        failed = null;
        record(board);
      })
      .catch((e) => {
        failed = { at: Date.now(), error: e instanceof TdxError ? e : new TdxError('連不上 TDX') };
      })
      .finally(() => {
        pending = null;
      });
    await pending;
    if (failed)
      return {
        code: 502,
        body: {
          error: (failed as { error: TdxError }).error.message,
          fatal: (failed as { error: TdxError }).error.fatal,
        },
      };
  }
  return { code: 200, body: { ...cache!.board, got: cache!.got, usage: tdx.usage(), budget, pace: tdx.pace() } };
}

// Notices are asked far less often, and separately: when they fail, delays keep working.
const NOTICE = 4 * 60_000;
let notices: { feed: AlertFeed; got: number } | null = null,
  noticePending: Promise<void> | null = null,
  noticeFailed: { at: number; error: TdxError } | null = null;
export async function alerts(): Promise<{ code: number; body: unknown }> {
  if (!tdx) return { code: 503, body: { error: '本機伺服器還沒有設定 TDX 金鑰', fatal: true } };
  if (noticeFailed && Date.now() - noticeFailed.at < 120_000)
    return { code: 502, body: { error: noticeFailed.error.message, fatal: noticeFailed.error.fatal } };
  // while a line is closed or trains are cancelled, every two minutes (TDX's own cycle for notices)
  const urgent =
    !!notices &&
    (notices.feed.list.some(
      (a) => a.impact === 'blocked' || a.impact === 'single' || a.status === 0 || a.cancelled.length > 0,
    ) ||
      Object.keys(notices.feed.cancels ?? {}).length > 0);
  if (!notices || Date.now() - notices.got >= (urgent ? 110_000 : NOTICE) * tdx.pace().factor) {
    noticePending ??= tdx
      .alerts()
      .then((feed) => {
        notices = { feed, got: Date.now() };
        noticeFailed = null;
      })
      .catch((e) => {
        noticeFailed = { at: Date.now(), error: e instanceof TdxError ? e : new TdxError('連不上 TDX') };
      })
      .finally(() => {
        noticePending = null;
      });
    await noticePending;
    if (noticeFailed)
      return {
        code: 502,
        body: {
          error: (noticeFailed as { error: TdxError }).error.message,
          fatal: (noticeFailed as { error: TdxError }).error.fatal,
        },
      };
  }
  return { code: 200, body: { ...notices!.feed, got: notices!.got } };
}
