// From here to there: which train arrives first, whether it gets overtaken, what it costs.
import { h } from './dom.ts';
import type { App } from './app.ts';
import type { Run } from './data.ts';
import { getJson } from './http.ts';
import { iconSvg } from './macro.ts';
import { msOf, shift, shortDate } from './clock.ts';
import { hms } from '../../shared/engine.ts';
import { callExtras } from './panels.ts';
import { trips, type Journey, type Ride } from '../../shared/trip.ts';

import { OPEN } from './status.ts';
interface Rules { checked: string; effective: string; source: string; url: string; no: { typeCodes: string[]; notes: string[] }; ask: { typeNames: string[] }; notForSale: { notes: string[] }; fare: string; tpass: string }
const tables = new Map<string, Promise<Record<string, number[]> | null>>(), GROUP: Record<string, number> = { 11: 0, 1: 0, 2: 0, 3: 0, 4: 1, 5: 2, 6: 2, 10: 2, 7: 3 };
let rules: Rules | null = null;
type Mode = 'now' | 'dep' | 'arr'; type Sort = 'soon' | 'fast' | 'change' | 'price';
/** The question being asked. It outlives the panel, so coming back to it loses nothing. */
const ask = { a: '', b: '', mode: 'now' as Mode, date: '', sec: 0, sort: 'soon' as Sort, direct: false, card: false, line: '' };
const KEY = 'tra-trips', MINE = 6, phone = () => matchMedia('(max-width: 760px)').matches;
let opened = ''; // the result last looked into
const past = (): [string, string][] => { try { return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as [string, string][]).filter((x) => Array.isArray(x) && x.length === 2); } catch { return []; } };
const remember = (a: string, b: string) => { try { localStorage.setItem(KEY, JSON.stringify([[a, b], ...past().filter(([x, y]) => x !== a || y !== b)].slice(0, MINE))); } catch { /* private mode */ } };
export const plain = (s: string) => s.trim().replace(/台/g, '臺').replace(/(.)(車站|火車站|站)$/, '$1');
/** Part of the address, so that a search can be shared: from-to, and when. */
export const tripHash = () => (ask.a && ask.b ? `${ask.a}-${ask.b}${ask.mode === 'now' ? '' : `-${ask.mode}-${ask.date}-${hms(ask.sec).replace(':', '')}`}` : '');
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
const span = (sec: number) => { const m = Math.round(sec / 60); return m >= 60 ? `${Math.floor(m / 60)} 小時${m % 60 ? ` ${m % 60} 分` : ''}` : `${m} 分`; };
interface Found { g: Journey; runs: Run[]; price: number | null }

