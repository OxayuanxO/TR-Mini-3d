// Drives a headless Chrome for the checks in this folder, and serves the built site as files, with an empty answer in place of the service behind /api. Nothing to install: Node and Chrome are enough.
// CHROME gives the browser's path if it is not found; GPU=1 uses the graphics card instead of drawing in software.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webmanifest': 'application/manifest+json',
};
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** What the service behind /api says when it has no key of TDX and there is nothing to tell. */
const nothing = () => {
  const now = Math.round(Date.now() / 1000),
    none = { at: now, ok: true, list: [] };
  return JSON.stringify({
    v: 1,
    now,
    next: 120,
    state: 'off',
    mode: 'calm',
    at: 0,
    got: 0,
    every: 300,
    trains: [],
    cancels: null,
    lines: none,
    news: none,
    alerts: { ...none, at: 0 },
    hints: [],
    highSpeed: null,
    pages: {},
  });
};
/** Serves a folder under `base`; port 0 picks a free one. */
export function serve(dir, base = '/', port = 0) {
  const zipped = new Map(),
    server = createServer((q, r) => {
      const { pathname } = new URL(q.url, 'http://x'),
        file = pathname.startsWith(base)
          ? normalize(join(dir, decodeURIComponent(pathname.slice(base.length)) || 'index.html'))
          : '';
      if (pathname === `${base}api/live`) {
        r.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        return void r.end(nothing());
      }
      if (!file.startsWith(normalize(dir)) || !existsSync(file) || statSync(file).isDirectory()) {
        r.writeHead(404);
        return void r.end('404');
      }
      const kind = extname(file),
        zip = /js|json|css|html|svg|webmanifest/.test(kind),
        head = {
          'content-type': TYPES[kind] ?? 'application/octet-stream',
          'cache-control': 'max-age=600',
          ...(zip ? { 'content-encoding': 'gzip' } : {}),
        };
      r.writeHead(200, head);
      if (!zip) return void r.end(readFileSync(file));
      if (!zipped.has(file)) zipped.set(file, gzipSync(readFileSync(file)));
      r.end(zipped.get(file));
    });
  return new Promise((ok) =>
    server.listen(port, '127.0.0.1', () =>
      ok({
        url: `http://localhost:${server.address().port}${base}`,
        close: () => {
          server.closeAllConnections();
          server.close();
        },
      }),
    ),
  );
}
const chrome = () =>
  process.env.CHROME ??
  [
    'google-chrome',
    'google-chrome-stable',
    'chromium',
    'chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find((x) => (x.startsWith('/') ? existsSync(x) : spawnSync('which', [x]).status === 0));
/** The browsers of this run. One that is broken off (Ctrl+C, a time limit) must not leave them running: two of them kept a computer busy for an hour. */
const running = new Map();
process.on('exit', () => {
  for (const [child, profile] of running) {
    child.kill('SIGKILL');
    rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 50 });
  }
});
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => process.exit(1));
/** A browser with a folder of its own: where it listens, and how to end it. null when it does not come up. */
async function start(bin, size) {
  const profile = mkdtempSync(join(tmpdir(), 'tra-check-')),
    child = spawn(
      bin,
      [
        '--headless=new',
        '--remote-debugging-port=0',
        `--user-data-dir=${profile}`,
        `--window-size=${size}`,
        '--no-first-run',
        '--hide-scrollbars',
        '--ignore-gpu-blocklist',
        ...(process.env.CI ? ['--no-sandbox'] : []),
        ...(process.env.GPU
          ? ['--use-angle=gl-egl', '--enable-gpu-rasterization']
          : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
        'about:blank',
      ],
      { stdio: 'ignore' },
    );
  running.set(child, profile);
  const close = async () => {
    child.kill('SIGKILL');
    running.delete(child);
    await sleep(200);
    rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
  };
  for (let i = 0; i < 200 && child.exitCode === null; i++) {
    await sleep(100);
    try {
      const port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
      if (port) return { port, close };
    } catch {}
  }
  await close();
  return null;
}
/** A page of its own in a browser of its own. `errors` collects everything the page complains about. */
export async function browse(
  base,
  { phone = false, w = phone ? 390 : 1280, h = phone ? 780 : 760, dpr = phone ? 2 : 1, out = '', seen = true } = {},
) {
  const bin = chrome();
  if (!bin) throw new Error('no Chrome found: set CHROME to its path');
  // now and then it does not come up on GitHub's machines (2026-12-27): that says nothing about the site
  let up = null;
  for (let i = 0; i < 3 && !up; i++) up = await start(bin, `${w},${h}`);
  if (!up) throw new Error('Chrome does not start');
  const { port, close } = up;
  let page;
  for (let i = 0; i < 50 && !page; i++) {
    page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
    if (!page) await sleep(100);
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const waiting = new Map(),
    errors = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) {
      waiting.get(d.id)?.(d);
      waiting.delete(d.id);
    } else if (d.method === 'Runtime.exceptionThrown')
      errors.push(
        `exception: ${(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text).slice(0, 400)}`,
      );
    else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error')
      errors.push(
        `console: ${d.params.args
          .map((a) => a.value ?? a.description)
          .join(' ')
          .slice(0, 300)}`,
      );
    else if (
      d.method === 'Log.entryAdded' &&
      d.params.entry.level === 'error' &&
      !/\/api\/|ERR_INTERNET_DISCONNECTED/.test(`${d.params.entry.url} ${d.params.entry.text}`)
    )
      errors.push(`log: ${d.params.entry.text.slice(0, 200)} ${d.params.entry.url ?? ''}`);
  };
  const send = (method, params = {}) =>
    new Promise((r) => {
      const i = ++id;
      waiting.set(i, r);
      ws.send(JSON.stringify({ id: i, method, params }));
    });
  for (const x of ['Runtime', 'Page', 'Log', 'Network']) await send(`${x}.enable`);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: phone });
  if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  if (seen)
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: "try { localStorage.setItem('tra-welcome', '1'); } catch {}",
    });
  /** Runs a function in the page. */
  const ev = async (f, ...args) => {
    const r = await send('Runtime.evaluate', {
      expression: `(${f})(...${JSON.stringify(args)})`,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (r.result?.exceptionDetails)
      throw new Error(r.result.exceptionDetails.exception?.description ?? 'failed in the page');
    return r.result?.result?.value;
  };
  const until = async (f, ms = 15_000, ...args) => {
    for (const t0 = Date.now(); Date.now() - t0 < ms;) {
      try {
        if (await ev(f, ...args)) return true;
      } catch {}
      await sleep(80);
    }
    return false;
  };
  const open = async (hash = '') => {
    await send('Page.navigate', { url: 'about:blank' });
    await send('Page.navigate', { url: base + hash });
    if (!(await until(() => !!window.__app?.map && !!document.querySelector('.nav'), 40_000)))
      throw new Error(`the page does not start: ${hash}`);
  };
  /** Presses the button with this text or label. */
  const press = (text, within = '') =>
    ev(
      (t, q) => {
        const b = [...document.querySelectorAll(`${q} button, ${q} summary, ${q} a, ${q} label`)].find(
          (b) =>
            b.getClientRects().length &&
            (b.textContent.trim() === t ||
              b.getAttribute('aria-label') === t ||
              b.title === t ||
              (b.matches('.go') && b.querySelector('b')?.textContent === t)),
        );
        b?.click();
        return !!b;
      },
      text,
      within,
    );
  const touch = async (x, y) => {
    if (phone) {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else
      for (const type of ['mousePressed', 'mouseReleased'])
        await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  };
  const type = (selector, text) =>
      ev(
        (q, t) => {
          const i = document.querySelector(q);
          i.focus();
          i.value = t;
          i.dispatchEvent(new Event('input', { bubbles: true }));
          return true;
        },
        selector,
        text,
      ),
    key = async (k) => {
      for (const t of ['keyDown', 'keyUp'])
        await send('Input.dispatchKeyEvent', {
          type: t,
          key: k,
          code: k,
          windowsVirtualKeyCode: { Enter: 13, Escape: 27 }[k] ?? 0,
        });
    };
  const shot = async (name) => {
    if (!out) return;
    mkdirSync(out, { recursive: true });
    const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
    writeFileSync(join(out, `${name}.jpg`), Buffer.from(r.result.data, 'base64'));
  };
  return {
    base,
    ev,
    until,
    open,
    press,
    touch,
    type,
    key,
    shot,
    send,
    errors,
    phone,
    w,
    h,
    close: async () => {
      ws.close();
      await close();
    },
  };
}
