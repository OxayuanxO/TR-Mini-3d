// The last twenty things that went wrong with live data, kept in this browser so that somebody can copy them into a report.
import { nowMs } from '../core/now.ts';

const KEY = 'tra-errors';
export interface Trouble {
  at: number;
  what: string;
  /** How many times in a row. */ n: number;
}
export function errors(): Trouble[] {
  try {
    const x = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(x) ? (x as Trouble[]) : [];
  } catch {
    return [];
  }
}
export function note(what: string) {
  const list = errors(),
    last = list.at(-1);
  if (last?.what === what && nowMs() - last.at < 3600e3) {
    last.n++;
    last.at = nowMs();
  } else list.push({ at: nowMs(), what, n: 1 });
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(-20)));
  } catch {
    /* private mode or no room */
  }
}
