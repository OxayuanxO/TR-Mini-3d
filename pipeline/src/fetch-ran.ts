// How the trains of past days really ran, from TDX's own history of the board, for going back in time: data/ran/YYYYMMDD.json. This costs points,
// and those of the month belong to the live data first: only as many days are asked for as the calendar leaves room for, several in one call, and
// none that the site's own service has taken down itself. Without a key, or when anything fails, nothing changes: the timetable stands in.
//   npm run ran                  what the points allow
//   npm run ran -- 20261224 …    these days, whatever they cost
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { HISTORY, HUB, URLS } from '../../shared/config.ts';
import { boards, type Ran } from '../../shared/ran.ts';
import { dayNow, monthNow } from '../../shared/tdx.ts';
import { readDelays, toRan } from './ran.ts';

const dir = new URL('../../data/ran/', import.meta.url).pathname,
  agent = { 'user-agent': 'tw-rail-map/2.0' };
export interface Spent {
  month: string;
  points: number;
}
/** Points one call for so many days costs, as counted by TDX in December 2026. */
export const price = (days: number) => HISTORY.call + HISTORY.day * days;
/** How many of the `missing` days may be asked for today: the month's points are used evenly, `live` by the site's service and `spent` on past days together. */
export function affordable(missing: number, live: number, spent: number, day: string): number {
  const [y, m, d] = day.split('-').map(Number),
    share = d / new Date(Date.UTC(y, m, 0)).getUTCDate(),
    room = Math.min(HUB.points * HUB.brake.most * share - live, HUB.points * HISTORY.most) - spent;
  let n = 0;
  while (n < Math.min(missing, HISTORY.atOnce) && price(n + 1) <= room) n++;
  // a call for one day alone is dear: it waits until some are missing
  return n >= HISTORY.together ? n : 0;
}
/** How many days ago the newest day was that TDX may be expected to have, `now` in ms. */
export const newest = (now: number) => (new Date(now + 288e5).getUTCHours() < HISTORY.ready ? 2 : 1);
/** The part of the day's running hours for which there is a board. */
export function covered(ran: Pick<Ran, 'hours' | 'full'>): number {
  if (ran.full) return 1;
  const at = Object.values(ran.hours)
    .flatMap((h) => boards(h[''] ?? ''))
    .sort((a, b) => a - b);
  let sum = 0;
  for (let t = 5.5 * 3600; t < 23.5 * 3600; t += 600) if (at.some((x) => Math.abs(x - t) < 900)) sum++;
  return sum / 108;
}
if (import.meta.main) {
  mkdirSync(dir, { recursive: true });
  const id = process.env.TDX_CLIENT_ID?.trim(),
    secret = process.env.TDX_CLIENT_SECRET?.trim(),
    ago = (n: number) => dayNow(Date.now() - n * 864e5),
    file = (d: string) => `${dir}${d.replaceAll('-', '')}.json`;
  for (const f of readdirSync(dir))
    if (/^\d{8}\.json$/.test(f) && f.slice(0, 8) < ago(HISTORY.keep).replaceAll('-', '')) rmSync(dir + f);
  const month = monthNow(),
    old = existsSync(`${dir}spent.json`) ? (JSON.parse(readFileSync(`${dir}spent.json`, 'utf8')) as Spent) : null,
    spent = old?.month === month ? old.points : 0;
  let want = process.argv.slice(2).map((d) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`);
  if (!want.length && process.env.SITE) {
    const ask = async (path: string) => {
      const r = await fetch(`${process.env.SITE}/api/${path}`, { headers: agent, signal: AbortSignal.timeout(20_000) });
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      return r.json();
    };
    try {
      const { points } = (await ask('health')) as { points: { used: number } },
        missing: string[] = [];
      for (let n = newest(Date.now()); n <= HISTORY.back; n++) {
        const d = ago(n);
        if (!existsSync(file(d)) && covered((await ask(`day/${d.replaceAll('-', '')}`)) as Ran) < HISTORY.enough)
          missing.push(d);
      }
      const n = affordable(missing.length, points.used, spent, dayNow());
      console.log(`缺 ${missing.length} 天，本月已用 ${(points.used + spent).toFixed(2)} 點，這次取 ${n} 天`);
      want = missing.slice(0, n);
    } catch (e) {
      console.log(`問不到網站的用量，這次不取：${String((e as Error).message).slice(0, 100)}`);
    }
  }
  want.sort();
  if (want.length && !(id && secret)) console.log('沒有 TDX 金鑰，不取過去的紀錄');
  else if (want.length) {
    const login = await fetch(`${URLS.tdx}/auth/realms/TDXConnect/protocol/openid-connect/token`, {
        method: 'POST',
        headers: { ...agent, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id!, client_secret: secret! }),
      }),
      { access_token } = (await login.json()) as { access_token?: string };
    let cost = spent;
    // days in a row are one call
    for (let i = 0, n = 1; i < want.length; i += n, n = 1) {
      while (i + n < want.length && Date.parse(want[i + n]) - Date.parse(want[i + n - 1]) === 864e5) n++;
      const [from, to] = [want[i], want[i + n - 1]],
        r = await fetch(
          `${URLS.tdx}/api/historical/v2/Historical/Rail/TRA/LiveTrainDelay?Dates=${from === to ? from : `${from}~${to}`}&%24format=CSV`,
          { headers: { ...agent, authorization: `Bearer ${access_token}` } },
        );
      if (!r.ok) {
        console.log(`TDX 回應 ${r.status}，${from} 起的 ${n} 天這次沒有取得`);
        continue;
      }
      const got = readDelays(await r.text());
      cost += price(n);
      writeFileSync(`${dir}spent.json`, `${JSON.stringify({ month, points: +cost.toFixed(3) })}\n`);
      for (const d of want.slice(i, i + n)) {
        const day = d.replaceAll('-', ''),
          rows = got.get(day) ?? [];
        if (rows.length < HISTORY.rows) console.log(`${day} 只有 ${rows.length} 筆，不存`);
        else {
          writeFileSync(file(d), JSON.stringify(toRan(day, rows)));
          console.log(`${day} 存好，${rows.length} 筆`);
        }
      }
    }
  }
}
