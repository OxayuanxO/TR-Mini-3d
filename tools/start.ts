// npm start: the site on this computer in Cloudflare's own runtime, at http://localhost:8787. Fetches today's timetables first if that has not been done;
// while it runs it looks again every hour. With a TDX key in .env (see .env.example) the trains run by their reported delays. All it keeps is in local/.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:net';

const root = new URL('../', import.meta.url).pathname,
  PORT = Number(process.env.PORT ?? 8787),
  node = process.execPath,
  run = (cmd: string, args: string[]) => spawnSync(cmd, args, { cwd: root, stdio: 'inherit' }).status === 0,
  fail = (why: string): never => {
    console.error(why);
    process.exit(1);
  };
const day = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(d);
/** TRA publishes about 03:40; the source keeps only the days ahead, so a missed day cannot be fetched later. */
function outdated(): boolean {
  const { lastFetch } = JSON.parse(readFileSync(`${root}data/archive/status.json`, 'utf8')) as { lastFetch: string },
    now = new Date();
  return day(new Date(lastFetch)) < day(now) && (now.getUTCHours() + 8) % 24 >= 4;
}
function update() {
  if (!outdated()) return false;
  console.log('正在更新時刻表');
  const ok = run(node, ['pipeline/src/fetch-ods.ts']) && run(node, ['pipeline/src/archive.ts']);
  if (!ok) console.error('更新失敗，先用現有的時刻表，一小時後再試');
  return ok && run(node, ['pipeline/src/build-web-data.ts']);
}
const build = () => run('npm', ['run', 'build', '-w', 'web']);

const busy = await new Promise<boolean>((ok) => {
  const s = createServer()
    .once('error', () => ok(true))
    .listen(PORT, '127.0.0.1', () => s.close(() => ok(false)));
});
if (busy) fail(`${PORT} 埠已經有程式在用。換一個：PORT=8790 npm start`);
update();
if (!existsSync(`${root}web/public/data/timetable.json`) && !run(node, ['pipeline/src/build-web-data.ts']))
  fail('資料整理失敗');
if (!build()) fail('網頁建置失敗');
const own = `${root}.env`,
  env = existsSync(own) ? own : `${root}.env.example`; // the example has no key: timetable, notices of TRA's web site
if (env === own && statSync(own).mode & 0o077)
  console.log('提醒：這台電腦的其他使用者讀得到 .env，可執行 chmod 600 .env');
const child = spawn(
  'npx',
  [
    'wrangler',
    'dev',
    ...['--ip', '127.0.0.1', '--port', String(PORT)],
    ...['--env-file', env, '--persist-to', `${root}local/worker`],
  ],
  {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' },
  },
);
child.on('exit', (code) => process.exit(code ?? 0));
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => child.kill(s));
setInterval(() => {
  if (update() && build()) console.log('時刻表已更新，重新整理網頁就會看到');
}, 3600_000);
