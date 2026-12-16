import { h } from './dom.ts';
import { basis, type App } from './app.ts';
import { kindInfo, type Run } from './data.ts';
import { iconSvg } from './macro.ts';
import { shift, shortDate } from './clock.ts';
import { hms, locate, type Call } from '../../shared/engine.ts';
import { stationNotices, trainNotices } from './notices.ts';

/** Trains the official timetable marks as extra (加班車). */
export const extraTag = (run: Run) => (run.train.flags.includes('X') ? h('span.tag', { title: '臺鐵時刻表標記為加班車' }, '加班') : null);

const toggle = (label: string, on: boolean, f: (v: boolean) => void) => h('label.switch', {}, h('input', { type: 'checkbox', checked: on, onchange: (e: Event) => f((e.target as HTMLInputElement).checked) }), label);
let showPass = false;
/** Extra cells other modules can add to a train's stop rows (platform, overtakes). */
export const callExtras: ((app: App, run: Run, call: Call, index: number) => Node | null)[] = [];
export const runExtras: ((app: App, run: Run) => Node | null)[] = [];

export function trainPanel(app: App, run: Run) {
  const { train } = run, k = kindInfo.get(run.kind)!, first = train.calls[0], last = train.calls.at(-1)!, state = h('p.state'), list = h('ol.calls'), notes = h('div');
  let noticeSig = '';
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
    h('div.train-head', {}, iconSvg(run.kind, 34), h('div', {}, h('strong.no', { style: `color:var(--k-${run.kind})` }, train.no), h('span', {}, app.data.typeName(train.cls)), extraTag(run)), follow),
    h('p.route', {}, `${app.name(first.c)} ${hms(first.dep)} 開，${hms(last.arr)} 到${app.name(last.c)}`), state,
    run.note ? h('p.note', {}, run.note) : null, notes, ...runExtras.map((f) => f(app, run)),
    h('div.list-head', {}, toggle('顯示通過站', showPass, (v) => { showPass = v; fill(); }), h('span', {}, basis('official'), ' 停靠　', basis('estimate'), ' 通過')), list);
  const tick = () => {
    sync();
    const sec = app.clock.sec + (run.date === app.clock.date ? 0 : run.date === shift(app.clock.date, -1) ? 86400 : NaN), delay = app.delayOf(run), w = Number.isNaN(sec) ? null : locate(train, sec - delay);
    // held back from a closed line: standing, at a guessed place; the delay shown is TRA's own, not the hold
    const held = app.control.held(run), still = held || app.control.stuckNow(run), told = app.control.reportedMinutes(run);
    const quiet = app.control.silentText(run), stood = !held && app.control.stillFor(run) >= 3 ? `。臺鐵看板顯示它停在原地 ${app.control.stillFor(run)} 分鐘，誤點還在增加` : '';
    const late = held ? `${quiet ? '' : '，受阻'}，位置為推估${told && !quiet ? `，臺鐵回報晚 ${told} 分` : ''}${quiet ? `。${quiet}` : ''}` : app.control.reported(run) ? (delay >= 60 ? `，晚 ${Math.round(delay / 60)} 分${stood}` : '，準點') : '';
    const sig = `${app.control.notices?.got}|${app.clock.live}`; if (sig !== noticeSig) { noticeSig = sig; notes.replaceChildren(trainNotices(app, run) ?? ''); }
    state.textContent = app.control.cancelled(run) ? '依臺鐵公告，今天停駛' : Number.isNaN(sec) ? `${shortDate(run.date)} 的班次` : !w ? (sec < train.start ? `還沒發車，${hms(first.dep)} 從${app.name(first.c)}出發` : '已抵達終點') : w.kind === 'stop' ? `停在${app.name(train.calls[w.at].c)}${late}` : `${still ? '停在' : ''}${app.name(train.calls[w.from].c)}與${app.name(train.calls[w.from + 1].c)}之間${still ? '' : `，時速約 ${Math.round(w.speed * 3.6)} 公里`}${late}`;
    for (const r of rows) { r.el.classList.toggle('past', !!w && (w.kind === 'run' ? r.i <= w.from : r.i < w.at)); r.el.classList.toggle('here', !!w && w.kind === 'stop' && r.i === w.at); }
  };
  tick();
  app.open(`${train.no} 次`, body, { id: `train:${run.key}`, tick, onclose: () => { app.follow = false; app.selectRun(null); } });
}