/** `preset` is what the address says, or one end to start from. */
export function tripPanel(app: App, preset?: string | { a?: string; b?: string }) {
  const { data } = app, names = data.net.data.stations.filter((s) => !s.signal), known = (c?: string) => !!c && names.some((s) => s.c === c);
  if (typeof preset === 'string') { const [x, y, m, d, t] = preset.split('-'); if (known(x)) ask.a = x; if (known(y)) ask.b = y; if ((m === 'dep' || m === 'arr') && data.has(d ?? '') && /^\d{4}$/.test(t ?? '')) Object.assign(ask, { mode: m, date: d, sec: +t.slice(0, 2) * 3600 + +t.slice(2) * 60 }); }
  else if (preset) { if (preset.a) { ask.a = preset.a; if (ask.b === ask.a) ask.b = ''; } if (preset.b) { ask.b = preset.b; if (ask.a === ask.b) ask.a = ''; } }
  const out = h('div.trips', { 'aria-live': 'polite' }), picker = h('div.picker', { hidden: true }), setup = h('div.setup'), source = h('p.note');
  let filling: 'a' | 'b' | null = null, limit = 6, turn = 0, at = { date: '', from: 0 };

  // --- the two stations
  const field = (k: 'a' | 'b', label: string) => {
    const i = h('input', { type: 'text', placeholder: '輸入或點地圖', 'aria-label': label, autocomplete: 'off', enterkeyhint: 'search', role: 'combobox', 'aria-expanded': 'false' });
    i.addEventListener('focus', () => { i.select(); start(k); }); i.addEventListener('input', () => options());
    i.addEventListener('keydown', (e) => {
      const list = [...picker.querySelectorAll<HTMLButtonElement>('.match')], on = list.findIndex((b) => b.classList.contains('on'));
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = Math.max(0, Math.min(list.length - 1, on + (e.key === 'ArrowDown' ? 1 : -1))); list.forEach((b, j) => b.classList.toggle('on', j === n)); list[n]?.scrollIntoView({ block: 'nearest' }); }
      else if (e.key === 'Enter') { e.preventDefault(); (list[on] ?? list[0])?.click(); } else if (e.key === 'Escape' && filling) { e.stopPropagation(); stop(); i.blur(); }
    });
    return i;
  };
  const ia = field('a', '起站'), ib = field('b', '到站'), box = { a: ia, b: ib };
  const show = () => { for (const k of ['a', 'b'] as const) { box[k].value = ask[k] ? app.name(ask[k]) : ''; box[k].setAttribute('aria-expanded', String(filling === k)); box[k].closest('.od-row')?.classList.toggle('on', filling === k); } };
  const start = (k: 'a' | 'b') => { filling = k; app.pick = take; app.route(null); for (const x of ['a', 'b'] as const) { box[x].setAttribute('aria-expanded', String(x === k)); box[x].closest('.od-row')?.classList.toggle('on', x === k); } picker.hidden = false; setup.hidden = out.hidden = source.hidden = true; options(true); if (phone()) box[k].closest('.od-row')?.scrollIntoView({ block: 'nearest' }); };
  const stop = () => { filling = null; app.pick = null; picker.hidden = true; setup.hidden = out.hidden = source.hidden = false; show(); };
  const take = (c: string) => {
    if (!filling) return; const k = filling, other = k === 'a' ? 'b' : 'a'; if (ask[other] === c) ask[other] = ask[k]; ask[k] = c; show(); const next = box[other];
    if (!ask[other]) { if (document.activeElement === next || (phone() && document.activeElement !== box[k])) { start(other); if (phone()) app.toast(`再點${other === 'a' ? '起站' : '到站'}`); } else next.focus(); return; } (document.activeElement as HTMLElement | null)?.blur(); stop(); limit = 6; app.sheet(2); void find(true);
  };
  const swap = h('button.swap', { type: 'button', 'aria-label': '對調起站與到站', title: '對調', onclick: () => { [ask.a, ask.b] = [ask.b, ask.a]; show(); if (filling) { if (ask.a && ask.b) { stop(); void find(true); } } else { limit = 6; void find(true); } } }, '⇅');
  const chip = (c: string) => h('button.chip', { type: 'button', onmousedown: (e: Event) => e.preventDefault(), onclick: () => take(c) }, app.name(c));
  /** What to offer for the field being filled: matches for what is typed, otherwise recent stations, the nearest one and the lines. */
  const options = (fresh = false) => {
    if (!filling) return; const k = filling, raw = box[k].value, q = fresh && ask[k] ? '' : plain(raw), low = raw.trim().toLowerCase();
    if (q) {
      const hits = names.filter((s) => s.n.includes(q) || (low.length > 1 && s.en.toLowerCase().includes(low))).sort((x, y) => Number(y.n === q) - Number(x.n === q) || (x.n.includes(q) ? x.n.indexOf(q) : 9) - (y.n.includes(q) ? y.n.indexOf(q) : 9) || x.n.length - y.n.length).slice(0, 9);
      picker.replaceChildren(hits.length ? h('div.matches', {}, ...hits.map((s, i) => h(`button.match${i ? '' : '.on'}`, { type: 'button', onmousedown: (e: Event) => e.preventDefault(), onclick: () => take(s.c) }, h('b', {}, s.n), h('span', {}, data.net.data.lines.filter((l) => l.stops.some(([c]) => c === s.c)).map((l) => l.name).slice(0, 2).join('、'))))) : h('p.empty', {}, `找不到「${raw.trim()}」。可以輸入站名的一部分，或從下面的路線挑。`), ...(hits.length ? [] : lines())); return;
    }
    const recent = [...new Set(past().flat())].filter((c) => known(c) && c !== ask[k === 'a' ? 'b' : 'a']).slice(0, 8);
    picker.replaceChildren(phone() ? h('button.second', { type: 'button', onclick: () => { (document.activeElement as HTMLElement | null)?.blur(); app.sheet(0); app.toast(`點地圖上的車站，當作${k === 'a' ? '起站' : '到站'}`); } }, '在地圖上點選') : h('p.hint', {}, `點地圖上的車站，就會填進${k === 'a' ? '起站' : '到站'}。`), h('button.second', { type: 'button', onmousedown: (e: Event) => e.preventDefault(), onclick: nearest }, '用我的位置找最近的車站'), recent.length ? h('h3', {}, '最近用過') : '', recent.length ? h('div.chips', {}, ...recent.map(chip)) : '', ...lines());
  };
  const lines = (): HTMLElement[] => {
    const all = data.net.data.lines, other = ask[filling === 'a' ? 'b' : 'a'], now = all.find((l) => l.name === ask.line) ?? all.find((l) => other && l.stops.some(([c]) => c === other)) ?? all[0], sel = h('select', { 'aria-label': '路線', onchange: () => { ask.line = sel.value; options(true); } }, ...all.map((l) => h('option', { value: l.name, selected: l === now }, l.name)));
    return [h('h3', {}, '從路線挑'), sel, h('div.chips', {}, ...now.stops.map(([c]) => c).filter(known).map(chip))];
  };
  const nearest = () => {
    if (!navigator.geolocation) { app.toast('這個瀏覽器不提供位置'); return; }
    navigator.geolocation.getCurrentPosition(({ coords: p }) => { const d = (s: (typeof names)[number]) => Math.hypot((s.p[0] - p.longitude) * Math.cos((p.latitude * Math.PI) / 180), s.p[1] - p.latitude) * 111.3, s = [...names].sort((x, y) => d(x) - d(y))[0]; if (d(s) > 60) app.toast('你的位置附近沒有臺鐵車站'); else { app.toast(`最近的是${s.n}站，約 ${d(s).toFixed(1)} 公里`); take(s.c); } }, () => app.toast('沒有取得位置。可以直接輸入站名，或點地圖上的車站。'), { timeout: 8000, maximumAge: 120000 });
  };

  // --- when, and which trains
  const iso = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, day = h('input', { type: 'date', 'aria-label': '日期', min: iso(data.dates[0]), max: iso(data.dates.at(-1)!) }), time = h('input', { type: 'time', 'aria-label': '時刻' }), when = h('div.row.when', {}, day, time);
  const moved = () => { const d = day.value.replaceAll('-', ''); if (data.has(d)) ask.date = d; else day.value = iso(ask.date); if (time.value) ask.sec = +time.value.slice(0, 2) * 3600 + +time.value.slice(3, 5) * 60; limit = 6; void find(); };
  day.addEventListener('change', moved); time.addEventListener('change', moved);
  const modes = new Map<Mode, HTMLButtonElement>(), sorts = h('select', { 'aria-label': '排序', onchange: () => { ask.sort = sorts.value as Sort; void find(); } }, ...([['soon', '最早到'], ['fast', '時間最短'], ['change', '轉乘最少'], ['price', '票價最低']] as const).map(([v, t]) => h('option', { value: v, selected: ask.sort === v }, t)));
  const setMode = (m: Mode, keep = false) => { if (m !== 'now' && !keep && ask.mode === 'now') { ask.date = app.clock.date; ask.sec = Math.floor(app.clock.sec / 300) * 300; } ask.mode = m; for (const [k, x] of modes) x.setAttribute('aria-pressed', String(k === m)); when.hidden = m === 'now'; if (m !== 'now') { day.value = iso(ask.date); time.value = hms(ask.sec); } sorts.options[0].textContent = m === 'arr' ? '最晚出發' : '最早到'; };
  for (const [m, t] of [['now', '現在出發'], ['dep', '指定出發'], ['arr', '指定抵達']] as const) modes.set(m, h('button', { type: 'button', onclick: () => { setMode(m); limit = 6; void find(); } }, t));
  const flag = (k: 'direct' | 'card', t: string) => { const x = h('button.chip.flag', { type: 'button', 'aria-pressed': String(ask[k]), onclick: () => { ask[k] = !ask[k]; x.setAttribute('aria-pressed', String(ask[k])); void find(); } }, t); return x; };
  setup.append(h('div.tabs', { role: 'group', 'aria-label': '出發時間' }, ...modes.values()), when, h('div.filters', {}, flag('direct', '只看直達'), flag('card', '可用電子票證'), h('label', {}, '依', sorts)));

  // --- the answer
  let stops = ''; // what was cancelled or closed when the list was made
  const find = async (fit = false) => {
    const me = ++turn; show();
    if (!ask.a || !ask.b) { app.route(null); const list = past().filter(([x, y]) => known(x) && known(y)); out.replaceChildren(list.length ? h('h3', {}, '最近查過') : h('p.empty', {}, '選好起站和到站，就會列出接下來的班次。'), ...list.map(([x, y]) => h('button.again', { type: 'button', onclick: () => { ask.a = x; ask.b = y; void find(true); } }, h('b', {}, app.name(x)), '到', h('b', {}, app.name(y))))); return; }
    if (ask.mode === 'now') { ask.date = app.clock.date; ask.sec = app.clock.sec; }
    const { a, b, mode } = ask, date = ask.date, by = ask.sec, from = mode === 'arr' ? by - 12 * 3600 : by; at = { date, from: by }; stops = app.control.stopsKey();
    rules ??= await getJson<Rules>('ticket-rules.json').catch(() => null);
    const late = (mode === 'arr' ? by : from) > 64800 && data.has(shift(date, 1)), days: [string, number][] = [[shift(date, -1), -86400], [date, 0], ...(late ? [[shift(date, 1), 86400] as [string, number]] : [])];
    const all = days.flatMap(([d, add]) => data.day(d).filter((r) => add >= 0 || r.train.end > 86400).map((run) => ({ run, add }))).filter(({ run }) => !rules?.notForSale.notes.some((n) => run.note?.includes(n)) && (!ask.card || card(app, run) === 'yes'));
    // trains a current notice stops are not suggested
    const off = all.filter(({ run, add }) => app.control.cancelled(run) && run.train.end + add > from).map(({ run }) => run.train.no), runs = all.filter(({ run }) => !app.control.cancelled(run));
    // a train that ends early is only offered for the part it still runs
    const short = runs.flatMap(({ run }) => { const k = app.control.cutAt(run); return k > 0 ? [{ run, k }] : []; }), ends = new Map(short.map((x) => [x.run.key, x.k]));
    const found = trips(runs.map(({ run, add }) => ({ t: ends.has(run.key) ? { ...run.train, calls: run.train.calls.slice(0, ends.get(run.key)) } : run.train, add })), a, b, from).filter((g) => (!ask.direct || g.rides.length === 1) && (mode !== 'arr' || g.arr <= by));
    const gone = (run: Run, i: number) => { const l = app.liveState?.trains[run.train.no], p = l ? run.train.calls.findIndex((c) => c.c === l.station) : -1; return p > i || (p === i && l!.status === 2); };
    // a late train that should have left already can still be caught
    if (mode === 'now' && app.clock.live) runs.forEach(({ run, add }, x) => {
      const late = app.control.reported(run) ? app.control.lateMinutes(run) * 60 : 0; if (late < 60) return; const calls = run.train.calls.slice(0, ends.get(run.key) ?? Infinity), i = calls.findIndex((c) => !c.pass && c.c === a), j = calls.findIndex((c, n) => n > i && !c.pass && c.c === b); if (i < 0 || j < 0) return;
      const dep = calls[i].dep + add, arr = calls[j].arr + add; if (dep < from && dep + late >= from && !gone(run, i)) found.unshift({ rides: [{ x, i, j, dep, arr }], dep, arr });
    });
    const list: Found[] = await Promise.all((mode === 'arr' ? found.sort((p, q) => q.dep - p.dep).slice(0, 40) : found.slice(0, 40)).map(async (g) => { const rs = g.rides.map((r) => runs[r.x].run), ps = await Promise.all(g.rides.map((r, i) => fare(app, rs[i], r.i, r.j))); return { g, runs: rs, price: ps.every((p) => p !== null) ? ps.reduce((n: number, p) => n + p!, 0) : null }; }));
    if (me !== turn) return; // a newer search has started
    const due = (x: Found) => { const r = x.runs.at(-1)!; return x.g.arr + (data.liveOn && app.control.reported(r) ? app.control.lateMinutes(r) * 60 : 0); }, soon = (p: Found, q: Found) => (mode === 'arr' ? q.g.dep - p.g.dep || p.g.arr - q.g.arr : due(p) - due(q) || q.g.dep - p.g.dep), len = (x: Found) => x.g.arr - x.g.dep;
    list.sort((p, q) => (ask.sort === 'fast' ? len(p) - len(q) : ask.sort === 'change' ? p.g.rides.length - q.g.rides.length : ask.sort === 'price' ? (p.price ?? 1e9) - (q.price ?? 1e9) : 0) || soon(p, q));
    const tell: (Node | string)[] = [], shut = app.control.incidents.stretches().filter((x) => x.blocked).map((x) => `${app.name(x.stations[0])}–${app.name(x.stations.at(-1)!)}`);
    const cut = short.filter(({ run, k }) => { const { calls } = run.train, i = calls.findIndex((c) => c.c === a), j = calls.findIndex((c) => c.c === b); return i >= 0 && j > i && j >= k && calls[i].dep >= from; }); if (cut.length) tell.push(`${cut.slice(0, 4).map(({ run, k }) => `${run.train.no} 次從${app.name(run.train.calls[k].c)}起取消`).join('、')}，沒有列入。`); if (off.length) tell.push(`依臺鐵公告或車站看板停駛的 ${off.slice(0, 6).join('、')}${off.length > 6 ? ` 等 ${off.length} 班` : ' 次'}沒有列入。`); if (shut.length) tell.push(`目前 ${[...new Set(shut)].join('、')} 路線不通，會經過的班次已標出；時刻以臺鐵公布為準。`);
    const asked = mode === 'now' ? `${app.clock.live ? '現在' : '時間軸上的'} ${shortDate(date)} ${hms(by)} 以後` : `${shortDate(date)} ${hms(by)} ${mode === 'dep' ? '以後出發' : '以前抵達'}`, earlier = h('button.link', { type: 'button', onclick: () => { ask.date = date; ask.sec = Math.max(0, by + (mode === 'arr' ? 3600 : -3600)); setMode(mode === 'arr' ? 'arr' : 'dep', true); void find(); } }, mode === 'arr' ? '晚一小時' : '早一小時');
    const head = h('div.list-head', {}, h('span', {}, asked), earlier), shown = list.slice(0, limit), t0 = Math.min(...shown.map((x) => x.g.dep)), t1 = Math.max(...shown.map((x) => x.g.arr));
    const first = [...list].sort(soon)[0], quick = Math.min(...list.map(len)), cheap = Math.min(...list.map((x) => x.price ?? 1e9)), many = list.length > 1, dear = Math.max(...list.map((x) => x.price ?? 0));
    const key = (x: Found) => x.g.rides.map((r, i) => `${x.runs[i].key}:${r.i}`).join(), legs = (x: Found) => x.g.rides.map((r, i) => ({ run: x.runs[i], i: r.i, j: r.j }));
    const items = shown.map((x) => journey(x, { t0, t1, marks: [x === first ? (mode === 'arr' ? '最晚出發' : '最早到') : '', many && len(x) === quick ? '最快' : '', many && x.price === cheap && cheap < dear ? '最便宜' : ''].filter(Boolean), open: opened === key(x), toggle: (on) => { opened = on ? key(x) : ''; app.route(legs(x)); }, see: () => { app.sheet(1); setTimeout(() => app.route(legs(x), true), phone() ? 240 : 0); }, date }));
    out.replaceChildren(...(tell.length ? [h('p.banner.alert', {}, ...tell)] : []), head, items.length ? h('ol', {}, ...items) : h('p.empty', {}, ask.direct || ask.card ? '照目前的條件找不到班次。取消「只看直達」或「可用電子票證」再試。' : `${shortDate(date)} 這段時間到不了，或要轉乘四次以上。換個時間或日期試試。`), list.length > limit ? h('button.second.more', { type: 'button', onclick: () => { limit += 8; void find(); } }, `再看 ${Math.min(8, list.length - limit)} 個`) : '');
    const top = shown.find((x) => opened === key(x)) ?? shown[0]; app.route(top ? legs(top) : null, fit); if (fit) remember(a, b);
  };

  /** One way to get there: times, a bar on the axis all results share, and the details when opened. */
  const journey = (x: Found, o: { t0: number; t1: number; marks: string[]; open: boolean; toggle: (on: boolean) => void; see: () => void; date: string }) => {
    const { g } = x, n = g.rides.length - 1, pct = (t: number) => ((t - o.t0) / Math.max(1, o.t1 - o.t0)) * 100, over = (t: number) => (t >= 86400 ? h('sup', { title: '隔天' }, '隔天') : t < 0 ? h('sup', { title: '前一天' }, '前一天') : '');
    const lateness = (i: number) => (app.data.liveOn && app.control.reported(x.runs[i]) ? app.control.lateMinutes(x.runs[i]) : null), cut = g.rides.some((r, i) => app.control.incidents.crossing(x.runs[i], r.i, r.j)?.blocked), d0 = lateness(0), lost = app.data.liveOn ? app.control.openAt(x.runs[0], g.rides[0].i) : '', tight = g.rides.some((r, i) => i > 0 && (r.dep - g.rides[i - 1].arr) / 60 - (lateness(i - 1) ?? 0) + (lateness(i) ?? 0) < 3);
    const more = h('div.trip-more', { hidden: !o.open }), fill = () => { if (!more.childElementCount) more.append(...details()); };
    const details = () => [...g.rides.flatMap((r, i) => [...(i ? [h('p.change', {}, `在${app.name(x.runs[i].train.calls[r.i].c)}換車，有 ${Math.round((r.dep - g.rides[i - 1].arr) / 60)} 分鐘`)] : []), ride(x.runs[i], r, lateness(i))]), h('div.actions', {}, h('button.second', { type: 'button', onclick: o.see }, '看整段路線'))];
    const main: HTMLButtonElement = h('button.trip-main', { type: 'button', 'aria-expanded': String(o.open), onclick: () => { const on = more.hidden !== false; for (const li of out.querySelectorAll('.trip-more:not([hidden])')) { (li as HTMLElement).hidden = true; li.previousElementSibling?.setAttribute('aria-expanded', 'false'); } more.hidden = !on; main.setAttribute('aria-expanded', String(on)); if (on) { fill(); main.parentElement!.scrollIntoView({ block: 'nearest' }); } o.toggle(on); } },
      h('span.trip-head', {}, h('b.t', {}, hms(g.dep), over(g.dep)), h('span.dash', {}), h('b.t', {}, hms(g.arr), over(g.arr)), h('span.price', {}, x.price === null ? '票價未列' : `${x.price} 元`)),
      h('span.trip-sub', {}, h('span', {}, `${span(g.arr - g.dep)}，${n ? `轉乘 ${n} 次` : '直達'}`), ...o.marks.map((m) => h('em', {}, m)), cut ? h('span.sev.stop', {}, '路線中斷') : lost && lost !== '前方不通' ? h('span.late', {}, `${OPEN[lost] ?? lost}，開車時間未定`) : d0 !== null && d0 >= 1 ? h('span.late', {}, `目前晚 ${d0} 分，約 ${hms(g.dep + d0 * 60)} 開`) : '', tight && !cut ? h('span.late', {}, '可能接不上') : ''),
      h('span.axis', { 'aria-hidden': 'true' }, ...g.rides.map((r, i) => h('span.leg', { style: `left:${pct(r.dep)}%;width:${Math.max(1.5, pct(r.arr) - pct(r.dep))}%;background:var(--k-${x.runs[i].kind})` }, pct(r.arr) - pct(r.dep) > x.runs[i].train.no.length * 2.4 + 2 ? h('b', {}, x.runs[i].train.no) : ''))));
    if (o.open) fill();
    return h('li', { onmouseenter: () => { if (!filling && matchMedia('(hover: hover)').matches) app.route(g.rides.map((r, i) => ({ run: x.runs[i], i: r.i, j: r.j }))); } }, main, more);
  };
  const lostAt = (run: Run, i: number) => { const w = data.liveOn ? app.control.openAt(run, i) : ''; return w && w !== '前方不通' ? OPEN[w] ?? w : ''; };
  const ride = (run: Run, r: Ride, late: number | null) => {
    const { calls } = run.train, ev = data.events(run.date), cut = app.control.incidents.crossing(run, r.i, r.j), passed = (ev.of.get(run.train.no) ?? []).filter((e) => e.kind === 'overtake' && ev.runs[e.wait].key === run.key && e.wi >= r.i && e.wi < r.j), ok = card(app, run), between = calls.slice(r.i + 1, r.j).filter((c) => !c.pass), end = (i: number, t: number) => h('div.end', {}, h('b.t', {}, hms(t)), h('b', {}, app.name(calls[i].c)), h('span.extra', {}, ...callExtras.slice(0, 1).map((f) => f(app, run, calls[i], i))));
    return h('div.ride', { style: `--k:var(--k-${run.kind})` }, end(r.i, r.dep),
      h('div.ride-mid', {}, h('button.ride-no', { type: 'button', title: '打開這班車', onclick: () => app.selectRun(run, { fly: true }) }, iconSvg(run.kind, 16), h('b.no', {}, run.train.no), h('span', {}, data.rolling.of(run).src === 'official' ? data.rolling.sets[data.rolling.of(run).id].name : app.data.typeName(run.train.cls).replace(/\(.*\)/, ''))),
        cut ? h('p', {}, h(`span.sev.${cut.blocked ? 'stop' : 'heavy'}`, {}, cut.blocked ? '路線中斷' : '受影響'), ` 會經過${app.name(cut.stations[0])}–${app.name(cut.stations.at(-1)!)}，${cut.blocked ? `目前路線不通${typeof cut.alert.expect === 'number' ? `，公告預計 ${hms(((cut.alert.expect - msOf(at.date, 0)) / 1000 + 86400 * 2) % 86400)} 恢復` : ''}，可能無法照時刻表抵達` : '公告指出這段有狀況，可能延誤'}`) : '',
        lostAt(run, r.i) ? h('p', {}, h('span.late', {}, `${lostAt(run, r.i)}，時間未定`)) : late !== null ? h('p', {}, late >= 1 ? h('span.late', {}, `目前晚 ${late} 分`) : h('span.ok', {}, '目前準點')) : '',
        h('p', {}, `${between.length ? `中途停 ${between.length} 站` : '中途不停'}，${passed.length ? `在${passed.map((e) => `${app.name(e.c)}讓 ${ev.runs[e.go].train.no} 次`).join('、')}` : '不會被超車'}。${ok === 'no' ? '不能用電子票證或 TPASS。' : ok === 'yes' ? '可用電子票證、TPASS。' : '專開列車，購票與電子票證請先問車站。'}`)),
      end(r.j, r.arr));
  };

  app.open('乘車查詢', h('form.trip', { onsubmit: (e: Event) => e.preventDefault() }, h('div.od', {}, h('label.od-row', {}, h('span', {}, '從'), ia), h('label.od-row', {}, h('span', {}, '到'), ib), swap), picker, setup, out, source),
    { id: 'trip', tick: () => { if (ask.a && ask.b && stops !== app.control.stopsKey()) void find(); else if (!filling && ask.mode === 'now' && ask.a && ask.b && (at.date !== app.clock.date || app.clock.sec < at.from - 1 || app.clock.sec > at.from + 60) && !out.matches(':hover, :focus-within')) void find(); } });
  setMode(ask.mode, true); show(); void find(typeof preset === 'string' || (!!preset && !!ask.a && !!ask.b));
  void getJson<Rules>('ticket-rules.json').then((x) => { rules ??= x; source.replaceChildren('票價是全票，取自政府開放資料；轉乘以分段購票合計，預留 5 分鐘換車。班次依表定時刻計算，誤點另外標示。', x.fare, x.tpass, ' ', h('a', { href: x.url, target: '_blank', rel: 'noopener' }, `臺鐵電子票證規定（${x.checked} 查核）`)); }).catch(() => {});
  // with a mouse the next thing to do is type; on a touch screen leave the map in view
  if ((!ask.a || !ask.b) && matchMedia('(hover: hover)').matches) box[ask.a ? 'b' : 'a'].focus();
}
