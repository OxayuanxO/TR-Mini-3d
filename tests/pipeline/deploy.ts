// Deploying, without Cloudflare: a program in the place of wrangler, and a site that changes with it. A version that is not whole must not stay up.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const root = new URL('../../', import.meta.url).pathname,
  tmp = mkdtempSync(join(tmpdir(), 'tra-deploy-test-'));
const put = (f: string, x: string) => {
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, x);
};
/** A site small enough to look through. */
const make = (dir: string, version: string) => {
  put(join(dir, 'index.html'), '<script src="/assets/a.js"></script><link href="/assets/a.css" rel="stylesheet">');
  for (const f of [
    '404.html',
    'sw.js',
    '_headers',
    'manifest.webmanifest',
    'data/hub.json',
    'assets/a.js',
    'assets/a.css',
  ])
    put(join(dir, f), `${f} ${version}`);
  put(join(dir, 'data/timetable.json'), JSON.stringify({ made: version }));
  put(join(dir, 'version.json'), JSON.stringify({ build: version }));
};
// stands in for wrangler: keeps which version is up in a file, as Cloudflare does
const fake = join(tmp, 'wrangler.mjs');
writeFileSync(
  fake,
  `import { appendFileSync, readFileSync, statSync, writeFileSync } from 'node:fs';
const [cmd, a] = process.argv.slice(2), file = process.env.FAKE, s = JSON.parse(readFileSync(file, 'utf8'));
s.asked.push(process.argv.slice(2).join(' '));
let code = 0;
if (cmd === 'deployments') s.up ? console.log(JSON.stringify({ versions: [{ version_id: s.up, percentage: 100 }] })) : (code = 1);
else if (cmd === 'deploy') { const f = process.argv.indexOf('--secrets-file'); if (f > 0) { s.file = process.argv[f + 1]; s.mode = statSync(s.file).mode & 0o777; s.secrets = JSON.parse(readFileSync(s.file, 'utf8')); } if (s.refuse) code = 1; else { s.up = 'new'; s.since = Date.now(); appendFileSync(process.env.WRANGLER_OUTPUT_FILE_PATH, JSON.stringify({ type: 'deploy', targets: [s.url] }) + '\\n'); } }
else if (cmd === 'rollback') s.up = a;
writeFileSync(file, JSON.stringify(s));
process.exitCode = code;`,
);
interface Case {
  name: string;
  /** What is up before; null for the very first time. */
  up: 'old' | null;
  /** wrangler itself fails. */ refuse?: true;
  /** What is wrong with the new version. */ broken?: 'api' | 'file' | 'stale' | 'slow';
  key?: object;
  /** What the service says of them at first, when the one before still answers. */ early?: object;
  /** Keys of TDX given to the program. */ given?: Record<string, string>;
  spoil?: (dist: string) => void;
  /** Exit code, what is up afterwards, and what is said. */
  code: number;
  then: 'old' | 'new' | null;
  says: RegExp;
}
const cases: Case[] = [
  { name: 'a good version', up: 'old', code: 0, then: 'new', says: /is up and whole/ },
  { name: 'the very first version', up: null, code: 0, then: 'new', says: /is up and whole/ },
  { name: 'a moment until it is everywhere', up: 'old', broken: 'slow', code: 0, then: 'new', says: /is up and whole/ },
  {
    name: 'the service fails',
    up: 'old',
    broken: 'api',
    code: 1,
    then: 'old',
    says: /went back to the version before, which is whole/,
  },
  { name: 'a file is missing', up: 'old', broken: 'file', code: 1, then: 'old', says: /a\.css answers 404/ },
  { name: 'the new version never comes up', up: 'old', broken: 'stale', code: 1, then: 'old', says: /version: / },
  { name: 'the first version is broken', up: null, broken: 'api', code: 1, then: 'new', says: /none to go back to/ },
  { name: 'Cloudflare refuses', up: 'old', refuse: true, code: 1, then: 'old', says: /the version before stays up/ },
  {
    name: 'the build is not whole',
    up: 'old',
    spoil: (d) => rmSync(join(d, 'sw.js')),
    code: 1,
    then: 'old',
    says: /sw\.js is missing/,
  },
  {
    name: 'a key that is refused is told, and stops nothing',
    up: 'old',
    key: { using: 'spare', main: { ok: false, why: 'auth' }, spare: { ok: true } },
    code: 0,
    then: 'new',
    says: /TDX 不接受主要的金鑰，目前改用備用金鑰/,
  },
  {
    name: 'points that are used up need nobody',
    up: 'old',
    key: { using: 'none', main: { ok: false, why: 'spent' } },
    code: 0,
    then: 'new',
    says: /is up and whole$/m,
  },
  {
    name: 'the service before answers for a moment, without a key',
    up: 'old',
    early: { using: 'none' },
    code: 0,
    then: 'new',
    says: /is up and whole$/m,
  },
  { name: 'no key at all is told', up: 'old', key: { using: 'none' }, code: 0, then: 'new', says: /還沒有填 TDX 金鑰/ },
  {
    name: 'keys go up with it, and nowhere else',
    up: 'old',
    given: { TDX_CLIENT_ID: 'made-up-id', TDX_CLIENT_SECRET: 'made-up-$ecret "x"', TDX_CLIENT_ID_2: ' ' },
    code: 0,
    then: 'new',
    says: /^with TDX_CLIENT_ID, TDX_CLIENT_SECRET$/m,
  },
];
const one = async (c: Case, i: number) => {
  const dir = join(tmp, String(i)),
    state = join(dir, 'state.json'),
    out = join(dir, 'output'),
    read = () => JSON.parse(readFileSync(state, 'utf8'));
  for (const v of ['old', 'new']) make(join(dir, v), v);
  cpSync(join(dir, 'new'), join(dir, 'dist'), { recursive: true });
  c.spoil?.(join(dir, 'dist'));
  const server = createServer((q, r) => {
    const s = read(),
      bad = s.up === 'new' ? c.broken : undefined,
      late = bad === 'stale' || (bad === 'slow' && Date.now() - s.since < 700),
      path = q.url!.slice(1) || 'index.html',
      file = join(dir, late ? 'old' : (s.up ?? 'old'), path);
    if (path.startsWith('api/'))
      return bad === 'api'
        ? void r.writeHead(500).end('error')
        : void r.end(
            JSON.stringify({
              v: 1,
              state: 'live',
              key: (Date.now() - s.since < 500 && c.early) || (c.key ?? { using: 'main', main: { ok: true } }),
            }),
          );
    if (!existsSync(file) || (bad === 'file' && path.endsWith('.css'))) return void r.writeHead(404).end();
    r.end(readFileSync(file));
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  put(state, JSON.stringify({ up: c.up, url, asked: [], refuse: c.refuse }));
  writeFileSync(out, '');
  const k = spawn(process.execPath, ['tools/deploy.ts', 'production'], {
    cwd: root,
    env: {
      ...process.env,
      DIST: join(dir, 'dist/'),
      WRANGLER: `${process.execPath} ${fake}`,
      FAKE: state,
      PATIENCE: '2',
      GITHUB_OUTPUT: out,
      ...Object.fromEntries(['ID', 'SECRET', 'ID_2', 'SECRET_2'].map((k) => [`TDX_CLIENT_${k}`, ''])),
      TDX_POINTS_2: '',
      ...c.given,
    },
  });
  let said = '';
  for (const s of [k.stdout, k.stderr]) s.on('data', (d) => (said += d));
  const code = await new Promise((ok) => k.on('close', ok));
  server.closeAllConnections();
  server.close();
  const s = read();
  assert.equal(code, c.code, `${c.name}: ${said}`);
  assert.equal(s.up, c.then, `${c.name}: ${s.up} is up`);
  assert.match(said, c.says, c.name);
  assert.equal(
    /::warning::/.test(said),
    /TDX /.test(c.says.source),
    `${c.name}: a warning only when the owner is needed`,
  );
  assert.equal(
    s.asked.some((x: string) => x.startsWith('rollback old')),
    c.up === 'old' && !!c.broken && c.broken !== 'slow',
    c.name,
  );
  assert.equal(
    /^back=true$/m.test(readFileSync(out, 'utf8')),
    c.then === 'old' && !!c.broken,
    `${c.name}: told to the workflow`,
  );
  const given = Object.entries(c.given ?? {}).filter(([, v]) => v.trim());
  assert.deepEqual(s.secrets, given.length ? Object.fromEntries(given) : undefined, `${c.name}: the keys`);
  if (given.length) {
    assert.equal(s.mode, 0o600, `${c.name}: only this user can read them`);
    assert(!existsSync(s.file), `${c.name}: the file is gone`);
    assert(
      !given.some(([, v]) => (said + readFileSync(out, 'utf8') + s.asked.join()).includes(v)),
      `${c.name}: not said`,
    );
  }
  assert(
    s.asked.every((x: string) => x.endsWith('--env ')),
    `${c.name}: the right one of the two sites`,
  );
};
try {
  await Promise.all(cases.map(one));
  console.log(
    `deploy: ${cases.length} deployments, ${cases.filter((c) => c.then === 'old').length} of them with the version before still or again up`,
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
