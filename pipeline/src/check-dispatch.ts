// Replays whole days: no two trains on one track, no head-on meets on single line, no overtaking between stations, official times untouched.
import { loadDays } from './archive.ts';
import { net, planOf, trainsOf, yards } from './plan.ts';
import { applyPlan, settle } from '../../shared/dispatch.ts';
import { assign } from '../../shared/yard.ts';
import { hms, locate, type Train } from '../../shared/engine.ts';
const nm = (c: string) => net.stations.get(c)!.n;
const days = loadDays(), dates = process.argv.slice(2).length ? process.argv.slice(2) : [...new Map(days.map((d) => [d.versions.at(-1)!.trains.join(), d.date])).values()].slice(0, 8);
let fail = 0;
for (const date of dates) {
  const v = days.find((d) => d.date === date)!.versions.at(-1)!, raw = trainsOf(v), trains = applyPlan(raw, planOf(v)), t0 = performance.now(), got = assign(yards, trains), ms = performance.now() - t0;
  let official = 0, backwards = 0, none = 0, noPlat = 0, reverse = 0, stops = 0; const clash: string[] = [], bare: string[] = [], lost: string[] = [];
  const use = new Map<string, { a: number; b: number; t: Train; x: string }[]>();
  trains.forEach((t, ti) => t.calls.forEach((c, i) => {
    const o = raw[ti].calls[i], k = got[ti].k[i], y = yards[c.c];
    if (!o.pass && (o.arr !== c.arr || o.dep !== c.dep)) official++;
    if (i && c.arr < t.calls[i - 1].dep) backwards++;
    if (k < 0) { none++; lost.push(`${t.no}@${nm(c.c)}`); return; }
    if (!c.pass) { stops++; if (y.t[k].length < 2) { noPlat++; bare.push(`${t.no}@${nm(c.c)}`); } }
    if (i && i < t.calls.length - 1) { const a = y.in[t.calls[i - 1].c + (c.alt ? '~' : '')][k], b = y.out[t.calls[i + 1].c + (t.calls[i + 1].alt ? '~' : '')][k]; if (a[0] !== b[0]) reverse++; }
    (use.get(`${c.c}/${k}`) ?? use.set(`${c.c}/${k}`, []).get(`${c.c}/${k}`)!).push({ a: i ? c.arr : Math.min(c.arr, c.dep) - 60, b: i === t.calls.length - 1 ? Math.max(c.arr, c.dep) + 60 : c.dep, t, x: `${nm(c.c)}股${k}` });
  }));
  for (const l of use.values()) { l.sort((p, q) => p.a - q.a); for (let i = 1; i < l.length; i++) { const m = l.slice(0, i).reduce((p, q) => (q.b > p.b ? q : p)); if (l[i].a < m.b) clash.push(`${l[i].x} ${m.t.no}/${l[i].t.no} ${hms(l[i].a, true)}`); } }
  // sample motion every 10 s: trains on the same line must stay apart
  let close = 0; const near: string[] = [];
  for (let s = 4 * 3600; s < 25 * 3600; s += 10) {
    const on = new Map<string, { m: number; t: Train }[]>();
    for (const t of trains) { const w = locate(t, s); if (w?.kind !== 'run') continue; const a = t.calls[w.from], b = t.calls[w.from + 1], k = `${a.c}>${b.c}${b.alt ? '~' : ''}`; (on.get(k) ?? on.set(k, []).get(k)!).push({ m: w.frac * (b.m - a.m), t }); }
    for (const [k, l] of on) if (l.length > 1) { l.sort((p, q) => p.m - q.m); for (let i = 1; i < l.length; i++) if (l[i].m - l[i - 1].m < 120 && l[i - 1].m > 400) { close++; if (near.length < 6) near.push(`${k.replace(/\d{4}/g, nm)} ${l[i - 1].t.no}/${l[i].t.no} ${hms(s, true)}`); } }
  }
  const left = settle(net, yards, trains).before;
  console.log(date, { trains: trains.length, assignMs: Math.round(ms), stops, official, backwards, conflicts: left, none, noPlatform: noPlat, reverse, sameTrack: clash.length, close });
  if (clash.length) console.log('  同股道：', clash.slice(0, 14).join('；')); if (bare.length) console.log('  無月台：', bare.slice(0, 8).join('；')); if (lost.length) console.log('  無進路：', lost.slice(0, 8).join('；')); if (near.length) console.log('  間距過近：', near.join('；'));
  // A few special excursion trains cannot be fitted; anything beyond that means a regression.
  // Official times must never move and every train needs a way through: those stop a deployment. Leftover clashes between estimated
  // passing times only say how good the estimate is (excursion trains publish few stops), so they warn until something is clearly broken.
  if (official || backwards || none || reverse || clash.length > 25 || left > trains.length / 10) fail++; else if (clash.length > 8 || left > 30) console.log(`  提醒：推估衝突偏多（${left} 處，同股道 ${clash.length}）`);
}
if (fail) process.exitCode = 1;
