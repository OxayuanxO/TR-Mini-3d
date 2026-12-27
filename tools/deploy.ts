// Puts web/dist and the service on Cloudflare, looks at what is up then, and goes back to the version before if something is wrong.
// node tools/deploy.ts production|preview    needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID, or a login of wrangler
// Keys of TDX in the surroundings go up with it as secrets of the Worker; without them, those already there stay.
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { settle } from './check-site.ts';

const root = new URL('../', import.meta.url).pathname,
  where = process.argv[2],
  dist = process.env.DIST ?? `${root}web/dist/`,
  patience = Number(process.env.PATIENCE ?? 120) * 1000,
  // the tests put a program of their own in its place
  tool = (process.env.WRANGLER ?? 'npx wrangler').split(' ');
if (where !== 'production' && where !== 'preview') throw new Error('production or preview?');
const env = where === 'preview' ? ['--env', 'preview'] : ['--env', ''],
  tmp = mkdtempSync(join(tmpdir(), 'tra-deploy-')),
  report = join(tmp, 'report.ndjson');
const wrangler = (args: string[], show = true) => {
  const r = spawnSync(tool[0], [...tool.slice(1), ...args, ...env], {
    cwd: root,
    encoding: 'utf8',
    env: {
      ...process.env,
      WRANGLER_SEND_METRICS: 'false',
      WRANGLER_HIDE_BANNER: 'true',
      WRANGLER_OUTPUT_FILE_PATH: report,
      CI: '1',
    },
  });
  if (show) process.stdout.write(`${r.stdout}${r.stderr}`);
  return { ok: r.status === 0, out: r.stdout };
};
/** For the steps of the workflow that follow. */
const say = (name: string, value: string) => {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value.replaceAll('\n', ' ')}\n`);
};
/** The version that is up now: null before the first deployment. */
const current = (): string | null => {
  const r = wrangler(['deployments', 'status', '--json'], false);
  if (!r.ok) return null;
  try {
    const d = JSON.parse(r.out.slice(r.out.indexOf('{'))) as { versions: { version_id: string; percentage: number }[] };
    return d.versions.toSorted((a, b) => b.percentage - a.percentage)[0]?.version_id ?? null;
  } catch {
    return null;
  }
};
/** The keys of TDX for wrangler, in a file only this user can read that is gone at the end. JSON: in the other format a "$" would mean something. */
const keys = (): string[] => {
  const given = [
    'TDX_CLIENT_ID',
    'TDX_CLIENT_SECRET',
    'TDX_CLIENT_ID_2',
    'TDX_CLIENT_SECRET_2',
    'TDX_POINTS_2',
  ].flatMap((k) => (process.env[k]?.trim() ? [[k, process.env[k].trim()]] : []));
  if (!given.length) return [];
  const file = join(tmp, 'keys.json');
  writeFileSync(file, JSON.stringify(Object.fromEntries(given)), { mode: 0o600 });
  console.log(`with ${given.map(([k]) => k).join(', ')}`);
  return ['--secrets-file', file];
};
const address = (): string => {
  if (!existsSync(report)) return '';
  const last = readFileSync(report, 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l) as { type: string; targets?: string[] })
    .findLast((x) => x.type === 'deploy');
  return last?.targets?.find((t) => t.startsWith('http')) ?? '';
};
let code = 1;
try {
  execFileSync(process.execPath, [`${root}tools/check-build.ts`, dist], { stdio: 'inherit' });
  const before = current(),
    message = (process.env.GITHUB_SHA ?? '').slice(0, 7) || 'by hand';
  if (!wrangler(['deploy', '--message', message, ...keys()]).ok)
    throw new Error('the deployment did not go through: the version before stays up');
  const site = address();
  if (!site) throw new Error('deployed, but wrangler names no address to look at');
  say('url', site);
  const r = await settle(site, { dir: dist }, patience, patience / 24);
  if (r.wrong.length) {
    console.log(`::error::${site} is not whole: ${r.wrong.join('; ')}`);
    if (!before) throw new Error('this is the first version: there is none to go back to');
    if (!wrangler(['rollback', before, '--message', `${message} was not whole`, '--yes']).ok)
      throw new Error('going back failed too: look at the site');
    const back = await settle(site, null, patience, patience / 24);
    say('back', 'true');
    throw new Error(
      back.wrong.length
        ? `went back, and still: ${back.wrong.join('; ')}`
        : 'went back to the version before, which is whole',
    );
  }
  say('care', r.care);
  console.log(`${where}: ${site} is up and whole${r.care ? `\n::warning::${r.care}` : ''}`);
  code = 0;
} catch (e) {
  console.log(`::error::${(e as Error).message}`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
process.exitCode = code;
