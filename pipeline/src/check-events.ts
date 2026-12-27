// Spot check: 20 random overtakes and meets, looked up again in the untouched government files (not in our archive).
import { readFileSync } from 'node:fs';
import { loadDays } from './archive.ts';
import { net, planOf, trainsOf } from './plan.ts';
import { applyPlan } from '../../shared/model/dispatch.ts';
import { events } from '../../shared/model/events.ts';
import { hms } from '../../shared/model/engine.ts';
const date = process.argv[2] ?? '20261214',
  v = loadDays()
    .find((d) => d.date === date)!
    .versions.at(-1)!,
  trains = applyPlan(trainsOf(v), planOf(v)),
  list = events(net, trains),
  nm = (c: string) => net.stations.get(c)!.n;
const raw = JSON.parse(
  readFileSync(new URL(`../../raw/timetable/${date}.json`, import.meta.url), 'utf8').replace(/^﻿/, ''),
) as {
  TrainInfos: { Train: string; TimeInfos: { Station: string; Order: string; ARRTime: string; DEPTime: string }[] }[];
};
const by = new Map(raw.TrainInfos.map((t) => [t.Train, [...t.TimeInfos].sort((a, b) => +a.Order - +b.Order)]));
console.log(date, {
  overtakes: list.filter((e) => e.kind === 'overtake').length,
  meets: list.filter((e) => e.kind === 'meet').length,
  bothOfficial: list.filter((e) => e.sure).length,
  operationalStops: list.filter((e) => e.hold).length,
});
let seed = Number(process.argv[3] ?? 20261212);
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const sec = (t: string, after: number) => {
  const [h, m, s] = t.split(':').map(Number);
  let x = h * 3600 + m * 60 + (s || 0);
  while (x < after - 43200) x += 86400;
  return x;
};
const official = list.filter((e) => !e.hold);
let bad = 0;
for (let n = 0; n < 20; n++) {
  const e = official[Math.floor(rnd() * official.length)],
    p = trains[e.wait],
    q = trains[e.go],
    why: string[] = [];
  const P = by.get(p.no)!,
    Q = by.get(q.no)!,
    c = e.c,
    ps = P.find((s) => s.Station === c),
    qs = Q.find((s) => s.Station === c);
  const arr = ps && sec(ps.ARRTime, e.t),
    dep = ps && sec(ps.DEPTime, e.t);
  if (!ps || arr === undefined || dep === undefined) why.push('待避車在官方時刻表沒有停這站');
  else {
    if (dep - arr !== e.secs) why.push(`停留 ${(dep - arr) / 60} 分，不是 ${e.secs / 60} 分`);
    if (qs) {
      const a = sec(qs.ARRTime, e.t);
      if (a !== e.t || a < arr || a > dep) why.push(`對方官方到站 ${qs.ARRTime}`);
    } else {
      // passes: its official stops before and after must leave room for the estimate
      const i = q.calls.findIndex((k) => k.c === c);
      let a = i,
        b = i;
      while (q.calls[a].pass) a--;
      while (q.calls[b].pass) b++;
      const before = Q.find((s) => s.Station === q.calls[a].c),
        later = Q.find((s) => s.Station === q.calls[b].c);
      if (
        !before ||
        !later ||
        sec(before.DEPTime, e.t) >= dep ||
        sec(later.ARRTime, e.t) <= arr ||
        e.t < arr ||
        e.t > dep
      )
        why.push('通過時刻不在官方停靠時刻之間');
      if (e.kind === 'overtake') {
        // order must really flip between common official stops, if there are any
        const common = P.filter((s) => Q.some((z) => z.Station === s.Station)),
          idx = P.indexOf(ps),
          x = common.filter((s) => P.indexOf(s) < idx).at(-1),
          y = common.find((s) => P.indexOf(s) > idx);
        const at = (l: typeof P, s: string) => sec(l.find((z) => z.Station === s)!.DEPTime, e.t);
        if (y && at(Q, y.Station) > at(P, y.Station)) why.push(`下一個共同停站 ${nm(y.Station)} 仍是慢車先到`);
        void x;
      }
    }
  }
  if (why.length) bad++;
  console.log(
    `${why.length ? '✗' : '✓'} ${nm(c)} ${hms(e.t, true)} ${p.no} 讓 ${q.no}${e.kind === 'meet' ? '（交會）' : ''} 停 ${e.secs / 60} 分 ${e.sure ? '官方' : '通過為推估'} ${why.join('；')}`,
  );
}
if (bad) process.exitCode = 1;