export const stationExtras: ((app: App, code: string) => Node | null)[] = [];
export function stationPanel(app: App, code: string) {
  const st = app.data.net.stations.get(code)!, list = h('div.board'), notes = h('div');
  let pass = false, sig = '';
  const fill = () => {
    const now = app.clock.sec, date = app.clock.date, live = app.data.liveOn;
    // With live data a late train stays on the board until it really leaves; it is sorted by when it is expected.
    const rows = ([[date, 0], [shift(date, -1), 86400]] as const).flatMap(([d, add]) => app.data.day(d).flatMap((run) => run.train.calls.flatMap((c, i) => {
      if (c.c !== code || (c.pass && !pass)) return [];
      // a train held back from a closed line stays on the board past its time: when it comes, nobody knows yet
      const end = i === run.train.calls.length - 1, t = (end ? c.arr : c.dep) - add, m = app.control.incidents.meet(run), held = !!m?.s.blocked && i >= m.i0 && app.control.heldFor(run) > 0;
      const seen = app.control.reported(run), delay = seen || held ? Math.round(app.delayOf(run) / 60) * 60 : 0, est = t + delay;
      return est >= now - 60 ? [{ run, c, i, t, est, seen, delay, end, held, begin: run.train.start - add, off: app.control.cancelled(run) || app.control.offAt(run).includes(code) }] : [];
    }))).sort((a, b) => a.est - b.est || a.t - b.t).slice(0, 60);
    const status = (r: (typeof rows)[number]) => r.off ? h('span.off', {}, '停駛') : r.held ? h('span.late', { title: '預定經過的區間目前路線不通，到站時間未定' }, '受阻') : app.control.stuckNow(r.run) && r.est >= now ? h('span.late', { title: '列車停在原地，誤點持續增加' }, `停車中 晚${r.delay / 60}分`) : !r.seen ? (live && now < r.begin ? h('span.muted', {}, '未發車') : '') : r.est < now ? h('span.muted', {}, r.c.pass ? '已通過' : '已離站') : r.delay >= 60 ? h('span.late', { title: `預計 ${hms(r.est % 86400).slice(0, 5)}，晚 ${r.delay / 60} 分` }, hms(r.est % 86400).slice(0, 5), h('small', {}, ` 晚${r.delay / 60}分`)) : h('span.ok', {}, '準點');
    list.replaceChildren(rows.length ? h('table', {}, h('thead', {}, h('tr', {}, ...['表定', '車次', '往', live ? '即時' : '', ''].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, ...rows.map((r) => h(`tr${r.c.pass ? '.pass' : ''}${r.off ? '.cancel' : ''}`, { tabIndex: 0, onclick: () => app.selectRun(r.run, { fly: true }), onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') app.selectRun(r.run, { fly: true }); } },
        h('td.t', {}, hms(r.end ? r.c.arr : r.c.dep)), h('td', {}, iconSvg(r.run.kind, 14), ' ', h('b.no', { style: `color:var(--k-${r.run.kind})` }, r.run.train.no), extraTag(r.run)),
        h('td', {}, r.end ? '終點' : app.name(r.run.train.calls.at(-1)!.c)), h('td.live', {}, live ? status(r) : ''), h('td.extra', {}, r.c.pass ? '通過' : '', ...callExtras.map((f) => f(app, r.run, r.c, r.i))))))) : h('p.empty', {}, `${shortDate(date)} 這個時間之後沒有列車。把時間軸往前拉可以看更早的班次。`));
    notes.replaceChildren(stationNotices(app, code) ?? '');
  };
  app.open(`${st.n}站`, h('div.station', {},
    h('p.route', {}, st.en), notes, ...stationExtras.map((f) => f(app, code)),
    h('div.list-head', {}, toggle('顯示通過列車', pass, (v) => { pass = v; sig = ''; tick(); }), h('span', {}, basis('official'), ' 停靠　', basis('estimate'), ' 通過')), list),
    { id: `station:${code}`, tick: () => tick() });
  // Refilled when the minute moves on, when new live data or notices arrive, and every 20 s while delays glide.
  const tick = () => { const s = `${app.clock.date}|${Math.floor(app.clock.sec / (app.data.liveOn ? 20 : 60))}|${app.liveState?.got}|${app.control.notices?.got}|${app.data.liveOn}`; if (s !== sig) { sig = s; fill(); } };
  tick();
}

export function searchBox(app: App): HTMLElement {
  const box = h('div.results', { role: 'listbox', hidden: true }), input = h('input', { type: 'search', placeholder: '車次或站名', 'aria-label': '搜尋車次或站名', autocomplete: 'off', enterkeyhint: 'search' });
  const hide = () => { box.hidden = true; };
  const item = (f: () => void, ...kids: (Node | string)[]) => h('button', { type: 'button', role: 'option', onclick: () => { f(); hide(); input.blur(); } }, ...kids);
  const fill = () => {
    const q = input.value.trim().replace(/台/g, '臺');
    if (!q) return hide();
    const runs = /^\d+$/.test(q) ? app.data.day(app.clock.date).filter((r) => r.train.no.startsWith(q)).map((r) => app.data.pick(app.clock.date, app.clock.sec, r.train.no, app.delayOf) ?? r).sort((a, b) => a.train.no.length - b.train.no.length || +a.train.no - +b.train.no).slice(0, 8) : [];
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
