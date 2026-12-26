// Adds the downloaded timetables to data/archive. Each distinct train schedule is stored once (recognised by hash);
// a service date gets a new version only when its content differs from the last one seen.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { site } from '../../shared/model/engine.ts';
import type { NewStation } from '../../shared/grow.ts';

/** [hash, train no, car class, line, lineDir, flags, stops], stops = flat [station, arr, dep, ...] in half-minutes from 00:00 of the service day. */
export type Pattern = [string, string, string, number, number, string, (string | number)[]];
export interface DayVersion {
  seen: string;
  updated: string;
  trains: number[];
  notes: Record<string, string>;
}
export interface DayFile {
  date: string;
  versions: DayVersion[];
}
interface Raw {
  Train: string;
  CarClass: string;
  Line: string;
  LineDir: string;
  Note: string;
  ExtraTrain: string;
  Bike: string;
  Cripple: string;
  BreastFeed: string;
  Dinning: string;
  Package: string;
  OverNightStn: string;
  Everyday: string;
  TimeInfos: { Station: string; Order: string; ARRTime: string; DEPTime: string }[];
}

const root = new URL('../../', import.meta.url).pathname,
  dir = `${root}data/archive/`;
export const PATTERNS = `${dir}patterns.ndjson`;
const FRESH = `${dir}new-stations.json`;
/** Stations in the timetable that are not on the mapped network, with what TRA's open data say about them. */
export const newStations = (): NewStation[] => (existsSync(FRESH) ? JSON.parse(readFileSync(FRESH, 'utf8')) : []);
const DEFAULT_NOTE = '每日行駛。';

const half = (t: string) => {
  const [h, m, s] = t.split(':').map(Number),
    v = h * 120 + m * 2 + s / 30;
  if (!Number.isInteger(v)) throw new Error(`Unexpected time ${t}`);
  return v;
};

export function toPattern(t: Raw): Pattern {
  const stops: (string | number)[] = [];
  let add = 0,
    prev = -1;
  for (const s of [...t.TimeInfos].sort((a, b) => +a.Order - +b.Order)) {
    let arr = half(s.ARRTime) + add;
    if (arr < prev) {
      add += 2880;
      arr += 2880;
    }
    let dep = half(s.DEPTime) + add;
    if (dep < arr) {
      add += 2880;
      dep += 2880;
    }
    prev = dep;
    stops.push(s.Station, arr, dep);
  }
  // Flags: X extra train, B bicycles, C wheelchair, N nursing room, D dining, P parcels.
  const flags = [
    ['X', t.ExtraTrain],
    ['B', t.Bike],
    ['C', t.Cripple],
    ['N', t.BreastFeed],
    ['D', t.Dinning],
    ['P', t.Package],
  ]
    .filter(([, v]) => v === 'Y')
    .map(([k]) => k)
    .join('');
  const body = [t.Train, t.CarClass, +t.Line, +t.LineDir, flags, stops] as const;
  return [createHash('sha256').update(JSON.stringify(body)).digest('hex').slice(0, 12), ...body];
}

export const loadPatterns = (): Pattern[] =>
  existsSync(PATTERNS)
    ? readFileSync(PATTERNS, 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l))
    : [];
export const loadDays = (): DayFile[] =>
  readdirSync(`${dir}days`)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(`${dir}days/${f}`, 'utf8')));

