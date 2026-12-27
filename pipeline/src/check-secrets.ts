// Fails if anything that looks like a credential, or any value from .env, ended up in the build or in tracked files.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const root = new URL('../../', import.meta.url).pathname;
const walk = (d: string): string[] =>
  readdirSync(d).flatMap((f) => (statSync(`${d}/${f}`).isDirectory() ? walk(`${d}/${f}`) : [`${d}/${f}`]));
const built = existsSync(`${root}web/dist`) ? walk(`${root}web/dist`) : [];
let tracked: string[] = [];
try {
  tracked = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
    .trim()
    .split('\n')
    .map((f) => root + f);
} catch {
  console.log('not a git checkout: only the build is scanned');
}
const env = existsSync(`${root}.env`)
  ? readFileSync(`${root}.env`, 'utf8')
      .split('\n')
      .map((l) =>
        l
          .split('=')
          .slice(1)
          .join('=')
          .trim()
          .replace(/^["']|["']$/g, ''),
      )
      .filter((v) => v.length >= 8)
  : [];
// TDX ids are an account name followed by 8-4-4 hex digits; secrets are UUIDs. A JWT would be a cached access token.
const RULES: [string, RegExp][] = [
  ['TDX 用戶端識別碼', /\b[\w.]+-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}\b(?!-)/],
  ['UUID 形式的密鑰', /client_?secret["'\s:=]{1,6}[0-9a-f]{8}-[0-9a-f-]{27}/i],
  ['JWT', /eyJ[\w-]{20,}\.eyJ[\w-]{20,}\./],
];
const bad: string[] = [];
for (const f of new Set([...built, ...tracked])) {
  if (!existsSync(f) || /\.(woff2?|png|pbf)$/.test(f)) continue;
  const t = readFileSync(f, 'utf8');
  for (const [name, re] of RULES) if (re.test(t)) bad.push(`${f.replace(root, '')}: ${name}`);
  if (env.some((v) => t.includes(v))) bad.push(`${f.replace(root, '')}: 含有 .env 的值`);
}
if (tracked.some((f) => /\/(\.env|\.dev\.vars)(\.(?!example$)[^/]*)?$/.test(f)))
  bad.push('.env 或 .dev.vars 沒有被忽略');
console.log(
  bad.length ? bad.join('\n') : `no credentials in ${built.length} built and ${tracked.length} repository files`,
);
if (bad.length) process.exitCode = 1;
