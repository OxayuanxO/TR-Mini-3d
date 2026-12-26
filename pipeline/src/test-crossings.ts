// Checks the level crossings: that the data hangs together, that nothing stands in the way of a train, a mast or the road, and when they close.
import { readdirSync, readFileSync } from 'node:fs';
import { unpack } from '../../shared/pack.ts';
import {
  beyond,
  BEHIND,
  closed,
  closing,
  CLEAR,
  DROP,
  feet,
  half,
  layout,
  LEAD,
  LEAD_KEPT,
  RISE,
  roadAt,
  roadEnds,
  spans,
  WAIT,
  type Crossing,
  type V2,
} from '../../shared/crossing.ts';
const root = new URL('../../', import.meta.url).pathname,
  read = (f: string) => JSON.parse(readFileSync(root + f, 'utf8'));
let bad = 0;
const ok = (b: boolean, t: string) => {
  if (!b) {
    bad++;
    console.log('✗', t);
  }
};
type P3 = [number, number, number];
interface Station {
  code: string;
  base: V2;
  edges: Record<string, { t: string; x?: [number, number][]; p: P3[] }>;
  over?: number[][];
  platforms: { z: number; p: V2[] }[];
}
const list = (read('data/rail/crossings.json') as { list: Crossing[] }).list,
  stations = readdirSync(`${root}data/rail/stations`).map((f) => unpack(read(`data/rail/stations/${f}`) as Station)),
  M = 111319.49,
  R = Math.PI / 180;
const official = read('data/crossings-official.json') as { monitored: { no: string }[] };

// --- the list
const nos = list.flatMap((c) => (c.no ? [c.no] : []));
ok(new Set(list.map((c) => (c.no ? c.no + c.n : c.p.join()))).size === list.length, '平交道重複'); // the official list itself gives three numbers twice
ok(nos.length >= 368, `有編號的平交道只有 ${nos.length} 處`);
ok(
  nos.every((n) => official.monitored.some((o) => o.no === n)),
  '有編號不在官方清單裡',
);
for (const c of list) {
  const name = `${c.no ?? ''}${c.n || c.p.join()}`;
  ok(
    c.t.length > 0 && c.w >= 1.5 && c.w < 34 && c.t.every(([x, a]) => Number.isFinite(x) && a > 8 && a < 172),
    `${name} 的尺寸不對`,
  );
  ok(Math.abs(c.t[0][0] + c.t.at(-1)![0]) < 0.6, `${name} 沒有置中`);
  const [a, b] = roadEnds(c),
    to = roadAt(c),
    l = layout(c);
  ok(a < l.lo - 10 && b > l.hi + 10, `${name} 的道路太短`);
  ok(
    c.r.every((p, i) => !i || Math.hypot(p[0] - c.r[i - 1][0], p[1] - c.r[i - 1][1]) > 0.01),
    `${name} 的道路有重複的點`,
  );
  for (let s = Math.ceil(a); s < b; s++) {
    const p = to(s, 0),
      q = to(s + 1, 0),
      d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < 0.7 || d > 1.1) {
      ok(false, `${name} 的道路在 ${s} m 處折返`);
      break;
    }
  }
  ok(
    l.stripes.every((q) => [...q.a, ...q.b].every(Number.isFinite)),
    `${name} 的標線有空值`,
  );
  const gates = l.items.filter((q) => q.k === 'machine'),
    masts = l.items.filter((q) => q.k === 'mast');
  if (!c.g) {
    ok(!l.items.length, `${name} 不該有設備`);
    continue;
  }
  ok(gates.length >= 2 || !!c.x, `${name} 的遮斷機少於兩座`);
  ok(masts.length >= 2 || !!c.x, `${name} 的警報機少於兩座`);
  // nothing stands on the road but the stakes and the machines between the lanes, bends included
  for (const q of l.items)
    if (!['stake', 'gate', 'machine'].includes(q.k)) {
      let d = Infinity;
      for (let s = a; s < b; s += 0.5) {
        const p = to(s, 0);
        d = Math.min(d, Math.hypot(p[0] - q.x, p[1] - q.y));
      }
      ok(d > c.w / 2 + 0.15, `${name} 的 ${q.k} 站在路面上，離路中心 ${d.toFixed(1)} m`);
    }
  // arms cover each side of the road, and lie clear of the trains
  for (const s of [1, -1] as const) {
    const mine = gates.filter((q) => q.s === s);
    if (c.x) continue;
    const cover: V2[] = mine.map((q) => {
      const e = q.turn + (q.hand! * Math.PI) / 2,
        y1 = q.y + Math.sin(e) * q.len!;
      ok(beyond(c, q.x + Math.cos(e) * q.len!, y1) > 1.1 && beyond(c, q.x, q.y) > 1.3, `${name} 的遮斷桿碰得到列車`);
      return [Math.min(q.y, y1), Math.max(q.y, y1)];
    });
    cover.sort((p, q) => p[0] - q[0]);
    let y = -c.w / 2 + 0.3,
      gap = 0;
    for (const [p, q] of cover) {
      gap = Math.max(gap, p - y);
      y = Math.max(y, q);
    }
    gap = Math.max(gap, c.w / 2 - 0.3 - y);
    ok(gap < 1.1, `${name} 的遮斷桿之間有 ${gap.toFixed(1)} m 的空隙`);
  }
}
// --- against the tracks, the platforms and the masts of the overhead line, all as the page gets them
const near = new Map<string, number[]>(),
  key = (lon: number, lat: number) => `${Math.floor(lon * 500)},${Math.floor(lat * 500)}`;
