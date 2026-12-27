// One changed train in words and as a table, stop by stop.
import type { App } from '../core/app.ts';
import { shortDate } from '../core/clock.ts';
import { h } from '../core/dom.ts';
import { hms } from '../../../shared/model/engine.ts';
import type { Change, Plain, StopTime } from '../../../shared/compare.ts';

export const route = (app: App, p: Plain) =>
  `${app.name(p.stops[0].c)} ${hms(p.stops[0].dep)}，${app.name(p.stops.at(-1)!.c)} ${hms(p.stops.at(-1)!.arr)}`;
const minutes = (s: number) => Math.round(Math.abs(s) / 6) / 10;
const later = (s: number) => `${s > 0 ? '晚' : '早'} ${minutes(s)} 分`;
/** The time that counts at a stop: arrival at the last one, departure elsewhere. */
export const at = (s: StopTime, p: Plain) => (s === p.stops.at(-1) ? s.arr : s.dep);
export function describe(app: App, c: Change): string {
  const names = (l: string[]) => (l.length > 4 ? `${l.length} 站` : l.map((x) => app.name(x)).join('、')),
    out: string[] = [];
  if (c.kind !== 'changed') return route(app, (c.b ?? c.a)!);
  if (c.cls) out.push(`車種改為${app.data.typeName(c.b!.cls)}`);
  if (c.ends) out.push(`改為${app.name(c.b!.stops[0].c)}開到${app.name(c.b!.stops.at(-1)!.c)}`);
  if (c.plus!.length) out.push(`多停${names(c.plus!)}`);
  if (c.minus!.length) out.push(`不停${names(c.minus!)}`);
  if (c.shift)
    out.push(c.shift.uniform ? `全程${later(c.shift.max)}` : `${c.shift.stops} 站時刻不同，最多${later(c.shift.max)}`);
  return out.join('，') || '時刻相同，只有車廂服務標示不同';
}
/** Stop by stop, before and after. `all` also lists the stops that stay as they were. */
export function table(app: App, c: Change, all: boolean, days: [string, string]): HTMLElement {
  const order = c.b!.stops.map((s) => s.c),
    a = new Map(c.a!.stops.map((s) => [s.c, s])),
    b = new Map(c.b!.stops.map((s) => [s.c, s]));
  c.a!.stops.forEach((s, i) => {
    if (!b.has(s.c)) {
      const prev = c.a!.stops[i - 1]?.c,
        k = prev ? order.indexOf(prev) + 1 : 0;
      order.splice(k, 0, s.c);
    }
  });
  const rows = order.map((x) => {
    const p = a.get(x),
      q = b.get(x),
      d = p && q ? at(q, c.b!) - at(p, c.a!) : null;
    return { x, p: p ? hms(at(p, c.a!)) : '不停', q: q ? hms(at(q, c.b!)) : '不停', d, same: d === 0 };
  });
  return h(
    'table.diff',
    {},
    h(
      'thead',
      {},
      h('tr', {}, ...['車站', shortDate(days[0]), shortDate(days[1]), '差別'].map((t) => h('th', { scope: 'col' }, t))),
    ),
    h(
      'tbody',
      {},
      ...rows
        .filter((r) => all || !r.same)
        .map((r) =>
          h(
            r.same ? 'tr' : 'tr.differs',
            {},
            h('td', {}, app.name(r.x)),
            h('td.t', {}, r.p),
            h('td.t', {}, r.q),
            h(
              `td.gap.${r.d === null ? 'stop' : r.d > 0 ? 'later' : r.d < 0 ? 'sooner' : 'none'}`,
              {},
              r.d === null ? (r.p === '不停' ? '多停' : '不停了') : r.d ? later(r.d) : '',
            ),
          ),
        ),
    ),
  );
}
