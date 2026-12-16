// Comparing two timetables (list, diagram overlay, ghost trains) and the "what is different today" page.
import { h } from './dom.ts';
import { basis, type App } from './app.ts';
import { kindInfo, type Run } from './data.ts';
import { iconSvg } from './macro.ts';
import { dateOf, msOf, shift, shortDate } from './clock.ts';
import { noticePanel } from './notices.ts';
import { hms } from '../../shared/engine.ts';
import { changeDates, diff, special, type Change, type Plain, type Special } from '../../shared/compare.ts';
import type { Diagram } from './diagram.ts';

const iso = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
const route = (app: App, p: Plain) => `${app.name(p.stops[0].c)} ${hms(p.stops[0].dep)}，${app.name(p.stops.at(-1)!.c)} ${hms(p.stops.at(-1)!.arr)}`;
const later = (s: number) => `${s > 0 ? '晚' : '早'} ${Math.round(Math.abs(s) / 6) / 10} 分`;
const head = (app: App, p: Plain, no: string) => { const k = app.data.kind(p.cls); return [iconSvg(k, 15), h('b.no', { style: `color:var(--k-${k})` }, no)]; };
export function describe(app: App, c: Change): string {
  const names = (l: string[]) => (l.length > 4 ? `${l.length} 站` : l.map((x) => app.name(x)).join('、')), out: string[] = [];
  if (c.kind !== 'changed') return route(app, (c.b ?? c.a)!);
  if (c.cls) out.push(`車種改為${app.data.typeName(c.b!.cls)}`);
  if (c.ends) out.push(`行駛區間改為${app.name(c.b!.stops[0].c)}到${app.name(c.b!.stops.at(-1)!.c)}`);
  if (c.plus!.length) out.push(`增停${names(c.plus!)}`);
  if (c.minus!.length) out.push(`不停${names(c.minus!)}`);
  if (c.shift) out.push(c.shift.uniform ? `全程${later(c.shift.max)}` : `${c.shift.stops} 站時刻不同，最多${later(c.shift.max)}`);
  return out.join('，') || '時刻相同，車廂服務標示不同';
}
/** Stop by stop, old against new; only lines that differ are emphasised. */
function table(app: App, c: Change): HTMLElement {
  const order = c.b!.stops.map((s) => s.c), a = new Map(c.a!.stops.map((s) => [s.c, s])), b = new Map(c.b!.stops.map((s) => [s.c, s]));
  c.a!.stops.forEach((s, i) => { if (!b.has(s.c)) { const prev = c.a!.stops[i - 1]?.c, at = prev ? order.indexOf(prev) + 1 : 0; order.splice(at, 0, s.c); } });
  const show = (s: Plain['stops'][number] | undefined, p: Plain) => (!s ? '不停' : s === p.stops.at(-1) ? hms(s.arr) : hms(s.dep));
  return h('table.diff', {}, h('thead', {}, h('tr', {}, h('th', {}, '車站'), h('th', {}, '舊'), h('th', {}, '新'))), h('tbody', {}, ...order.map((x) => { const p = show(a.get(x), c.a!), q = show(b.get(x), c.b!); return h(p === q ? 'tr' : 'tr.differs', {}, h('td', {}, app.name(x)), h('td.t', {}, p), h('td.t', {}, q)); })));
}
let A = '', B = '', va = -1, vb = -1, show: Change['kind'] = 'changed';
export function comparePanel(app: App, diagram: Diagram, from?: string, to?: string) {
  const { data } = app, moves = changeDates(data.versions, shift), next = moves.find((m) => m.to >= app.clock.date && m.n >= 100) ?? moves.find((m) => m.to >= app.clock.date);
  if (from && to) { A = from; B = to; va = vb = -1; } else if (!A) { A = next?.from ?? app.clock.date; B = next?.to ?? (data.has(shift(A, 7)) ? shift(A, 7) : data.dates.at(-1)!); }
  const summary = h('div.tabs'), list = h('div.changes'), overlay = h('button.second', { type: 'button', 'aria-pressed': 'false' }, '運行圖疊圖'), ghost = h('button.second', { type: 'button', 'aria-pressed': 'false' }, '幽靈列車'), versions = h('div.row'), when = h('p.note');
  const pick = (get: () => string, set: (d: string) => void, label: string) => { const el = h('input', { type: 'date', value: iso(get()), min: iso(data.dates[0]), max: iso(data.dates.at(-1)!), 'aria-label': label, onchange: () => { const d = el.value.replaceAll('-', ''); if (data.has(d)) { set(d); va = vb = -1; fill(); } else el.value = iso(get()); } }); return el; };
  const ia = pick(() => A, (d) => { A = d; }, '舊時刻表日期'), ib = pick(() => B, (d) => { B = d; }, '新時刻表日期');
  let changes: Change[] = [];
  const run = (which: 'a' | 'b', no: string): Run | undefined => data.day(which === 'a' ? A : B, (which === 'a' ? va : vb) < 0 ? undefined : which === 'a' ? va : vb).find((r) => r.train.no === no);
  const side = (which: 'a' | 'b') => { const d = which === 'a' ? A : B, v = which === 'a' ? va : vb; return data.versions[d].at(v)!; };
  const apply = (): void => {
    const on = overlay.getAttribute('aria-pressed') === 'true', gh = ghost.getAttribute('aria-pressed') === 'true', differs = new Set(changes.map((c) => c.no)), old = data.day(A, va < 0 ? undefined : va).filter((r) => differs.has(r.train.no));
    if ((on || gh) && app.clock.date !== B) app.clock.set(msOf(B, app.clock.sec));
    diagram.setOverlay(on ? { label: `${shortDate(A)}（灰虛線）`, runs: old, changed: differs } : null); if (on) diagram.toggle(true);
    app.ghost = gh ? { date: B, runs: old } : null;
  };
  const press = (b: HTMLElement) => () => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on)); if (on) { app.selected = null; app.follow = false; } apply(); if (on && b === ghost) app.toast(`${shortDate(A)}的舊時刻以半透明顯示，只畫有變動的車`); };
  overlay.addEventListener('click', press(overlay)); ghost.addEventListener('click', press(ghost));
  const fill = () => {
    ia.value = iso(A); ib.value = iso(B);
    changes = diff(data.patterns, side('a'), side('b'));
    const n = (k: Change['kind']) => changes.filter((c) => c.kind === k).length, names = { changed: '改時刻', added: '新增', removed: '取消' } as const;
    if (!n(show)) show = (['changed', 'added', 'removed'] as const).find((k) => n(k)) ?? 'changed';
    summary.replaceChildren(...(['changed', 'added', 'removed'] as const).map((k) => h('button', { type: 'button', 'aria-pressed': String(show === k), onclick: () => { show = k; fill(); } }, `${names[k]} ${n(k)}`)));
    const many = (d: string, v: number, set: (x: number) => void, label: string) => (data.versions[d].length > 1 ? h('label', {}, `${label}版本`, h('select', { onchange: (e: Event) => { set(+(e.target as HTMLSelectElement).value); fill(); } }, ...data.versions[d].map((x, i) => h('option', { value: String(i), selected: i === (v < 0 ? data.versions[d].length - 1 : v) }, `${x.seen.slice(0, 10)} 存檔`)))) : null);
    versions.replaceChildren(...[many(A, va, (x) => { va = x; }, '舊'), many(B, vb, (x) => { vb = x; }, '新')].filter((x) => x !== null));
    when.textContent = changes.length ? `${shortDate(A)}有 ${side('a').trains.length} 班，${shortDate(B)}有 ${side('b').trains.length} 班。` : `${shortDate(A)}和${shortDate(B)}的時刻完全相同。`;
    list.replaceChildren(...changes.filter((c) => c.kind === show).map((c) => h('details', {}, h('summary', {}, ...head(app, (c.b ?? c.a)!, c.no), h('span', {}, describe(app, c))), h('div', { }))));
    list.querySelectorAll('details').forEach((d, i) => d.addEventListener('toggle', () => { const c = changes.filter((x) => x.kind === show)[i], box = d.querySelector('div')!; if (!d.open || box.children.length) return; const r = run(c.b ? 'b' : 'a', c.no); box.append(h('p.route', {}, route(app, (c.b ?? c.a)!)), c.kind === 'changed' ? table(app, c) : '', r ? h('button.link', { type: 'button', onclick: () => { if (app.clock.date !== r.date) app.clock.set(msOf(r.date, app.clock.sec)); app.selectRun(r, { fly: true }); } }, '看這班車') : ''); }));
    apply();
  };
  fill();
  app.open('改點比較', h('div.compare', {}, h('div.row.dates', {}, ia, h('span', {}, '比'), ib),
    moves.length ? h('div.picks', {}, h('span', {}, '變動較多：'), ...moves.slice(0, 5).map((m) => h('button.link', { type: 'button', onclick: () => { A = m.from; B = m.to; va = vb = -1; fill(); } }, shortDate(m.to)))) : null,
    versions, when, h('div.actions', {}, overlay, ghost), summary, list), { id: 'compare', onclose: () => { diagram.setOverlay(null); app.ghost = null; } });
}

