// Local edition: serves the site, keeps the timetable archive up to date, and (with a TDX key in .env) relays live data.
import { createServer, type ServerResponse } from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { extname, normalize, sep } from 'node:path';
import { createGzip } from 'node:zlib';

if (existsSync(new URL('../.env', import.meta.url))) process.loadEnvFile(new URL('../.env', import.meta.url));
const { alerts, hasKey, live, platformHistory } = await import('./live.ts');
const root = new URL('../', import.meta.url).pathname,
  dist = `${root}web/dist`,
  data = `${root}web/public/data`,
  PORT = Number(process.env.PORT ?? 8787);
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.svg': 'image/svg+xml',
  '.map': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webmanifest': 'application/manifest+json',
};
const taipei = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(d);
const step = (cmd: string, args: string[]) => {
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`${args.join(' ')} 失敗`);
    process.exit(1);
  }
};

if (!existsSync(`${data}/timetable.json`)) step(process.execPath, ['pipeline/src/build-web-data.ts']);
if (!existsSync(`${dist}/index.html`)) {
  console.log('第一次啟動，正在建置網頁');
  step('npm', ['run', 'build', '-w', 'web']);
}

// --- daily archive: the source only keeps future dates, so a missed day cannot be recovered later
let updating = false;
const update: { state: 'idle' | 'running' | 'failed'; message: string } = { state: 'idle', message: '' };
function refresh() {
  const status = JSON.parse(readFileSync(`${root}data/archive/status.json`, 'utf8')) as { lastFetch: string },
    now = new Date();
  const due =
    taipei(new Date(status.lastFetch)) < taipei(now) &&
    Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Taipei', hour: '2-digit', hour12: false }).format(now)) >=
      4;
  if (!due || updating) return;
  updating = true;
  update.state = 'running';
  console.log('正在更新時刻表');
  const run = (list: string[][]) => {
    const [next, ...rest] = list;
    if (!next) {
      updating = false;
      update.state = 'idle';
      update.message = '';
      console.log('時刻表已更新，重新整理網頁即可看到');
      return;
    }
    spawn(process.execPath, next, { cwd: root, stdio: 'inherit' }).on('exit', (code) => {
      if (code === 0) run(rest);
      else {
        updating = false;
        update.state = 'failed';
        update.message = `${next[0]} 失敗`;
        console.error('更新失敗，一小時後再試，現有資料不受影響');
      }
    });
  };
  run([['pipeline/src/fetch-ods.ts'], ['pipeline/src/archive.ts'], ['pipeline/src/build-web-data.ts']]);
}

const json = (res: ServerResponse, body: unknown, code = 200) => {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body));
};
createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  // Only this computer's own pages may use the service: other sites must not be able to spend the key's quota.
  if (
    !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host ?? '') ||
    (url.pathname.startsWith('/api/') &&
      !['same-origin', 'none', undefined].includes(req.headers['sec-fetch-site'] as string | undefined))
  )
    return json(res, { error: '只接受本機頁面' }, 403);
  if (url.pathname === '/api/status') return json(res, { edition: 'local', live: hasKey, update });
  if (url.pathname === '/api/platform-history') return json(res, platformHistory());
  if (url.pathname === '/api/alerts') return void alerts().then(({ code, body }) => json(res, body, code));
  if (url.pathname === '/api/live')
    return void live(url.searchParams.has('platforms')).then(({ code, body }) => json(res, body, code));
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, { error: '不支援的方法' }, 405);
  let path: string;
  try {
    path = normalize(decodeURIComponent(url.pathname));
  } catch {
    return json(res, { error: '網址格式錯誤' }, 400);
  }
  const isData = path.startsWith(`${sep}data${sep}`),
    base = isData ? `${root}web/public` : dist,
    file = `${base}${path === sep ? '/index.html' : path}`;
  if (path.split(sep).includes('..') || !existsSync(file) || !statSync(file).isFile())
    return json(res, { error: '找不到檔案' }, 404);
  const type = TYPES[extname(file)] ?? 'application/octet-stream',
    gz = /json|javascript|css|html|svg/.test(type) && /gzip/.test(String(req.headers['accept-encoding']));
  res.writeHead(200, {
    'content-type': type,
    'cache-control': path.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-cache',
    ...(gz ? { 'content-encoding': 'gzip', vary: 'accept-encoding' } : {}),
  });
  if (req.method === 'HEAD') return res.end();
  const s = createReadStream(file);
  (gz ? s.pipe(createGzip({ level: 5 })) : s).pipe(res);
}).listen(PORT, '127.0.0.1', () => {
  console.log(
    `台鐵 Mini 3D：http://localhost:${PORT}（${hasKey ? '已設定 TDX 金鑰，提供即時誤點' : '時刻表模式，未設定 TDX 金鑰'}）`,
  );
  refresh();
  setInterval(refresh, 3600_000);
});
