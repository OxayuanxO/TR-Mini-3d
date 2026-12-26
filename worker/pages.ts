// Reads the few pages of TRA's web site that say what is happening. They are made for people, not programs: whatever looks different
// from what is known counts as "not read", never as "nothing there".
import type { LineItem, NewsItem } from '../shared/notice.ts';
import type { Page } from '../shared/live.ts';
import { URLS } from '../shared/config.ts';

export class Unreadable extends Error {}
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'" };
const words = (html: string) =>
  html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<br\s*\/?>|<\/p>|<\/div>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_, e: string) => ENTITIES[e])
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n[ \n]*/g, '\n')
    .trim();
/** "2026/12/26 15:44", "2026/12/26 下午 4:00", "2026/12/26": seconds, in Taiwan's time. */
export function when(s: string): number | null {
  const m = /(\d{4})\/(\d{1,2})\/(\d{1,2})(?:\s+(上午|下午)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
  if (!m) return null;
  const hour = m[4] ? (+(m[5] ?? 0) % 12) + (m[4] === '下午' ? 12 : 0) : +(m[5] ?? 0);
  return Date.UTC(+m[1], +m[2] - 1, +m[3], hour, +(m[6] ?? 0), +(m[7] ?? 0)) / 1000 - 28800;
}

/** 路線運行狀態: each line with its closed or disrupted stretches. */
export function lineList(html: string): LineItem[] {
  const parts = html.split(/<dl class="now_status">/);
  if (!html.includes('operation-list') || parts.length < 2) throw new Unreadable('lines');
  // the legend says what each colour means
  const legend = new Map(
    [...parts[0].matchAll(/color:\s*(#[0-9a-f]{6})[^>]*>\s*<\/dd>\s*<label>([^<]+)<\/label>/gi)].map((m) => [
      m[1].toUpperCase(),
      m[2].trim(),
    ]),
  );
  return parts.slice(1).flatMap((part) => {
    const line = words(/<dt>([\s\S]*?)<\/dt>/.exec(part)?.[1] ?? ''),
      table = part.slice(part.indexOf('<table'), part.indexOf('</table>'));
    return table.split(/<tr[^>]*>/).flatMap((row): LineItem[] => {
      const cells = row.split(/<td[^>]*>/).slice(1);
      if (cells.length < 3) return [];
      const at = when(words(cells[0]));
      if (at === null) throw new Unreadable('lines: time');
      return [
        {
          line,
          at,
          place: words(cells[1]).replace(/\s+/g, ''),
          text: words(cells[2]),
          expect: words(cells[3] ?? '').replace(/^預計恢復時間\s*[:：]\s*/, ''),
          level: legend.get((/color:\s*(#[0-9a-f]{6})/i.exec(cells[1])?.[1] ?? '').toUpperCase()) ?? '',
        },
      ];
    });
  });
}

const newsUrl = (id: string) => `${URLS.railway}/tip/tip009/tip911/newsDtl?newsNo=${id}`;
/** 最新消息: the newest titles. The list gives only the day; the time comes with the text. */
export function newsList(html: string): NewsItem[] {
  if (!html.includes('news-table')) throw new Unreadable('news');
  const out = [
    ...html.matchAll(
      /newsDtl\?newsNo=([0-9a-zA-Z]+)[^>]*>([\s\S]*?)<\/a>[\s\S]*?<td[^>]*>\s*(\d{4}\/\d{1,2}\/\d{1,2})\s*<\/td>/g,
    ),
  ].map((m) => ({ id: m[1], title: words(m[2]), text: '', url: newsUrl(m[1]), at: when(m[3])! }));
  if (!out.length) throw new Unreadable('news: empty');
  return out;
}
/** One piece of news: when it was published and what it says. */
export function newsText(html: string): { at: number; text: string } {
  const day = html.indexOf('發佈日期'),
    at = when(html.slice(day, day + 80)),
    i = html.indexOf('<div class="article">', day);
  if (day < 0 || at === null || i < 0) throw new Unreadable('news text');
  const end = html.indexOf('btn-gogroup', i);
  // the cut falls inside a tag
  return { at, text: words(html.slice(i, end < 0 ? i + 20_000 : end).replace(/<[^>]*$/, '')).slice(0, 3000) };
}

/** 車次查詢: what is said of one train today. null when TRA knows no such train on that day. */
export function trainPage(html: string, date: string, now: number): Page | null {
  const i = html.indexOf('抵達時間</th>');
  if (i < 0) {
    if (/id="trainNo"/.test(html)) return null;
    throw new Unreadable('train');
  }
  const note = [...html.matchAll(/class="note"\s+style="color:\s*red;?"\s*>([\s\S]*?)<\/td>/g)]
      .map((m) => words(m[1]))
      .filter(Boolean)
      .join(' '),
    off: string[] = [],
    late: [string, number][] = [];
  let stops = 0;
  for (const row of html.slice(i, html.indexOf('</table>', i)).split('</tr>')) {
    const cells = row
      .split('</td>')
      .slice(0, -1)
      .map((c) => words(c));
    if (cells.length < 4 || !/^\d\d:\d\d$/.test(cells[1])) continue;
    stops++;
    const state = cells[3].replace(/\s+/g, ''),
      min = /誤點(\d+)分/.exec(state);
    if (/停駛/.test(state)) off.push(cells[0]);
    else if (min) late.push([cells[0], +min[1]]);
  }
  if (!stops) throw new Unreadable('train: rows');
  return { at: now, date, note, off, late };
}
