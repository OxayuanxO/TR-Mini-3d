// Downloads TRA open data (no API key) into raw/: every published daily timetable, stations and mileage. Fares (171 MB) rarely change and have their own script: build-fares.ts.
import { mkdirSync, writeFileSync } from 'node:fs';
import { OPEN_FILES } from '../../shared/config.ts';
import { openData } from './open-data.ts';

const raw = new URL('../../raw/', import.meta.url).pathname,
  { stations, mileage } = OPEN_FILES;
const get = async (path: string) => (await openData(path)).toString('utf8').replace(/^\ufeff/, '');

mkdirSync(`${raw}timetable`, { recursive: true });
for (const [name, id] of Object.entries({ stations, mileage })) {
  const text = await get(`/${id}`),
    rows = JSON.parse(text);
  if (!Array.isArray(rows) || rows.length < 200) throw new Error(`${name}: unexpected format`);
  writeFileSync(`${raw}${name}.json`, text);
}
const list = await get('/railway_schedule/JSON/list');
const days = [...list.matchAll(/<td>([\d-]{10} [\d:]{8})<\/td>\s*<td><a href="([^"]+)">(\d{8})\.json/g)].map(
  ([, updated, href, date]) => ({ date, updated, href }),
);
if (!days.length) throw new Error('Timetable list is empty or its format changed');
let n = 0;
for (const d of days) {
  // one at a time: be gentle to the public server
  const text = await get(d.href),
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
