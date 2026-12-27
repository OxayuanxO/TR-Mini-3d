// The last twenty things that went wrong, kept in this browser so that somebody can copy them into a report.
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
/** Something of the site could not be fetched: the browser's own words go into the list, the visitor gets ours. */
export function missing(what: string, e: unknown, then = '請確認網路後再試一次') {
  note(`${what}：${String((e as Error)?.message ?? e).slice(0, 160)}`);
  return `${what}暫時載不到，${then}`;
}
