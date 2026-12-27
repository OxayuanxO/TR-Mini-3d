// What is going on, in a few words: how bad a notice is, its headline, and the trains the boards mark as cancelled, standing or lost.
import { nowMs } from '../core/now.ts';
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import { dateOf } from '../core/clock.ts';
import type { Alert } from '../../../shared/notice.ts';
import type { Event } from './merge.ts';
import type { Jam } from './told.ts';
import type { Stall } from './watch.ts';

export const clock = (ms: number | null | undefined) => {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return '';
  const d = new Date(ms + 288e5).toISOString();
  return `${+d.slice(5, 7)}/${+d.slice(8, 10)} ${d.slice(11, 16)}`;
};
/** The one word that says how bad it is; also used for the bar's colour. */
export function severity(a: Alert | Event, now = nowMs()): { word: string; tone: 'stop' | 'heavy' | 'mid' | 'light' } {
  if (a.start !== null && a.start > now) return { word: '預告', tone: 'light' };
  if (a.gone && (a.impact !== 'restored' || ('passed' in a && a.passed))) return { word: '公告撤下', tone: 'mid' };
  if (a.status === 0) return { word: '營運停止', tone: 'stop' };
  if (a.impact === 'blocked') return { word: '路線中斷', tone: 'stop' };
  if (a.cancelled.length) return { word: '停駛', tone: 'stop' };
  if (a.impact === 'single') return { word: '單線行車', tone: 'heavy' };
  if (a.partial.length) return { word: '部分停駛', tone: 'heavy' };
  if (a.impact === 'restored') return { word: '已恢復', tone: 'light' };
  // TDX's Level is used last: it called a fatal accident that closed the line "light"
  if (a.news && !a.impact) return { word: '行車消息', tone: /停駛|停止/.test(a.title) ? 'heavy' : 'mid' };
  if (a.impact === 'slow') return { word: '延誤', tone: 'mid' };
  return a.level === 1
    ? { word: '重度影響', tone: 'heavy' }
    : a.level === 2
      ? { word: '中度影響', tone: 'mid' }
      : a.level === 3
        ? { word: '輕度影響', tone: 'light' }
        : { word: '公告', tone: 'mid' };
}
export const tag = (a: Alert) => {
  const s = severity(a);
  return h(`span.sev.${s.tone}`, {}, s.word);
};
/** "死傷事故：隆田–善化" rather than a bare "死傷事故". */
export function headline(app: App, a: Alert) {
  if (a.news) {
    const bits = a.title.split(/[，；。]\s*/),
      k = bits.findIndex((b) => /軌|撞|故障|事故|不通|停駛|影響|脫落|斷裂|異狀|異常|感電|倒塌|封鎖/.test(b));
    return bits
      .slice(0, k + 1 || 1)
      .join('，')
      .replace(/(?:情形|事故)?說明$/, (m) => (m.startsWith('事故') ? '事故' : ''));
  }
  // the notice's own sections, else the stretch read from its words
  const where = (
    a.sections.length
      ? a.sections.map((s) => `${s.an || app.name(s.a)}–${s.bn || app.name(s.b)}`)
      : app.control.incidents
          .stretches()
          .filter((x) => x.alert.id === a.id && x.stations.length < 30)
          .map((x) => `${app.name(x.stations[0])}–${app.name(x.stations.at(-1)!)}`)
  ).join('、');
  // TRA's page of lines gives the place, and the title has it already
  return where && !a.place && !a.title.includes(where.split('–')[0]) ? `${a.title}：${where}` : a.title;
}
/** Standing still is what the board says of a train it keeps reporting; of a silent one it only says nothing. */
export const lost = (g: Stall) => g.runs.every((r) => r.silent);
export const stallTitle = (app: App, g: Stall) =>
  `臺鐵看板：${g.where
    .slice(0, 3)
    .map((c) => app.name(c))
    .join('、')}附近 ${g.runs.length} 班車${lost(g) ? '很久沒有更新' : '停在原地'}`;
export const jamTitle = (app: App, j: Jam) =>
  `${j.where.length > 1 ? `${app.name(j.where[0])}到${app.name(j.where.at(-1)!)}` : `${app.name(j.where[0])}附近`} ${j.runs.length} 班車大幅誤點，最多 ${j.runs[0].delay} 分`;
/** Trains TRA's boards mark as cancelled, each with the run, the call it ends before (0 all of it, -1 only the stations marked) and the one it begins at. */
export const marked = (app: App) =>
  Object.entries(app.control.noticesOn() ? (app.control.notices!.cancels ?? {}) : {}).map(([no, at]) => {
    const run = app.data.pick(dateOf(nowMs()), app.clock.sec, no, app.delayOf);
    return { no, at, run, k: run ? app.control.cutAt(run) : -1, from: run ? app.control.fromAt(run) : 0 };
  });
export const cutText = (app: App, x: ReturnType<typeof marked>[number]) =>
  `${x.no} ${x.k === 0 ? '全程取消' : x.k > 0 ? `${app.control.doubts(x.run!).length ? '最晚' : ''}${app.name(x.run!.train.calls[x.k].c)}起取消` : x.from > 0 ? `從${app.name(x.run!.train.calls[x.from].c)}開始行駛` : `${x.at.map((c) => app.name(c)).join('、')}取消`}`;
export const cancelCount = (app: App) =>
  Object.keys(app.control.noticesOn() ? (app.control.notices!.cancels ?? {}) : {}).length;

/** Trains standing still or silent outside the places already told of as jams. */
export const loose = (app: App) => {
  const at = new Set(app.control.jams().flatMap((j) => j.where));
  return app.control.stalls().filter((g) => !g.where.some((c) => at.has(c)));
};
