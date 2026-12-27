// The short text beside the time: how fresh the delays are, or, before that, that the timetable itself is not what it should be.
import type { App } from '../core/app.ts';
import { dateOf, shift, shortDate } from '../core/clock.ts';
import { nowMs } from '../core/now.ts';
import { offline } from '../core/pwa.ts';
import { liveText } from './state.ts';
import type { Fresh } from '../ui/timebar.ts';

export function freshness(app: App): () => Fresh {
  const { data, clock, control } = app,
    known = data.dates.filter((x) => !data.lent.has(x)).at(-1)!,
    got = dateOf(Date.parse(data.status.lastFetch)),
    old = dateOf(nowMs()) > shift(got, 1);
  return () => {
    const from = data.lent.get(clock.date);
    if (from) return { text: `時刻表只到 ${shortDate(known)}，借用 ${shortDate(from)} 的班次`, on: false, warn: true };
    const s = liveText(control);
    if (!clock.live) return { ...s, on: control.past.moment() === 'real' };
    if (offline() && !s.warn) return { text: '離線中，依時刻表推測', on: false, warn: true };
    if (old && !s.warn)
      return { text: `${s.text}，時刻表是 ${shortDate(got)} 取得的`, on: control.active(), warn: true };
    return { ...s, on: control.active() };
  };
}
