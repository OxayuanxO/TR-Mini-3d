import { h } from './dom.ts';
import { basis, type App } from './app.ts';
import { kindInfo, type Run } from './data.ts';
import { iconSvg } from './macro.ts';
import { shift, shortDate } from './clock.ts';
import { hms, locate, type Call } from '../../shared/engine.ts';

const toggle = (label: string, on: boolean, f: (v: boolean) => void) => h('label.switch', {}, h('input', { type: 'checkbox', checked: on, onchange: (e: Event) => f((e.target as HTMLInputElement).checked) }), label);
let showPass = false;
/** Extra cells other modules can add to a train's stop rows (platform, overtakes). */
export const callExtras: ((app: App, run: Run, call: Call, index: number) => Node | null)[] = [];
export const runExtras: ((app: App, run: Run) => Node | null)[] = [];

export function trainPanel(app: App, run: Run) {
  const { train } = run, k = kindInfo.get(run.kind)!, first = train.calls[0], last = train.calls.at(-1)!, state = h('p.state'), list = h('ol.calls');
  const follow = h('button.primary', { type: 'button', onclick: () => { app.follow = !app.follow; if (app.follow) app.selectRun(run, { fly: true, panel: false }); sync(); } });
  const sync = () => { follow.textContent = app.follow && app.selected === run.key ? '停止跟隨' : '跟著這班車'; };
  let rows: { el: HTMLElement; i: number }[] = [];
  const fill = () => {
    rows = [];
    list.replaceChildren(...train.calls.flatMap((c, i) => {
      if (c.pass && !showPass) return [];
      const el = h(c.pass ? 'li.pass' : 'li', {},
        h('button.name', { type: 'button', onclick: () => app.selectStation(c.c, { fly: true }) }, app.name(c.c)),
        h('span.extra', {}, ...callExtras.map((f) => f(app, run, c, i))),
        c.pass ? h('span.t', {}, hms(c.arr)) : h('span.t', {}, i === 0 ? '' : hms(c.arr)), h('span.t', {}, c.pass ? '通過' : i === train.calls.length - 1 ? '' : hms(c.dep)));
      rows.push({ el, i });
      return [el];
    }));
  };
  fill();
  const body = h('div.train', {},
    h('div.train-head', {}, iconSvg(run.kind, 34), h('div', {}, h('strong.no', { style: `color:${k.color}` }, train.no), h('span', {}, app.data.typeName(train.cls))), follow),
    h('p.route', {}, `${app.name(first.c)} ${hms(first.dep)} 開，${hms(last.arr)} 到${app.name(last.c)}`), state,
    run.note ? h('p.note', {}, run.note) : null, ...runExtras.map((f) => f(app, run)),
    h('div.list-head', {}, toggle('顯示通過站', showPass, (v) => { showPass = v; fill(); }), h('span', {}, basis('official'), ' 停靠　', basis('estimate'), ' 通過')), list);
  const tick = () => {
    sync();
    const sec = app.clock.sec + (run.date === app.clock.date ? 0 : run.date === shift(app.clock.date, -1) ? 86400 : NaN), delay = app.delayOf(run), w = Number.isNaN(sec) ? null : locate(train, sec - delay);
    const late = app.data.liveOn && app.liveState?.trains[train.no] ? (delay ? `，晚 ${Math.round(delay / 60)} 分` : '，準點') : '';
    state.textContent = Number.isNaN(sec) ? `${shortDate(run.date)} 的班次` : !w ? (sec < train.start ? `還沒發車，${hms(first.dep)} 從${app.name(first.c)}出發` : '已抵達終點') : w.kind === 'stop' ? `停在${app.name(train.calls[w.at].c)}${late}` : `${app.name(train.calls[w.from].c)}與${app.name(train.calls[w.from + 1].c)}之間，時速約 ${Math.round(w.speed * 3.6)} 公里${late}`;
    for (const r of rows) { r.el.classList.toggle('past', !!w && (w.kind === 'run' ? r.i <= w.from : r.i < w.at)); r.el.classList.toggle('here', !!w && w.kind === 'stop' && r.i === w.at); }
  };
  tick();
  app.open(`${train.no} 次`, body, { id: `train:${run.key}`, tick, onclose: () => { app.follow = false; app.selectRun(null); } });
}

