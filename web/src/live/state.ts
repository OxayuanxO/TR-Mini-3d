// How the live data stands, in one sentence, and what a visitor chose for asking with a key of their own.
import type { LiveControl } from './control.ts';
import type { Moment } from './past.ts';

const KEY = 'tra-live';
/** For a visitor's own key: how often to ask for the board, and whether to ask for platforms too. */
export interface OwnOptions {
  seconds: number;
  platforms: boolean;
}

export function ownOptions(): OwnOptions {
  try {
    return { seconds: 60, platforms: false, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { seconds: 60, platforms: false };
  }
}
export const setOwnOptions = (x: Partial<OwnOptions>) =>
  localStorage.setItem(KEY, JSON.stringify({ ...ownOptions(), ...x }));
/** Another time than now: what the trains on the map go by. */
const PAST: Record<Moment, string> = {
  real: '當天實際紀錄',
  ahead: '依目前誤點往後推估',
  asking: '正在讀取當天紀錄',
  none: '沒有這段時間的紀錄，依時刻表',
  plan: '依時刻表',
};
/** The same on a phone. */
const BRIEF: Record<Moment, string> = {
  real: '實際紀錄',
  ahead: '往後推估',
  asking: '讀取中',
  none: '依時刻表',
  plan: '依時刻表',
};
export function liveText(control: LiveControl): { text: string; short?: string; warn: boolean } {
  const { app } = control,
    s = app.liveState,
    { site, own } = control.feed,
    at = (ms: number) => new Date(ms + 288e5).toISOString().slice(11, 16);
  if (!app.clock.live) {
    const m = control.past.moment();
    return { text: PAST[m], short: BRIEF[m], warn: false };
  }
  if (!s) {
    if (control.quiet()) return { text: '目前沒有列車行駛', warn: false };
    if (site.fails && !own.key) return { text: '連不上即時資料，依時刻表推測', warn: true };
    if (site.state === 'off' && !own.key) return { text: '目前沒有誤點資料，依時刻表推測', warn: true };
    return { text: '正在取得即時資料', warn: false };
  }
  const level = control.level();
  if (level === 'held') return { text: `即時資料中斷，沿用 ${at(s.at)} 的誤點`, warn: true };
  if (level === 'off') return { text: `離線推測，最後一次即時資料是 ${at(s.at)}`, warn: true };
  return { text: `即時誤點 ${at(s.at)} 更新`, warn: false };
}
