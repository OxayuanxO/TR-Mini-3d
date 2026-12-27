// Final completeness of every station, after the track network has been built. Runs at the end of build-network.ts.
// A platform number is filled in only when one platform lacks it and exactly one number fits: 139 of 143 fully numbered stations count 1, 2, 3… without gaps.
import { readFileSync, writeFileSync } from 'node:fs';
import { loadPatterns } from './archive.ts';
import { fitUse, type Tables } from './use.ts';
import type { Network } from '../../shared/model/engine.ts';
import type { Yard } from '../../shared/model/yard.ts';
const root = new URL('../../', import.meta.url).pathname,
  read = (f: string) => JSON.parse(readFileSync(root + f, 'utf8'));
interface Row {
  code: string;
  name: string;
  level: string;
  underground: boolean;
  terminal: boolean;
  tracks: number;
  platformTracks: number;
  switches: number;
  inferredSwitches: number;
  overtakesPerDay: number;
  issues: string[];
  notes: string[];
}
interface File {
  level: string;
  issues: string[];
  axis: [number, number];
  base: [number, number];
  tracks: { id: number; plats: [number, number][] }[];
  platforms: { ref: string | null; est?: true; scrap?: true; src: string; len: number; p: [number, number][] }[];
  in: Record<string, Record<string, unknown>>;
  out: Record<string, Record<string, unknown>>;
}
const audit = read('data/station-audit.json') as { sources: { osm: string; timetable: string }; stations: Row[] },
  net = read('data/rail/network.json') as { stations: { c: string; level: string }[] },
  yard = read('data/rail/yard.json') as Record<string, Yard & { t: string[][] }>,
  crossings = read('data/inferred-crossovers.json') as { station: string }[];
// Then the published tables of what each platform is for: they give numbers where the map has none, sides (A, B) everywhere, and the tracks trains of each kind use.
const known = fitUse(
    net as unknown as Network,
    yard,
    loadPatterns(),
    (read('data/platform-use.json') as { stations: Tables }).stations,
  ),
  against: string[] = [];
const done = new Map<string, { level: string; issues: string[]; notes: string[]; refs: string[] }>();
for (const s of net.stations) {
  const path = `data/rail/stations/${s.c}.json`,
    f = read(path) as File,
    row = audit.stations.find((r) => r.code === s.c)!,
    tracksOf = (i: number) => f.tracks.filter((t) => t.plats.some(([n]) => n === i)).map((t) => t.id);
  const across = (p: File['platforms'][number]) => {
    const k = Math.cos((f.base[1] * Math.PI) / 180);
    return (
      p.p.reduce((t, q) => t - f.axis[1] * (q[0] - f.base[0]) * k + f.axis[0] * (q[1] - f.base[1]), 0) / p.p.length
    );
  };
  const real = f.platforms.map((p, i) => ({ p, i, on: tracksOf(i) })).filter((x) => x.p.src !== 'synthetic');
  // scraps of platform shorter than three cars beside a track that a proper platform already serves
  const whole = real.filter(
      (x) => x.p.len >= 60 || !x.on.every((t) => real.some((o) => o !== x && o.p.len >= 60 && o.on.includes(t))),
    ),
    bare = whole.filter((x) => !x.p.ref),
    notes = [...row.notes];
  for (const x of real) if (!whole.includes(x) && !x.p.ref) x.p.scrap = true;
  if (bare.length === 1 && whole.length > 1) {
    const known = whole.filter((x) => x.p.ref).map((x) => Number(x.p.ref)),
      missing = Array.from({ length: whole.length }, (_, i) => i + 1).filter((n) => !known.includes(n));
    if (
      known.every((n) => Number.isInteger(n) && n <= whole.length) &&
      new Set(known).size === known.length &&
      missing.length === 1
    ) {
      const order = [...whole]
          .sort((a, b) => across(a.p) - across(b.p))
          .map((x) => (x === bare[0] ? missing[0] : Number(x.p.ref))),
        step = order.slice(1).map((n, i) => Math.sign(n - order[i]));
      if (new Set(step).size === 1) {
        bare[0].p.ref = String(missing[0]);
        bare[0].p.est = true;
        notes.push(`第 ${missing[0]} 月台編號為推估`);
        yard[s.c].t.forEach((t, k) => {
          if (bare[0].on.includes(k)) {
            const at = f.tracks[k].plats.findIndex(([n]) => n === bare[0].i);
            t[at + 1] = String(missing[0]);
          }
        });
      }
    }
  }
  const told = known.get(s.c);
  if (told) {
    for (const x of whole) {
      const n = new Set(x.on.flatMap((k) => told.names.get(k) ?? []).map((l) => l.replace(/\D/g, '')));
      if (
        n.size !== 1 ||
        (x.p.ref && !told.against) ||
        (!told.against && whole.some((o) => o !== x && o.p.ref === [...n][0]))
      )
        continue;
      const [no] = n;
      if (x.p.ref !== no) {
        if (x.p.ref) notes.push(`圖資寫第 ${x.p.ref} 月台，公開的月台配置表是第 ${no} 月台`);
        else notes.push(`第 ${no} 月台編號依公開的月台配置表`);
        x.p.ref = no;
        x.p.est = true;
      }
    }
    if (told.against) against.push(row.name);
    for (const [k, l] of told.names) yard[s.c].t[k] = [yard[s.c].t[k][0], ...l];
    yard[s.c].u = told.use;
  }
  // "2A、2B" is one platform with two sides: which track has which side is only known from a table
  const one = (r: string) => r.replace(/^(\d+)A[、,]\s*\1B$/, '$1');
  for (const x of f.platforms) if (x.ref) x.ref = one(x.ref);
  yard[s.c].t.forEach((t, k) => {
    yard[s.c].t[k] = [t[0], ...new Set(t.slice(1).map(one))] as typeof t;
  });
  // the first pass looks for platforms close to the official coordinates; the network build may still have found them a little further on
  const found = real.length > 0 && row.level === '示意' && row.issues.every((i) => i === '無月台圖資'),
    first = found ? '部分' : row.level;
  const issues = row.issues.filter((i) => !/^月台缺編號|無法不折返進出$/.test(i) && !(found && i === '無月台圖資')),
    left = whole.filter((x) => !x.p.ref).length;
  if (left && whole.length > 1) issues.push(`月台缺編號 ${left}/${whole.length}`);
  else if (left) notes.push('只有一座月台，圖資沒有編號');
  const has = (w: 'in' | 'out', k: number) => Object.values(f[w]).some((t) => t[k]),
    stuck = f.tracks.filter(
      (t) => t.plats.length && real.some((x) => x.on.includes(t.id)) && !(has('in', t.id) && has('out', t.id)),
    ).length;
  if (stuck && first !== '示意') issues.push(`${stuck} 股只能單向進出`);
  const extra = crossings.filter((x) => x.station === s.c).length;
  if (extra) notes.push(`推估渡線 ${extra}`);
  const level = first === '未停靠' || first === '示意' ? first : issues.length ? '部分' : '完整';
  Object.assign(f, { level, issues });
  s.level = level;
  done.set(s.c, { level, issues, notes, refs: whole.map((x) => (x.p.est ? `${x.p.ref}（推估）` : (x.p.ref ?? '?'))) });
  writeFileSync(root + path, JSON.stringify(f));
}
writeFileSync(`${root}data/rail/network.json`, JSON.stringify(net));
writeFileSync(`${root}data/rail/yard.json`, JSON.stringify(yard));
const ORDER = ['完整', '部分', '示意', '未停靠'],
  list = audit.stations.filter((r) => done.has(r.code)).sort((a, b) => a.code.localeCompare(b.code));