export function specialPanel(app: App, diagram: Diagram) {
  const body = h('div.special'); let date = '';
  const fill = () => {
    date = app.clock.date; const { data } = app, s = special(data.patterns, data.versions, shift, date), v = data.versions[date];
    const row = (x: Special, gone = false) => { const r = gone ? undefined : data.find(date, x.no), kids = [...head(app, x.plain, x.no), h('span', {}, route(app, x.plain), h('small', {}, x.was ? `${x.why}（${describe(app, diff(data.patterns, { trains: [x.was.id], notes: {} }, { trains: [x.plain.id], notes: {} })[0])}）` : x.why.length > 60 ? `${x.why.slice(0, 58)}…` : x.why, ' ', basis(x.official ? 'official' : 'estimate')))]; return r ? h('button.item', { type: 'button', title: x.why, onclick: () => app.selectRun(r, { fly: true }) }, ...kids) : h('div.item.gone', { title: x.why }, ...kids); };
    const part = (title: string, l: Special[], none: string | null, open = true, gone = false) => (l.length || none ? h('details', { open: open && l.length > 0 }, h('summary', {}, h('h3', {}, title), h('b.no', {}, String(l.length))), l.length ? h('div', {}, ...l.map((x) => row(x, gone))) : h('p.empty', {}, none!)) : null);
    const holiday = s.cancelled.filter((x) => x.official && /例假日/.test(x.why)).length;
    const live = date === dateOf(Date.now()) ? app.control.current() : [], off = live.reduce((n, a) => n + a.cancelled.length, 0);
    body.replaceChildren(...[h('p.route', {}, `${shortDate(date)}共 ${data.day(date).length} 班車。`),
      live.length ? h('p.banner.alert', {}, `目前有 ${live.length} 則臺鐵營運公告${off ? `，其中 ${off} 班明確停駛` : ''}。下面的清單只依時刻表比對，不含臨時事故。`, h('button.link', { type: 'button', onclick: () => noticePanel(app) }, '看公告')) : null,
      s.starts ? h('p.banner', {}, `今天起時刻表有調整：${s.starts.changed} 班改時刻，新增 ${s.starts.added} 班，取消 ${s.starts.removed} 班。`, h('button.link', { type: 'button', onclick: () => comparePanel(app, diagram, s.starts!.from, date) }, '看比較')) : null,
      holiday > 5 ? h('p.banner', {}, `這天按例假日行駛，${holiday} 班平日列車停駛。`) : null,
      v.length > 1 ? h('p.banner', {}, `臺鐵改過這天的時刻表 ${v.length - 1} 次，最後更新 ${v.at(-1)!.updated}。`, h('button.link', { type: 'button', onclick: () => comparePanel(app, diagram, date, date) }, '看比較')) : null,
      part('加開與限定日期', s.extra, '今天沒有加開的班次。'), part('停駛', s.cancelled, '今天沒有停駛的班次。', holiday <= 5, true), part('改時刻', s.changed, '今天沒有臨時改時刻的班次。'), part('只在特定星期行駛', s.weekly, null, false),
      h('p.note', {}, basis('official'), ' 引自臺鐵時刻表備註。', basis('estimate'), ` 由${s.compared.length ? s.compared.map(shortDate).join('、') : '鄰近日期'}的時刻表比對得出。臨時停駛或事故請看臺鐵公告。`)].filter((x) => x !== null));
  };
  fill();
  let seen = app.control.notices?.got;
  app.open('今日異動', body, { id: 'special', tick: () => { if (date !== app.clock.date || seen !== app.control.notices?.got) { seen = app.control.notices?.got; fill(); } } });
}