export const stationExtras: ((app: App, code: string) => Node | null)[] = [];
export function stationPanel(app: App, code: string) {
  const st = app.data.net.stations.get(code)!, list = h('div.board');
  let pass = false, from = NaN;
  const fill = () => {
    const now = app.clock.sec, date = app.clock.date;
    from = now;
    const rows = ([[date, 0], [shift(date, -1), 86400]] as const).flatMap(([d, add]) => app.data.day(d).flatMap((run) => run.train.calls.flatMap((c, i) => c.c === code && (pass || !c.pass) && c.dep - add >= now - 60 ? [{ run, c, i, t: c.dep - add }] : []))).sort((a, b) => a.t - b.t).slice(0, 60);
    list.replaceChildren(rows.length ? h('table', {}, h('thead', {}, h('tr', {}, ...['時刻', '車次', '往', ''].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, ...rows.map(({ run, c, i }) => h(c.pass ? 'tr.pass' : 'tr', { tabIndex: 0, onclick: () => app.selectRun(run, { fly: true }), onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') app.selectRun(run, { fly: true }); } },
        h('td.t', {}, hms(i === run.train.calls.length - 1 ? c.arr : c.dep)), h('td', {}, iconSvg(run.kind, 14), ' ', h('b.no', { style: `color:${kindInfo.get(run.kind)!.color}` }, run.train.no)),
        h('td', {}, i === run.train.calls.length - 1 ? '終點' : app.name(run.train.calls.at(-1)!.c)), h('td.extra', {}, c.pass ? '通過' : '', ...callExtras.map((f) => f(app, run, c, i))))))) : h('p.empty', {}, `${shortDate(date)} 這個時間之後沒有列車。把時間軸往前拉可以看更早的班次。`));
  };
  fill();
  app.open(`${st.n}站`, h('div.station', {},
    h('p.route', {}, st.en), ...stationExtras.map((f) => f(app, code)),
    h('div.list-head', {}, toggle('顯示通過列車', pass, (v) => { pass = v; fill(); }), h('span', {}, basis('official'), ' 停靠　', basis('estimate'), ' 通過')), list),
    { id: `station:${code}`, tick: () => { if (Math.abs(app.clock.sec - from) > 60) fill(); } });
}

export function searchBox(app: App): HTMLElement {
  const box = h('div.results', { role: 'listbox', hidden: true }), input = h('input', { type: 'search', placeholder: '車次或站名', 'aria-label': '搜尋車次或站名', autocomplete: 'off', enterkeyhint: 'search' });
  const hide = () => { box.hidden = true; };
  const item = (f: () => void, ...kids: (Node | string)[]) => h('button', { type: 'button', role: 'option', onclick: () => { f(); hide(); input.blur(); } }, ...kids);
  const fill = () => {
    const q = input.value.trim().replace(/台/g, '臺');
    if (!q) return hide();
    const runs = /^\d+$/.test(q) ? app.data.day(app.clock.date).filter((r) => r.train.no.startsWith(q)).sort((a, b) => a.train.no.length - b.train.no.length || +a.train.no - +b.train.no).slice(0, 8) : [];
    const sts = /^\d+$/.test(q) ? [] : app.data.net.data.stations.filter((s) => !s.signal && (s.n.includes(q) || s.en.toLowerCase().includes(q.toLowerCase()))).sort((a, b) => a.n.indexOf(q) - b.n.indexOf(q) || a.n.length - b.n.length).slice(0, 8);
    box.replaceChildren(...runs.map((r) => item(() => app.selectRun(r, { fly: true }), iconSvg(r.kind, 16), h('b.no', {}, r.train.no), h('span', {}, `${app.name(r.train.calls[0].c)} ${hms(r.train.calls[0].dep)} 往${app.name(r.train.calls.at(-1)!.c)}`))),
      ...sts.map((s) => item(() => app.selectStation(s.c, { fly: true }), h('b', {}, s.n), h('span', {}, s.en))));
    if (!box.children.length) box.append(h('p.empty', {}, `${shortDate(app.clock.date)} 找不到「${input.value.trim()}」。可以輸入車次數字，或站名的一部分。`));
    box.hidden = false;
  };
  input.addEventListener('input', fill); input.addEventListener('focus', fill);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') (box.querySelector('button') as HTMLButtonElement | null)?.click(); if (e.key === 'Escape') hide(); });
  addEventListener('pointerdown', (e) => { if (!(e.target as HTMLElement).closest?.('.search')) hide(); });
  return h('div.search', { role: 'search' }, input, box);
}

export function legend(app: App, kinds: { id: Run['kind']; name: string }[]) {
  const counts = new Map<string, HTMLElement>(), el = h('div.legend', { role: 'group', 'aria-label': '車種篩選' }, ...kinds.map((k) => {
    const n = h('b.no', {}, '0'); counts.set(k.id, n);
    const b: HTMLButtonElement = h('button', { type: 'button', 'aria-pressed': 'true', title: `顯示或隱藏${k.name}`, onclick: () => { if (app.hidden.has(k.id)) app.hidden.delete(k.id); else app.hidden.add(k.id); b.setAttribute('aria-pressed', String(!app.hidden.has(k.id))); } }, iconSvg(k.id, 18), h('span', {}, k.name), n);
    return b;
  }));
  return { el, update(c: Map<string, number>) { for (const [k, n] of counts) { const v = String(c.get(k) ?? 0); if (n.textContent !== v) n.textContent = v; } } };
}
