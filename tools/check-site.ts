// Is a published site whole? Asked after every deployment (tools/deploy.ts), and by hand: node tools/check-site.ts https://… [folder of the build it should be]
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Report {
  /** What is wrong; empty when all is well. */
  wrong: string[];
  /** What only the owner can put right, in words for them; the site works without it. */
  care: string;
}
const sha = (x: Uint8Array | string) => createHash('sha256').update(x).digest('hex'),
  ask = async (url: string) => {
    const r = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { 'cache-control': 'no-cache' } });
    return { status: r.status, body: Buffer.from(await r.arrayBuffer()) };
  };
interface Health {
  v: number;
  key: { using: string; main?: { ok: boolean; why?: string }; spare?: { ok: boolean; why?: string } };
}
/** What the keys of TDX need, if anything. */
export function careOf(key: Health['key'] | undefined): string {
  if (!key) return '';
  const has = Object.keys(key).filter((k) => k !== 'using');
  if (!has.length)
    return '還沒有填 TDX 金鑰，網站依時刻表推測。請在 GitHub 的 Secrets 填入 TDX_CLIENT_ID 與 TDX_CLIENT_SECRET，下次部署就會生效。';
  // points used up come back by themselves with the next month
  if (key.main?.why !== 'auth') return '';
  return `TDX 不接受主要的金鑰，目前${key.using === 'none' ? '沒有即時誤點，網站依時刻表推測' : '改用備用金鑰'}。請在 GitHub 的 Secrets 更換 TDX_CLIENT_ID 與 TDX_CLIENT_SECRET，下次部署就會生效。`;
}
/** Looks at everything a visitor needs. `build`: the folder it was made from, or the text of version.json it must answer with. */
export async function look(site: string, build: { dir: string } | { version: string } | null): Promise<Report> {
  const url = (path: string) => new URL(path, site.endsWith('/') ? site : `${site}/`).href,
    wrong: string[] = [];
  let care = '';
  const step = async (what: string, f: () => Promise<string | void>) => {
    try {
      const w = await f();
      if (w) wrong.push(`${what}: ${w}`);
    } catch (e) {
      wrong.push(`${what}: ${String((e as Error).cause ?? (e as Error).message).slice(0, 120)}`);
    }
  };
  await Promise.all([
    step('home page', async () => {
      const { status, body } = await ask(url('./')),
        html = body.toString();
      if (status !== 200) return String(status);
      const parts = [...html.matchAll(/(?:src|href)="(\/[^"#?]+\.(?:js|css|webmanifest))"/g)].map((m) => m[1]);
      if (parts.length < 2) return 'asks for no program';
      for (const p of parts) {
        const r = await ask(url(p));
        if (r.status !== 200 || !r.body.length) return `${p} answers ${r.status}`;
      }
    }),
    step('version', async () => {
      const { status, body } = await ask(url('version.json'));
      if (status !== 200) return String(status);
      if (!build) return;
      const want = 'dir' in build ? readFileSync(join(build.dir, 'version.json'), 'utf8') : build.version;
      if (body.toString() !== want) return `${body.toString().slice(0, 60)}, not ${want}`;
    }),
    step('timetable', async () => {
      const { status, body } = await ask(url('data/timetable.json'));
      if (status !== 200) return String(status);
      if (build && 'dir' in build && sha(body) !== sha(readFileSync(join(build.dir, 'data/timetable.json'))))
        return 'not the one just made';
      JSON.parse(body.toString());
    }),
    step('offline program', async () => {
      const { status } = await ask(url('sw.js'));
      if (status !== 200) return String(status);
    }),
    step('page that does not exist', async () => {
      const { status } = await ask(url('no-such-page'));
      if (status !== 404) return `answers ${status}`;
    }),
    step('service', async () => {
      const { status, body } = await ask(url('api/health'));
      if (status !== 200) return String(status);
      const j = JSON.parse(body.toString()) as Health;
      if (j.v !== 1) return `version ${j.v}`;
      care = careOf(j.key);
    }),
    step('live data', async () => {
      const { status, body } = await ask(url('api/live'));
      if (status !== 200) return String(status);
      const j = JSON.parse(body.toString()) as { v: number; state: string };
      if (j.v !== 1 || !j.state) return body.toString().slice(0, 80);
    }),
  ]);
  return { wrong, care };
}
/** The same, over and over until all is well or the time is up: a new version takes a moment to be everywhere. */
export async function settle(
  site: string,
  build: Parameters<typeof look>[1],
  patience = 120_000,
  pause = 5000,
): Promise<Report> {
  const from = Date.now();
  for (;;) {
    const r = await look(site, build),
      past = Date.now() + pause - from;
    // the service of the version before goes on for some seconds, with the keys it had: a word about keys has to last
    if (past > patience || (!r.wrong.length && (!r.care || past > patience / 2))) return r;
    await new Promise((ok) => setTimeout(ok, pause));
  }
}
if (import.meta.main) {
  const [site, dir] = process.argv.slice(2);
  if (!site) throw new Error('node tools/check-site.ts https://…');
  const r = await look(site, dir ? { dir } : null);
  console.log(r.wrong.length ? r.wrong.map((x) => `FAIL ${x}`).join('\n') : 'the site is whole');
  if (r.care) console.log(r.care);
  process.exitCode = r.wrong.length ? 1 : 0;
}
