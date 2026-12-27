// Keeps what TRA's boards say, for measuring the model and the platforms in use. Runs until it is stopped.
//   npm run record                 delays from the service of a running site (npm start, or SITE=https://...): costs nothing extra
//   npm run record -- platforms    delays and platforms straight from TDX with the key in .env: about 0.6 points for a day
// Written to local/delays/<day>.csv (time, train, station, status, minutes late) and local/platform-history.json. Copied to data/, that file goes out with the site.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { isAnswer, toBoard } from '../shared/live.ts';
import { Tdx, type Board, type History, type Store } from '../shared/tdx.ts';

const root = new URL('../', import.meta.url).pathname,
  dir = `${root}local/`,
  habits = `${dir}platform-history.json`,
  site = (process.env.SITE ?? 'http://localhost:8787').replace(/\/$/, ''),
  platforms = process.argv.includes('platforms');
const read = <T>(f: string, none: T): T => (existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as T) : none),
  write = (f: string, v: unknown) => {
    writeFileSync(`${f}.tmp`, JSON.stringify(v), { mode: 0o600 });
    renameSync(`${f}.tmp`, f);
  },
  taipei = (ms: number) => new Date(ms + 288e5).toISOString(),
  seen = new Set<string>(),
  fresh = (k: string) => !seen.has(k) && !!seen.add(k);
mkdirSync(`${dir}delays`, { recursive: true });

function keep(b: Board): number {
  const day = taipei(b.at).slice(0, 10),
    rows = Object.entries(b.trains).filter(([no, t]) => fresh(`${day}|${no}|${t.station}|${t.status}|${t.delay}`));
  if (seen.size > 60_000) seen.clear();
  if (rows.length)
    appendFileSync(
      `${dir}delays/${day}.csv`,
      rows.map(([no, t]) => `${taipei(b.at).slice(11, 19)},${no},${t.station},${t.status},${t.delay}\n`).join(''),
    );
  const used = Object.entries(b.platforms).filter(([k]) => fresh(`${day}|${k}`));
  if (used.length) {
    const h = read<History>(habits, { updated: '', items: {} });
    for (const [k, p] of used) {
      const e = (h.items[k] ??= {});
      e[p] = (e[p] ?? 0) + 1;
    }
    h.updated = taipei(b.at).slice(0, 19);
    write(habits, h);
  }
  return rows.length;
}

let ask: () => Promise<{ board: Board | null; wait: number }>;
if (platforms) {
  if (existsSync(`${root}.env`)) process.loadEnvFile(`${root}.env`);
  const id = process.env.TDX_CLIENT_ID?.trim(),
    secret = process.env.TDX_CLIENT_SECRET?.trim(),
    file = `${dir}tdx-state.json`;
  if (!id || !secret) {
    console.error('要記錄月台，請先在 .env 填入 TDX 金鑰（見 .env.example）');
    process.exit(1);
  }
  const store: Store = { get: () => read(file, {}), set: (v) => write(file, v) },
    tdx = new Tdx(id, secret, store);
  ask = async () => ({ board: await tdx.board(true), wait: 120 * tdx.pace().factor });
} else {
  let have = 0;
  ask = async () => {
    const r = await fetch(`${site}/api/live?have=${have}`, { signal: AbortSignal.timeout(10_000) }),
      a: unknown = await r.json();
    if (!r.ok || !isAnswer(a)) throw new Error(`${site} 回應 ${r.status}`);
    const board = a.trains ? toBoard(a.trains, a.at) : null;
    if (board) have = a.at;
    return { board, wait: a.next };
  };
}
for (;;) {
  let wait = 120;
  try {
    const x = await ask();
    wait = Math.max(30, x.wait);
    if (x.board) console.log(`${taipei(x.board.at).slice(11, 19)} 新增 ${keep(x.board)} 筆`);
  } catch (e) {
    console.error(`${taipei(Date.now()).slice(11, 19)} 沒有取得：${e instanceof Error ? e.message : e}`);
  }
  await new Promise((r) => setTimeout(r, wait * 1000));
}