export function run(): { days: number; newPatterns: number; newVersions: number } {
  mkdirSync(`${dir}days`, { recursive: true });
  const list = JSON.parse(readFileSync(`${root}raw/timetable-list.json`, 'utf8')) as {
    fetched: string;
    days: { date: string; updated: string }[];
  };
  const patterns = loadPatterns(),
    index = new Map(patterns.map((p, i) => [p[0], i])),
    before = patterns.length;
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(new Date(list.fetched));
  let newVersions = 0,
    failed = 0;
  const problems: string[] = [],
    sizes: number[] = [],
    served = new Set<string>();
  for (const { date, updated } of list.days) {
    const raw = JSON.parse(readFileSync(`${root}raw/timetable/${date}.json`, 'utf8').replace(/^﻿/, ''))
      .TrainInfos as Raw[];
    if (raw.length < 500) {
      problems.push(`${date}: only ${raw.length} trains, not archived`);
      failed++;
      continue;
    } // one bad file must not keep the other days out
    const notes: Record<string, string> = {};
    const trains = raw
      .flatMap((t) => {
        let p: Pattern;
        try {
          p = toPattern(t);
        } catch (e) {
          problems.push(`${date} ${t.Train}: ${(e as Error).message}`);
          return [];
        }
        let i = index.get(p[0]);
        if (i === undefined) {
          i = patterns.push(p) - 1;
          index.set(p[0], i);
        }
        for (let k = 0; k < p[6].length; k += 3) served.add(String(p[6][k]));
        if (t.Note && t.Note !== DEFAULT_NOTE) notes[i] = t.Note;
        return [i];
      })
      .sort((a, b) => a - b);
    if (trains.length < raw.length * 0.98) {
      problems.push(`${date}: ${raw.length - trains.length} trains cannot be read, not archived`);
      failed++;
      continue;
    }
    sizes.push(trains.length);
    const file = `${dir}days/${date}.json`,
      day: DayFile = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { date, versions: [] };
    const last = day.versions.at(-1);
    if (last && JSON.stringify([last.trains, last.notes]) === JSON.stringify([trains, notes])) continue;
    day.versions.push({ seen: today, updated, trains, notes });
    writeFileSync(file, JSON.stringify(day) + '\n');
    newVersions++;
  }
  if (failed > list.days.length / 2) throw new Error(`Most days cannot be used:\n${problems.slice(0, 8).join('\n')}`);
  for (const p of problems.slice(0, 20)) console.warn(`::warning::${p}`);
  noteStations(patterns);
  writeFileSync(PATTERNS, patterns.map((p) => JSON.stringify(p)).join('\n') + '\n');
  writeFileSync(
    `${dir}status.json`,
    JSON.stringify(
      {
        lastFetch: list.fetched,
        published: list.days[0].updated,
        from: list.days.at(-1)!.date,
        to: list.days[0].date,
        patterns: patterns.length,
        // to notice when the next download is suddenly much smaller or larger (check-data.ts)
        usual: sizes.sort((a, b) => a - b)[sizes.length >> 1],
        stations: served.size,
      },
      null,
      1,
    ) + '\n',
  );
  return { days: list.days.length, newPatterns: patterns.length - before, newVersions };
}

/** Stations that opened after the tracks were mapped: kept with the archive, so that every later build can put them on the map. */
function noteStations(patterns: Pattern[]) {
  const net = JSON.parse(readFileSync(`${root}data/rail/network.json`, 'utf8')) as { stations: { c: string }[] },
    had = newStations(),
    known = new Set([...net.stations.map((s) => s.c), ...had.map((s) => s.c)]),
    codes = new Set(patterns.flatMap((p) => p[6].filter((_, i) => i % 3 === 0).map((c) => site(String(c)))));
  const missing = [...codes].filter((c) => !known.has(c));
  if (!missing.length) return;
  const read = <T>(f: string): T[] => {
      try {
        return JSON.parse(readFileSync(`${root}raw/${f}`, 'utf8').replace(/^\uFEFF/, ''));
      } catch {
        return [];
      }
    },
    list = read<{ stationCode: string; stationName: string; stationEName: string; gps: string }>('stations.json'),
    miles = read<{ lineName: string; fkSta: string; staMil: string }>('mileage.json'),
    found: NewStation[] = [];
  for (const c of missing) {
    const s = list.find((x) => x.stationCode === c),
      [lat, lon] = (s?.gps ?? '').split(/[\s,]+/).map(Number);
    if (!s || !(lat > 21 && lat < 26 && lon > 119 && lon < 123)) {
      console.warn(`::warning::station ${c} is in the timetable but TRA's station list has no position for it`);
      continue;
    }
    found.push({
      c,
      n: s.stationName.replaceAll('台', '臺'),
      en: s.stationEName ?? '',
      p: [lon, lat],
      lines: miles.filter((m) => m.fkSta === c).map((m) => [m.lineName, +m.staMil]),
    });
  }
  if (found.length) {
    writeFileSync(FRESH, `${JSON.stringify([...had, ...found], null, 1)}\n`);
    console.log(`new stations: ${found.map((s) => `${s.c} ${s.n}`).join(', ')}`);
  }
}

if (import.meta.main) console.log(run());
