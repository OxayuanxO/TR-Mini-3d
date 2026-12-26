// What the platforms of each station are used for, as published: the platform tables of the stations' articles in the Chinese Wikipedia, read in a few batches.
// Only the facts are kept (number, side, where its trains go, whether they wait, start or end there). use.ts then finds the track each line of a table speaks of.
import { readFileSync, writeFileSync } from 'node:fs';
import type { Network } from '../../shared/model/engine.ts';
import type { Table, Tables } from './use.ts';
const root = new URL('../../', import.meta.url).pathname,
  read = (f: string) => JSON.parse(readFileSync(root + f, 'utf8')),
  net = read('data/rail/network.json') as Network,
  file = `${root}data/platform-use.json`;
const norm = (s: string) =>
    s
      .replace(/台/g, '臺')
      .replace(/\s*[(（].*?[)）]/g, '')
      .replace(/車站$|站$/, '')
      .trim(),
  code = new Map(net.stations.map((s) => [norm(s.n), s.c]));

async function pages(): Promise<Map<string, { title: string; text: string }>> {
  const out = new Map<string, { title: string; text: string }>();
  for (const title of [(n: string) => `${n.replace(/^台/, '臺')}車站`, (n: string) => `${n}車站 (台灣)`]) {
    const left = net.stations.filter((s) => !out.has(s.c));
    for (let i = 0; i < left.length; i += 40) {
      const part = left.slice(i, i + 40),
        u = new URL('https://zh.wikipedia.org/w/api.php');
      for (const [k, v] of Object.entries({
        action: 'query',
        prop: 'revisions',
        rvprop: 'content',
        rvslots: 'main',
        redirects: '1',
        format: 'json',
        formatversion: '2',
        titles: part.map((s) => title(s.n)).join('|'),
      }))
        u.searchParams.set(k, v);
      const r = await fetch(u, {
        headers: { 'user-agent': 'railway-data-build/1.0' },
        signal: AbortSignal.timeout(30_000),
      });
      if (!r.ok) throw new Error(`Wikipedia answered ${r.status}`);
      const q = (
          (await r.json()) as {
            query: {
              normalized?: { from: string; to: string }[];
              redirects?: { from: string; to: string }[];
              pages: { title: string; revisions?: { slots: { main: { content: string } } }[] }[];
            };
          }
        ).query,
        to = new Map([...(q.normalized ?? []), ...(q.redirects ?? [])].map((x) => [x.from, x.to]));
      for (const s of part) {
        let t = title(s.n);
        for (let k = 0; k < 4 && to.has(t); k++) t = to.get(t)!;
        const text = q.pages.find((p) => p.title === t)?.revisions?.[0]?.slots.main.content;
        if (text && /[臺台]鐵|[臺台]灣鐵路/.test(text)) out.set(s.c, { title: t, text });
      }
      await new Promise((ok) => setTimeout(ok, 1000));
    }
  }
  return out;
}
/** Splits at a mark that is not inside [[ ]] or {{ }}. */
const cut = (s: string, mark: string) => {
  const out = [''];
  let d = 0;
  for (let i = 0; i < s.length; i++) {
    const two = s.slice(i, i + 2);
    if (two === '[[' || two === '{{') {
      d++;
      out[out.length - 1] += two;
      i++;
    } else if (two === ']]' || two === '}}') {
      d--;
      out[out.length - 1] += two;
      i++;
    } else if (!d && s.startsWith(mark, i)) {
      out.push('');
      i += mark.length - 1;
    } else out[out.length - 1] += s[i];
  }
  return out;
};
/** The cells of a wiki table, with those that span several rows repeated in each. */
function grid(table: string): string[][] {
  const out: string[][] = [],
    hang: { v: string; n: number }[] = [];
  for (const raw of table.split(/\n\|-[^\n]*/)) {
    const cells: string[] = [];
    for (const line of raw.split('\n')) {
      if (/^\{\||^\|\}|^\|\+/.test(line)) continue;
      if (/^[|!]/.test(line)) cells.push(...cut(line.slice(1), line[0] === '!' ? '!!' : '||'));
      else if (cells.length) cells[cells.length - 1] += `\n${line}`;
    }
    if (!cells.length) continue;
    const row: string[] = [];
    let col = 0;
    const put = () => {
      while (hang[col]?.n > 0) {
        row[col] = hang[col].v;
        hang[col].n--;
        col++;
      }
    };
    for (const c of cells) {
      put();
      const parts = cut(c, '|'),
        attr = parts.length > 1 ? parts[0] : '',
        v = parts.length > 1 ? parts.slice(1).join('|') : c,
        span = (w: string) => +(new RegExp(`${w}span\\s*=\\s*"?(\\d+)`).exec(attr)?.[1] ?? 1),
        down = span('row');
      for (let k = span('col'); k > 0; k--) {
        row[col] = v;
        if (down > 1) hang[col] = { v, n: down - 1 };
        col++;
      }
    }
    put();
    out.push(row);
  }
  return out;
}
const clean = (s: string) =>
  s
    .replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>|<!--[\s\S]*?-->/g, '')
    .replace(/'''?/g, '')
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<[^>]+>/g, '');
/** Stations named after 往 (towards). */
const bound = (s: string) => [
  ...new Set(
    s.split('\n').flatMap((x) =>
      [...x.matchAll(/往\s*([^往]*)/g)].flatMap((m) =>
        m[1]
          .replace(
            /\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g,
            (_, a: string, b?: string) => ` ${/站/.test(a) ? a : (b ?? a)} `,
          )
          .split(/[、，,／/\s]|方向/)
          .flatMap((w) => code.get(norm(w)) ?? []),
      ),
    ),
  ),
];
export function tablesOf(text: string): Table[] {
  const out: Table[] = [],
    heading = (at: number, far: number, kind: RegExp) =>
      text
        .slice(Math.max(0, at - far), at)
        .split('\n')
        .filter((l) => kind.test(l))
        .at(-1) ?? '';
  for (const m of text.matchAll(/\n\{\|[\s\S]*?\n\|\}/g)) {
    if (
      !/往/.test(m[0]) ||
      !/月[台臺]/.test(text.slice(Math.max(0, m.index - 700), m.index) + m[0]) ||
      /舊|昔|過去|曾|臨時|歷史/.test(heading(m.index, 120, /^=|^'''|^;|^\*/)) ||
      /捷運|高鐵|高速鐵路|輕軌/.test(heading(m.index, 160, /^=/))
    )
      continue;
    const rows: Table = [];
    for (const r of grid(m[0])) {
      const cells = r.map((x) => clean(x ?? '').trim()),
        nums: string[] = [],
        words = [...new Set(cells)].join(' ');
      cells.forEach((x, i) => {
        const q = /^第?\s*(\d+)\s*([ABab]?)\s*(?:月[台臺]|股|線|側)?$/.exec(x);
        if (q && (i === 0 || cells[i - 1] !== x)) nums.push(q[1] + q[2].toUpperCase());
      });
      if (!nums.length || /捷運|高鐵|輕軌|停用|拆除|未啟用/.test(words)) continue;
      const to = bound(cells.filter((x, i) => /往/.test(x) && cells.indexOf(x) === i).join('\n')),
        local = /區間/.test(words),
        express = /對號|自強|莒光/.test(words);
      const f = `${/待避/.test(words) ? 'w' : ''}${/通過/.test(words) ? 'p' : ''}${/到達|終點|終到/.test(words) ? 'e' : ''}${/始發|發車|起站/.test(words) ? 's' : ''}${local && !express ? 'l' : express && !local ? 'x' : ''}`;
      if (!/無月[台臺]|未設月[台臺]/.test(words) && (to.length || f.includes('e')))
        rows.push([nums[1] ?? nums[0], to, f]);
    }
    if (rows.length) out.push(rows);
  }
  return out;
}
if (import.meta.main) {
  const got = await pages(),
    stations: Tables = {};
  for (const s of net.stations) {
    const p = got.get(s.c),
      t = p ? tablesOf(p.text) : [];
    if (t.length) stations[s.c] = { page: p!.title, tables: t };
  }
  const n = Object.keys(stations).length;
  if (n < 90) throw new Error(`only ${n} stations with a table: not kept`);
  writeFileSync(
    file,
    `${JSON.stringify({ note: '各站月台的用途：中文維基百科各車站條目的月台配置表（CC BY-SA 4.0），只取月台編號、方向、待避、始發與終到。由 npm run platform-use 產生。', checked: new Date().toISOString().slice(0, 10), stations }).replace(/("\d{4}":\{)/g, '\n$1')}\n`,
  );
  console.log(`${got.size} articles, ${n} stations with a table of platforms`);
}
