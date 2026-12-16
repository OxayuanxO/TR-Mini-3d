// From here to there: which train arrives first, whether it gets overtaken, what it costs.
import { h } from './dom.ts';
import type { App } from './app.ts';
import { kindInfo, type Run } from './data.ts';
import { getJson } from './http.ts';
import { iconSvg } from './macro.ts';
import { msOf, shift, shortDate } from './clock.ts';
import { hms } from '../../shared/engine.ts';
import { trips, type Journey, type Ride } from '../../shared/trip.ts';

interface Rules { checked: string; effective: string; source: string; url: string; no: { typeCodes: string[]; notes: string[] }; ask: { typeNames: string[] }; notForSale: { notes: string[] }; fare: string; tpass: string }
const tables = new Map<string, Promise<Record<string, number[]> | null>>(), GROUP: Record<string, number> = { 11: 0, 1: 0, 2: 0, 3: 0, 4: 1, 5: 2, 6: 2, 10: 2, 7: 3 };
let rules: Rules | null = null, a = '', b = '', cardOnly = false;
/** Official adult fare for the way this train really goes round the island. */
export async function fare(app: App, run: Run, i: number, j: number): Promise<number | null> {
  const c = run.train.calls, from = c[i].c, to = c[j].c, t = await (tables.get(from) ?? tables.set(from, getJson<Record<string, number[]>>(`fares/${from}.json`).catch(() => null)).get(from)!), row = t?.[to];
  if (!row) return null;
  let km = 0; for (let k = i; k < j; k++) km += app.data.net.section.get(`${c[k].c}>${c[k + 1].c}`)?.s.km ?? 0;
  const at = row[1] && row[6] ? (Math.abs(row[0] - km) <= Math.abs(row[5] - km) ? 0 : 5) : row[1] ? 0 : 5, g = GROUP[app.data.types[run.train.cls]?.code];
  return g === undefined ? null : row[at + 1 + g] || null;
}
/** Can this train be boarded with a stored-value card or TPASS? */
export function card(app: App, run: Run): 'yes' | 'no' | 'ask' {
  const t = app.data.types[run.train.cls]; if (!rules || !t) return 'ask';
  return rules.no.typeCodes.includes(t.code) || rules.no.notes.some((n) => run.note?.includes(n)) ? 'no' : rules.ask.typeNames.some((n) => t.name.includes(n)) ? 'ask' : 'yes';
}
export function tripPanel(app: App) {
  const { data } = app, names = data.net.data.stations.filter((s) => !s.signal), code = (n: string) => names.find((s) => s.n === n.trim().replace(/台/g, '臺').replace(/(.)站$/, '$1'))?.c ?? '';
  const ids = h('datalist', { id: 'stations' }, ...names.map((s) => h('option', { value: s.n }))), field = (label: string, v: string) => h('input', { type: 'text', value: v ? app.name(v) : '', 'aria-label': label, placeholder: label, autocomplete: 'off', list: 'stations' });
  const ia = field('起站', a), ib = field('到站', b), out = h('div.trips'), note = h('p.note'); let from = 0, date = '', limit = 8;
  for (const i of [ia, ib]) { i.setAttribute('list', 'stations'); i.addEventListener('change', () => { limit = 8; void find(); }); i.addEventListener('focus', () => i.select()); }
  const only = h('input', { type: 'checkbox', checked: cardOnly, onchange: () => { cardOnly = only.checked; void find(); } });
  const find = async () => {
    a = code(ia.value); b = code(ib.value); from = app.clock.sec; date = app.clock.date;
    note.textContent = `${shortDate(date)} ${hms(from)} 以後出發，依到達時刻排列。拖動時間軸可以查別的時間。`;
    if (!a || !b) { out.replaceChildren(h('p.empty', {}, (ia.value && !a) || (ib.value && !b) ? `找不到「${!a && ia.value ? ia.value : ib.value}」這個站名，請從清單選一個。` : '輸入起站和到站。')); return; }
    if (a === b) { out.replaceChildren(h('p.empty', {}, '起站和到站相同。')); return; }
    rules ??= await getJson<Rules>('ticket-rules.json').catch(() => null);
    const runs: { run: Run; add: number }[] = [...data.day(shift(date, -1)).filter((r) => r.train.end > 86400).map((run) => ({ run, add: -86400 })), ...data.day(date).map((run) => ({ run, add: 0 }))].filter(({ run }) => !rules?.notForSale.notes.some((n) => run.note?.includes(n)) && (!cardOnly || card(app, run) === 'yes'));
    // trains a current notice stops are not suggested
    const off = runs.filter(({ run }) => app.control.cancelled(run) && run.train.end - (run.date === date ? 0 : 86400) > from).map(({ run }) => run.train.no);
    if (off.length) runs.splice(0, runs.length, ...runs.filter(({ run }) => !app.control.cancelled(run)));
    if (off.length) note.textContent += `依臺鐵公告停駛、不建議搭乘的 ${off.slice(0, 6).join('、')}${off.length > 6 ? ` 等 ${off.length} 班` : ' 次'}已排除。`;
    const shut = app.control.incidents.stretches().filter((x) => x.blocked).map((x) => `${app.name(x.stations[0])}–${app.name(x.stations.at(-1)!)}`);
    if (shut.length) note.textContent += `目前 ${[...new Set(shut)].join('、')} 路線不通，會經過的班次已標出；時刻以臺鐵公布為準。`;
    const found = trips(runs.map(({ run, add }) => ({ t: run.train, add })), a, b, from), key = `${a}${b}${from}${cardOnly}`; out.dataset.key = key;
    const ride = async (r: Ride) => {
      const { run } = runs[r.x], cut = app.control.incidents.crossing(run, r.i, r.j), ev = data.events(run.date), passed = (ev.of.get(run.train.no) ?? []).filter((e) => e.kind === 'overtake' && ev.runs[e.wait].key === run.key && e.wi >= r.i && e.wi < r.j), ok = card(app, run), price = await fare(app, run, r.i, r.j);
      return { price, el: h('button.ride', { type: 'button', onclick: () => app.selectRun(run, { fly: true }) }, iconSvg(run.kind, 16), h('b.no', { style: `color:var(--k-${run.kind})` }, run.train.no), h('span', {}, `${app.name(run.train.calls[r.i].c)} `, h('b.t', {}, hms(r.dep)), `，${app.name(run.train.calls[r.j].c)} `, h('b.t', {}, hms(r.arr))),
        cut ? h('span.cut', {}, h(`span.sev.${cut.blocked ? 'stop' : 'heavy'}`, {}, cut.blocked ? '路線中斷' : '受影響'), ` 會經過${app.name(cut.stations[0])}–${app.name(cut.stations.at(-1)!)}，${cut.blocked ? `目前路線不通${typeof cut.alert.expect === 'number' ? `，公告預計 ${hms(((cut.alert.expect - msOf(date, 0)) / 1000 + 86400 * 2) % 86400).slice(0, 5)} 恢復` : ''}，可能無法照時刻表抵達` : '公告指出這段有狀況，可能延誤'}`) : '',
        h('small', {}, `${app.data.typeName(run.train.cls).replace(/\(.*\)/, '').replace('自強', run.kind === 'emu3000' ? '新自強' : '自強')}，${passed.length ? `途中在${passed.map((e) => `${app.name(e.c)}讓 ${ev.runs[e.go].train.no} 次`).join('、')}` : '途中不會被超車'}。${ok === 'no' ? '不能用電子票證或 TPASS' : ok === 'yes' ? '可用電子票證、TPASS' : '專開列車，購票與電子票證請先問車站'}`)) };
    };
    const card_ = async (g: Journey, i: number) => {
      const rides = await Promise.all(g.rides.map(ride)), sum = rides.every((r) => r.price !== null) ? rides.reduce((n, r) => n + r.price!, 0) : null, m = Math.round((g.arr - g.dep) / 60);
      return h('li', {}, h('div.trip-head', {}, h('b.t', {}, `${hms(g.dep)}–${hms(g.arr)}`), h('span', {}, m >= 60 ? `${Math.floor(m / 60)} 小時 ${m % 60} 分` : `${m} 分`), i === 0 ? h('em', {}, '最早到') : null, h('span.price', {}, sum === null ? '票價未列' : `${sum} 元`)), ...rides.flatMap((r, k) => (k ? [h('p.change', {}, `在${app.name(runs[g.rides[k].x].run.train.calls[g.rides[k].i].c)}轉乘，${Math.round((g.rides[k].dep - g.rides[k - 1].arr) / 60)} 分`), r.el] : [r.el])));
    };
    const items = await Promise.all(found.slice(0, limit).map(card_));
    if (out.dataset.key !== key) return; // a newer search has started
    out.replaceChildren(items.length ? h('ol', {}, ...items) : h('p.empty', {}, `${shortDate(date)}這個時間之後到不了，或要轉乘四次以上。把時間軸往前拉，或換一天試試。`), found.length > limit ? h('button.second.more', { type: 'button', onclick: () => { limit += 10; void find(); } }, '顯示更多') : '');
  };
  const swap = h('button.second', { type: 'button', onclick: () => { [ia.value, ib.value] = [ib.value, ia.value]; void find(); } }, '對調');
  const source = h('p.note');
  app.open('乘車查詢', h('form.trip', { onsubmit: (e: Event) => { e.preventDefault(); void find(); } }, ids, h('div.row', {}, ia, h('span', {}, '到'), ib, swap), h('label.switch', {}, only, '只看可用電子票證、TPASS 的班次'), note, out, source), { id: 'trip', tick: () => { if (a && b && (date !== app.clock.date || app.clock.sec < from - 1 || app.clock.sec > from + 120) && !out.matches(':hover, :focus-within')) void find(); } });
  void find().then(async () => { rules ??= await getJson<Rules>('ticket-rules.json').catch(() => null); if (rules) source.replaceChildren('票價是全票，取自政府開放資料；轉乘以分段購票合計，預留 5 分鐘換車。時刻不含誤點。', rules.fare, rules.tpass, ' ', h('a', { href: rules.url, target: '_blank', rel: 'noopener' }, `臺鐵電子票證規定（${rules.checked} 查核）`)); });
  if (!a) ia.focus();
}