list.forEach((c, i) => {
  for (let a = -1; a <= 1; a++)
    for (let b = -1; b <= 1; b++) {
      const k = key(c.p[0] + a / 500, c.p[1] + b / 500);
      (near.get(k) ?? near.set(k, []).get(k)!).push(i);
    }
});
const local = (c: Crossing, [lon, lat]: readonly number[]): V2 => {
  const x = (lon - c.p[0]) * Math.cos(c.p[1] * R) * M,
    y = (lat - c.p[1]) * M,
    a = c.a * R;
  return [x * Math.cos(a) + y * Math.sin(a), y * Math.cos(a) - x * Math.sin(a)];
};
const legs = list.map((c) => layout(c).items.flatMap((q) => feet(q, c.w).map((p) => ({ q, p })))),
  on = list.map(() => new Set<string>()),
  all = list.map(() => 0),
  done = new Set<string>(),
  hit = new Set<string>(),
  posts = new Set<string>();
for (const st of stations) {
  const count = new Map<number, number>();
  for (const [id, e] of Object.entries(st.edges)) {
    for (const [i] of e.x ?? []) {
      on[i].add(id);
      count.set(i, (count.get(i) ?? 0) + 1);
    }
    if (done.has(id) || e.t === 't') continue;
    done.add(id);
    for (let i = 1; i < e.p.length; i++) {
      const a = e.p[i - 1],
        b = e.p[i],
        n = Math.ceil(Math.hypot((b[0] - a[0]) * 101000, (b[1] - a[1]) * M) / 90) || 1,
        seen = new Set<number>();
      for (let k = 0; k <= n; k++)
        for (const j of near.get(key(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n)) ?? [])
          seen.add(j);
      for (const j of seen) {
        const p = local(list[j], a),
          q = local(list[j], b),
          l2 = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 || 1;
        for (const f of legs[j]) {
          const t = Math.max(0, Math.min(1, ((f.p[0] - p[0]) * (q[0] - p[0]) + (f.p[1] - p[1]) * (q[1] - p[1])) / l2)),
            d = Math.hypot(f.p[0] - p[0] - (q[0] - p[0]) * t, f.p[1] - p[1] - (q[1] - p[1]) * t);
          if (d < 1.5) hit.add(`${list[j].n} 的 ${f.q.k} 離軌道只有 ${d.toFixed(1)} m`);
        }
      }
    }
  }
  for (const [i, n] of count) all[i] = Math.max(all[i], n);
  for (const r of st.over ?? []) {
    const p = [st.base[0] + (r[0] as number) / 1e7, st.base[1] + (r[1] as number) / 1e7],
      turn = ((r[2] as number) / 100) * R;
    for (const j of near.get(key(p[0], p[1])) ?? []) {
      const c = list[j],
        ls = r[5] as unknown as number[];
      for (let k = 0; k < ls.length; k += 6) {
        const y = ls[k] / 100,
          q = local(c, [p[0] + (Math.cos(turn) * y) / (Math.cos(p[1] * R) * M), p[1] + (Math.sin(turn) * y) / M]);
        if (Math.abs(q[1]) < c.w / 2 + 0.6 && beyond(c, q[0], q[1]) < 9) posts.add(`${c.n} 的路上有電桿`);
      }
    }
  }
}
list.forEach((c, i) => {
  ok(on[i].size === c.t.length, `${c.n || i} 有 ${c.t.length} 股道，但站檔裡有 ${on[i].size} 股`);
  ok(all[i] === c.t.length, `${c.n || i} 沒有任何一站載入它全部的軌道`);
});
for (const t of [...hit, ...posts]) ok(false, t);
// --- when they close
for (const lead of [LEAD, LEAD_KEPT]) {
  const off = lead + 9,
    at = (t: number) => closing(t, 0, off);
  ok(lead >= 30, '警報早於列車不到 30 秒');
  ok(!at(-0.1).lamp && at(0.1).lamp && at(WAIT - 0.1).entry === 0, '警報一響桿子就動');
  ok(at(lead - 5).entry === 1 && at(lead - 5).exit === 1, '列車到時桿子還沒放好');
  ok(
    at(off).entry === 1 && at(off + CLEAR + RISE + 0.1).entry === 0 && !at(off + CLEAR + 0.1).lamp,
    '列車過後沒有開放',
  );
  ok(WAIT + DROP + BEHIND < lead - 10, '桿子放下得太晚');
  let was = at(0).entry;
  for (let t = 0; t < off + 12; t += 0.1) {
    const v = at(t).entry;
    if (Math.abs(v - was) > 0.1 / Math.min(DROP, RISE) + 1e-6) {
      ok(false, '桿子跳動');
      break;
    }
    was = v;
  }
}
{
  let least = 1;
  for (let t = 25; t < 80; t += 0.5)
    least = Math.min(
      least,
      closed([
        { on: -t, off: 40 - t },
        { on: 30 - t, off: 90 - t },
      ]).entry,
    );
  ok(least === 1, '後車已觸發警報，前車過後桿子卻升起');
  ok(
    closed([
      { on: -60, off: -20 },
      { on: 5, off: 40 },
    ]).entry === 0 && !closed([]).lamp,
    '沒有列車時平交道沒有開放',
  );
}
{
  // what the page of a crossing counts down to is what the arms do: over a mixed hour, each stretch starts and ends when they start to move
  const day = [
      { on: 300, off: 344 },
      { on: 100, off: 144 },
      { on: 120, off: 190 },
      { on: 190.5, off: 230 },
      { on: 232, off: 260 },
    ],
    list = spans(day);
  ok(
    list.map((s) => `${s.on}-${s.off}-${s.by.length}`).join() === '100-230-3,232-260-1,300-344-1',
    '接連的列車沒有正確合併',
  );
  for (const s of list) {
    const at = (t: number) => closed(day.map((q) => ({ on: q.on - t, off: q.off - t })));
    ok(!(at(s.on - 0.2).lamp && s !== list[1]) && at(s.on + 0.1).lamp, '警報和倒數不一致');
    ok(
      at(s.on + WAIT + 0.5).entry > 0 && at(s.off).entry === 1 && at(s.off + CLEAR + 0.5).entry < 1,
      '遮斷桿和倒數不一致',
    );
  }
}
ok(closing(5, -Infinity, 10).entry === 1, '停在平交道上的列車沒有讓桿子放下');
ok(
  list.every((c) => half(c) > c.w / 2),
  '列車佔用平交道的長度不對',
);
console.log(
  bad
    ? `平交道檢查：${bad} 個問題`
    : `平交道檢查通過：${list.length} 處（有編號 ${nos.length}、有遮斷設備 ${list.filter((c) => c.g).length}），設備 ${legs.reduce((t, l) => t + new Set(l.map((x) => x.q)).size, 0)} 件都不碰軌道，路上沒有電桿`,
);
process.exit(bad ? 1 : 0);
