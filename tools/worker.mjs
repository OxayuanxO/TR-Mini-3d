// The service behind /api in Cloudflare's own runtime on this computer, with made-up sources (tools/upstream.ts): no point of TDX is spent.
// Needs web/dist. node tools/worker.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('../', import.meta.url).pathname,
  dir = mkdtempSync(join(tmpdir(), 'tra-worker-')),
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  free = () =>
    new Promise((ok) => {
      const s = createServer().listen(0, '127.0.0.1', () => {
        const { port } = s.address();
        s.close(() => ok(port));
      });
    }),
  kids = [];
const start = (cmd, args, env) => {
  const k = spawn(cmd, args, {
    cwd: root,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true', CI: '1', ...env },
  });
  k.said = '';
  for (const s of [k.stdout, k.stderr]) s.on('data', (d) => (k.said += d));
  kids.push(k);
  return k;
};
let failed = 0;
const ok = (name, good, note = '') => {
  if (!good) failed++;
  console.log(`  ${good ? 'ok  ' : 'FAIL'} ${name}${note === '' ? '' : `（${note}）`}`);
};
// The service asks for no delays while no train runs, so the time of day is set here: these checks run at any hour, also before dawn.
const today = new Date(Date.now() + 288e5),
  midnight = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()) - 288e5,
  aside = (minutes) => midnight + minutes * 60_000 - Date.now();
/** The service with its made-up sources, at so many minutes past midnight. */
async function service(name, minutes) {
  const up = await free(),
    port = await free(),
    site = `http://127.0.0.1:${port}`,
    ASIDE = String(Math.round(aside(minutes))),
    vars = join(dir, name);
  writeFileSync(
    vars,
    `TDX_CLIENT_ID=made-up-id\nTDX_CLIENT_SECRET=made-up-secret\nUPSTREAM=http://127.0.0.1:${up}\nASIDE=${ASIDE}\n`,
  );
  start(process.execPath, ['tools/upstream.ts', String(up)], { ASIDE });
  const dev = start('npx', [
    'wrangler',
    'dev',
    ...['--ip', '127.0.0.1', '--port', String(port), '--inspector-port', '0'],
    ...['--env-file', vars, '--persist-to', join(dir, `state-${name}`)],
  ]);
  let ready = false;
  for (let i = 0; i < 160 && !ready; i++) {
    await sleep(250);
    ready = await fetch(`${site}/version.json`).then(
      (r) => r.ok,
      () => false,
    );
  }
  ok(`${name}啟動`, ready, ready ? '' : dev.said.slice(-400));
  if (!ready) throw new Error('not started');
  return {
    dev,
    hits: async () => (await fetch(`http://127.0.0.1:${up}/hits`)).json(),
    set: (x) => fetch(`http://127.0.0.1:${up}/set`, { method: 'PUT', body: JSON.stringify(x) }),
    get: async (path, o) => {
      const t = performance.now(),
        r = await fetch(site + path, o),
        text = await r.text();
      let j = null;
      try {
        j = JSON.parse(text);
      } catch {}
      return { status: r.status, j, text, head: r.headers, ms: performance.now() - t };
    },
  };
}
async function day() {
  const { dev, hits, set, get } = await service('白天', 14 * 60);
  const all = await Promise.all(Array.from({ length: 20 }, () => get('/api/live')));
  ok(
    '20 人同時來都有答案',
    all.every((x) => x.status === 200 && x.j?.v === 1 && x.j.trains.length > 100),
  );
  await sleep(1200);
  const h = await hits();
  ok('對上游各只問一次', h.board === 1 && h.lines === 1 && h.token === 1, JSON.stringify(h));
  const a = (await get('/api/live')).j;
  ok('公告、停駛、單一車次頁都有', a.lines.list.length === 1 && !!a.pages['1248'] && a.mode === 'trouble');
  ok('已有同一份看板就不重送', (await get(`/api/live?have=${a.at}`)).j.trains === null);
  const x = await get('/api/health');
  ok('狀態頁', x.j.key.using === 'main' && x.j.points.used > 0 && x.j.points.used < 0.1);
  ok(
    '每個來源都讀得懂',
    Object.entries(x.j.sources).every(([, v]) => !v.fails),
    Object.entries(x.j.sources)
      .filter(([, v]) => v.fails)
      .map(([k, v]) => `${k} ${v.why}`)
      .join('、'),
  );
  ok('狀態頁沒有金鑰', !/made-up/.test(x.text) && !/made-up-(id|secret)/.test(dev.said));
  const today = new Date(Date.now() + 288e5).toISOString().slice(0, 10).replaceAll('-', ''),
    ran = await get(`/api/day/${today}`);
  ok(
    '當天的紀錄讀得回來',
    ran.j?.day === today && Object.values(ran.j.hours).some((h) => h['']?.length >= 3),
    `${Object.keys(ran.j?.hours ?? {}).length} 小時，${ran.text.length} 字`,
  );
  ok('別天沒有紀錄', Object.keys((await get('/api/day/20200101')).j.hours).length === 0);
  ok('單一車次', /PP替駛/.test((await get('/api/train/132')).text));
  for (const [path, status, o] of [
    ['/api/train/132;ls', 400],
    ['/api/train/132?date=19990101', 400],
    ['/api/day/2026', 404],
    ['/api/other', 404],
    ['/api/live', 405, { method: 'POST' }],
    ['/api/live', 403, { headers: { 'sec-fetch-site': 'cross-site' } }],
    ['/no-such-file', 404],
  ]) {
    const r = await get(path, o);
    ok(`${o?.method ?? 'GET'} ${path} 回 ${status}`, r.status === status && r.text.length < 1500, r.status);
  }
  ok('答案不留在快取', (await get('/api/live')).head.get('cache-control') === 'no-store');
  // everything fails at once: the last answer stands, quickly, and nothing breaks
  await set(Object.fromEntries(['board', 'cancels', 'alerts', 'lines', 'newsList', 'warnings'].map((k) => [k, 500])));
  const y = await get('/api/live');
  ok('上游全壞仍有上一份', y.status === 200 && y.j.trains.length > 100 && y.ms < 5500, `${Math.round(y.ms)} ms`);
  ok('沒有程式錯誤', !/"event":"error"|Uncaught|exceeded/.test(dev.said));
}
/** In the small hours notices are still asked for, but no delays: nobody runs. */
async function night() {
  const { quiet } = JSON.parse(readFileSync(join(root, 'web/dist/data/hub.json'), 'utf8')),
    key = today.toISOString().slice(0, 10).replaceAll('-', ''),
    [a, b] = (quiet[key] ?? []).toSorted((p, q) => q[1] - q[0] - (p[1] - p[0]))[0] ?? [0, 0];
  if (b - a < 20) return ok('今天沒有整段停駛的時間，不測深夜', true);
  const { hits, get } = await service('深夜', (a + b) / 2),
    x = (await get('/api/live')).j;
  await sleep(1200);
  const h = await hits();
  ok('深夜不查誤點，仍查公告', x.mode === 'night' && !h.board && h.lines === 1, JSON.stringify(h));
}
try {
  await Promise.all([day(), night()]);
} catch (e) {
  ok(`中斷：${String(e.message).slice(0, 200)}`, false);
} finally {
  for (const k of kids)
    try {
      process.kill(-k.pid, 'SIGTERM');
    } catch {}
  await sleep(300);
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
console.log(failed ? `${failed} 項沒過` : '全部通過');
process.exit(failed ? 1 : 0);
