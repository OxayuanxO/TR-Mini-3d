// Adds the downloaded timetables to data/archive. Each distinct train schedule is stored once (recognised by hash);
// a service date gets a new version only when its content differs from the last one seen.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

/** [hash, train no, car class, line, lineDir, flags, stops], stops = flat [station, arr, dep, ...] in half-minutes from 00:00 of the service day. */
export type Pattern = [string, string, string, number, number, string, (string | number)[]];
export interface DayVersion { seen: string; updated: string; trains: number[]; notes: Record<string, string> }
export interface DayFile { date: string; versions: DayVersion[] }
interface Raw { Train: string; CarClass: string; Line: string; LineDir: string; Note: string; ExtraTrain: string; Bike: string; Cripple: string; BreastFeed: string; Dinning: string; Package: string; OverNightStn: string; Everyday: string; TimeInfos: { Station: string; Order: string; ARRTime: string; DEPTime: string }[] }

const root = new URL('../../', import.meta.url).pathname, dir = `${root}data/archive/`;
export const PATTERNS = `${dir}patterns.ndjson`;
const DEFAULT_NOTE = '每日行駛。';

const half = (t: string) => { const [h, m, s] = t.split(':').map(Number), v = h * 120 + m * 2 + s / 30; if (!Number.isInteger(v)) throw new Error(`Unexpected time ${t}`); return v; };

export function toPattern(t: Raw): Pattern {
  const stops: (string | number)[] = [];
  let add = 0, prev = -1;
  for (const s of [...t.TimeInfos].sort((a, b) => +a.Order - +b.Order)) {
    let arr = half(s.ARRTime) + add;
    if (arr < prev) { add += 2880; arr += 2880; }
    let dep = half(s.DEPTime) + add;
    if (dep < arr) { add += 2880; dep += 2880; }
    prev = dep;
    stops.push(s.Station, arr, dep);
  }
  // Flags: X extra train, B bicycles, C wheelchair, N nursing room, D dining, P parcels.
  const flags = [['X', t.ExtraTrain], ['B', t.Bike], ['C', t.Cripple], ['N', t.BreastFeed], ['D', t.Dinning], ['P', t.Package]].filter(([, v]) => v === 'Y').map(([k]) => k).join('');
  const body = [t.Train, t.CarClass, +t.Line, +t.LineDir, flags, stops] as const;
  return [createHash('sha256').update(JSON.stringify(body)).digest('hex').slice(0, 12), ...body];
}

export const loadPatterns = (): Pattern[] => existsSync(PATTERNS) ? readFileSync(PATTERNS, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
export const loadDays = (): DayFile[] => readdirSync(`${dir}days`).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(readFileSync(`${dir}days/${f}`, 'utf8')));

export function run(): { days: number; newPatterns: number; newVersions: number } {
  mkdirSync(`${dir}days`, { recursive: true });
  const list = JSON.parse(readFileSync(`${root}raw/timetable-list.json`, 'utf8')) as { fetched: string; days: { date: string; updated: string }[] };
  const patterns = loadPatterns(), index = new Map(patterns.map((p, i) => [p[0], i])), before = patterns.length;
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(new Date(list.fetched));
  let newVersions = 0;
  for (const { date, updated } of list.days) {
    const raw = JSON.parse(readFileSync(`${root}raw/timetable/${date}.json`, 'utf8').replace(/^﻿/, '')).TrainInfos as Raw[];
    if (raw.length < 500) throw new Error(`${date}: only ${raw.length} trains, refusing to archive a truncated file`);
    const notes: Record<string, string> = {};
    const trains = raw.map((t) => {
      const p = toPattern(t);
      let i = index.get(p[0]);
      if (i === undefined) { i = patterns.push(p) - 1; index.set(p[0], i); }
      if (t.Note && t.Note !== DEFAULT_NOTE) notes[i] = t.Note;
      return i;
    }).sort((a, b) => a - b);
    const file = `${dir}days/${date}.json`, day: DayFile = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { date, versions: [] };
    const last = day.versions.at(-1);
    if (last && JSON.stringify([last.trains, last.notes]) === JSON.stringify([trains, notes])) continue;
    day.versions.push({ seen: today, updated, trains, notes });
    writeFileSync(file, JSON.stringify(day) + '\n');
    newVersions++;
  }
  writeFileSync(PATTERNS, patterns.map((p) => JSON.stringify(p)).join('\n') + '\n');
  writeFileSync(`${dir}status.json`, JSON.stringify({ lastFetch: list.fetched, published: list.days[0].updated, from: list.days.at(-1)!.date, to: list.days[0].date, patterns: patterns.length }, null, 1) + '\n');
  return { days: list.days.length, newPatterns: patterns.length - before, newVersions };
}

if (import.meta.main) console.log(run());
