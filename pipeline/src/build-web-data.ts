// Packs the archive and rail data into web/public/data. Nothing here reads keys or .env.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { loadDays, loadPatterns } from './archive.ts';
import { overrides, planOf, savePlans, solved, unsettled } from './plan.ts';
const root = new URL('../../', import.meta.url).pathname, out = `${root}web/public/data/`, PAST_DAYS = 30;
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const patterns = loadPatterns(), days = loadDays(), status = JSON.parse(readFileSync(`${root}data/archive/status.json`, 'utf8'));
const oldest = new Date(Date.parse(status.lastFetch) - PAST_DAYS * 864e5).toISOString().slice(0, 10).replaceAll('-', '');
const recent = days.filter((d) => d.date >= oldest), used = new Set(recent.flatMap((d) => d.versions.flatMap((v) => v.trains)));
writeFileSync(`${out}timetable.json`, JSON.stringify({ status, patterns: Object.fromEntries([...used].sort((a, b) => a - b).map((i) => [i, patterns[i]])), days: Object.fromEntries(recent.map((d) => [d.date, d.versions.map((v) => ({ ...v, plan: planOf(v) }))])) }));
savePlans();
cpSync(`${root}data/rail`, out, { recursive: true });
cpSync(`${root}data/train-types.json`, `${out}train-types.json`);
writeFileSync(`${out}overrides.json`, JSON.stringify(overrides));
if (!existsSync(`${root}data/platform-history.json`)) writeFileSync(`${out}platform-history.json`, JSON.stringify({ updated: '', items: {} }));
for (const f of ['fares', 'platform-history.json', 'ticket-rules.json', 'formations.json']) if (existsSync(`${root}data/${f}`)) cpSync(`${root}data/${f}`, `${out}${f}`, { recursive: true });
console.log(`web data: ${recent.length} days, ${used.size} schedules, ${solved} timetables newly settled (${unsettled} conflicts left), timetable ${(readFileSync(`${out}timetable.json`).length / 1e3).toFixed(0)} kB`);
