// The question put to 乘車查詢, and the words its answers are given in.
import { h } from '../../core/dom.ts';
import type { Run } from '../../core/data.ts';
import { hms } from '../../../../shared/model/engine.ts';
import type { Journey } from '../../../../shared/trip.ts';
import type { Part } from '../ticket.ts';

export type Mode = 'now' | 'dep' | 'arr' | 'first' | 'last';
export type Sort = 'soon' | 'price' | 'change';
export type Pay = 'ticket' | 'card';
const KEY = 'tra-trips',
  PAY = 'tra-pay',
  MINE = 6;
/** No train runs at this hour: one day of service ends and the next begins. */
export const NIGHT = 3 * 3600;
export const setPay = (p: Pay) => {
  ask.pay = p;
  try {
    localStorage.setItem(PAY, p);
  } catch {
    /* private mode */
  }
};
const paid = (): Pay => {
  try {
    return localStorage.getItem(PAY) === 'card' ? 'card' : 'ticket';
  } catch {
    return 'ticket';
  }
};
/** The question being asked. It outlives the panel, so coming back to it loses nothing. */
export const ask = {
  a: '',
  b: '',
  mode: 'now' as Mode,
  date: '',
  sec: 0,
  sort: 'soon' as Sort,
  direct: false,
  pay: paid(),
};
export const past = (): [string, string][] => {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as [string, string][]).filter(
      (x) => Array.isArray(x) && x.length === 2,
    );
  } catch {
    return [];
  }
};
export const remember = (a: string, b: string) => {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify([[a, b], ...past().filter(([x, y]) => x !== a || y !== b)].slice(0, MINE)),
    );
  } catch {
    /* private mode */
  }
};
/** Part of the address, so that a search can be shared: from-to, and when. */
export const tripHash = () =>
  ask.a && ask.b
    ? [
        ask.a,
        ask.b,
        ...(ask.mode === 'now' ? [] : [ask.mode, ask.date]),
        ...(ask.mode === 'dep' || ask.mode === 'arr' ? [hms(ask.sec).replace(':', '')] : []),
      ].join('-')
    : '';
export const span = (sec: number) => {
  const m = Math.round(sec / 60);
  return m >= 60 ? `${Math.floor(m / 60)} 小時${m % 60 ? ` ${m % 60} 分` : ''}` : `${m} 分`;
};
/** `price` is by the way of paying that was chosen; `about` marks an estimate. */
export interface Found {
  g: Journey;
  runs: Run[];
  parts: Part[];
  ticket: { price: number; count: number } | null;
  card: { price: number; about: boolean } | null;
  price: number | null;
  about: boolean;
}
/** The three things people choose by, each with its one-character seal. */
export const SEALS = {
  soon: ['早', '最早到'],
  late: ['晚', '最晚出發'],
  price: ['安', '最便宜'],
  change: ['楽', '最輕鬆'],
} as const;
export const seal = (k: keyof typeof SEALS, on = false) =>
  h(
    `span.seal${on ? '.on' : ''}`,
    { title: SEALS[k][1], role: 'img', 'aria-label': SEALS[k][1], lang: k === 'change' ? 'ja' : 'zh-Hant' },
    SEALS[k][0],
  );