writeFileSync(
  `${root}docs/stations.md`,
  `# 各站股道完整度

由 [grade.ts](../pipeline/src/grade.ts) 產生，請勿手改。軌道資料 © OpenStreetMap contributors（ODbL）；${audit.sources.timetable}。

${ORDER.map((l) => `${l} ${[...done.values()].filter((r) => r.level === l).length} 站`).join('、')}

- **完整**：有月台、編號、道岔，每條靠月台的股道都能順向進出。只有一座月台的站不要求編號。
- **部分**：可以使用，但有「缺漏」欄列出的缺口。**示意**：圖資沒有月台，或股道少於實際需要，畫面上的月台是示意。
- 月台欄為 OpenStreetMap 上的編號，\`?\` 表示沒有編號；缺的編號依各站公開的月台配置表（中文維基百科）對照股道順序與列車方向補上，或只剩一個號碼可填時補上，都標「推估」。
- 推估渡線：圖資沒有，但官方時刻證明必須存在的渡線。待避為每日中位數，含推估的通過時刻。

| 代碼 | 站名 | 完整度 | 股道（靠月台） | 月台 | 每日待避 | 缺漏 | 備註 |
|---|---|---|---|---|---|---|---|
${list
  .map((r) => {
    const d = done.get(r.code)!;
    return `| ${r.code} | ${r.name}${r.underground ? '（地下）' : ''} | ${d.level} | ${r.tracks}（${r.platformTracks}） | ${d.refs.join(' / ') || '無'} | ${r.overtakesPerDay || ''} | ${d.issues.join('；')} | ${d.notes.join('；')} |`;
  })
  .join('\n')}
`,
);
console.log('grades:', ORDER.map((l) => `${l} ${[...done.values()].filter((r) => r.level === l).length}`).join('、'));
console.log(`platform tables: ${known.size} stations; numbered the other way on the map: ${against.join(' ')}`);
console.log(
  '部分:',
  list
    .filter((r) => done.get(r.code)!.level === '部分')
    .map((r) => `${r.name}(${done.get(r.code)!.issues.join('、')})`)
    .join(' '),
);
