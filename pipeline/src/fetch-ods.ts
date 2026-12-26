// Downloads TRA open data (no API key) into raw/: every published daily timetable, stations and mileage. Fares (171 MB) rarely change and have their own script: build-fares.ts.
import { mkdirSync, writeFileSync } from 'node:fs';

const HOST = 'https://ods.railway.gov.tw',
  RES = `${HOST}/tra-ods-web/ods/download/dataResource`;
const raw = new URL('../../raw/', import.meta.url).pathname;
const FILES = { stations: '0518b833e8964d53bfea3f7691aea0ee', mileage: 'f0906cb8dcee4dfd9eb5f8a9a2bd0f5a' };

async function get(url: string): Promise<string> {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(180_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return (await r.text()).replace(/^﻿/, '');
    } catch (e) {
      if (i === 4) throw new Error(`${url}: ${e}`);
      await new Promise((ok) => setTimeout(ok, 2000 * 2 ** i));
    }
  }
}

mkdirSync(`${raw}timetable`, { recursive: true });
for (const [name, id] of Object.entries(FILES)) {
  const text = await get(`${RES}/${id}`);
  if (!Array.isArray(JSON.parse(text))) throw new Error(`${name}: unexpected format`);
  writeFileSync(`${raw}${name}.json`, text);
}
const list = await get(`${RES}/railway_schedule/JSON/list`);
const days = [...list.matchAll(/<td>([\d-]{10} [\d:]{8})<\/td>\s*<td><a href="([^"]+)">(\d{8})\.json/g)].map(
  ([, updated, href, date]) => ({ date, updated, href }),
);
if (!days.length) throw new Error('Timetable list is empty or its format changed');
let n = 0;
for (const d of days) {
  // one at a time: be gentle to the public server
  const text = await get(HOST + d.href),
    trains = JSON.parse(text).TrainInfos;
  if (!Array.isArray(trains) || !trains.length) throw new Error(`${d.date}: no TrainInfos`);
  writeFileSync(`${raw}timetable/${d.date}.json`, text);
  n += trains.length;
}
writeFileSync(
  `${raw}timetable-list.json`,
  JSON.stringify(
    { fetched: new Date().toISOString(), days: days.map(({ date, updated }) => ({ date, updated })) },
    null,
    1,
  ),
);
console.log(`${days.length} days ${days.at(-1)!.date}-${days[0].date}, ${n} train-days`);
