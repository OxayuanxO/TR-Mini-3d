import { h } from './dom.ts';
import { basis, type App } from './app.ts';
import { kindInfo, type Run } from './data.ts';
import { fullName } from './rolling.ts';
import { iconSvg } from './macro.ts';
import { shift, shortDate } from './clock.ts';
import { hms, locate, type Call } from '../../shared/engine.ts';
import { stationNotices, trainNotices } from './notices.ts';
import { plain, tripPanel } from './trip.ts';
import { spotPanel } from './spot.ts';
import { markOf, markTag, star } from './special.ts';


const toggle = (label: string, on: boolean, f: (v: boolean) => void) => h('label.switch', {}, h('input', { type: 'checkbox', checked: on, onchange: (e: Event) => f((e.target as HTMLInputElement).checked) }), label);
/** 觀光, 專開 or 加班, where the train is one. */
export const special = (app: App, run: Run) => { const m = markOf(app, run); return m && markTag(m); };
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
  // following, looking closely and riding along need a train that is on the map now
  const seeing = [follow, h('button.second', { type: 'button', onclick: () => app.selectRun(run, { near: true, panel: false }) }, '近看列車'), h('button.second', { type: 'button', onclick: () => app.ride(run) }, '進駕駛室')];
  const body = h('div.train', {},
    h('div.train-head', {}, iconSvg(run.kind, 34), h('div', {}, h('strong.no', { style: `color:var(--k-${run.kind})` }, train.no), h('span', {}, app.data.typeName(train.cls)), special(app, run))),
    h('p.route', {}, `${app.name(first.c)} ${hms(first.dep)} 開，${hms(last.arr)} 到${app.name(last.c)}`), state, h('div.actions', {}, ...seeing, h('button.second', { type: 'button', onclick: () => { app.selected = run.key; app.showCourse(); } }, '看整條路線')), stockRow(app, run),
    run.note ? h('p.note', {}, run.note) : null, notes, ...runExtras.map((f) => f(app, run)),
    h('div.list-head', {}, toggle('顯示通過站', showPass, (v) => { showPass = v; fill(); }), h('span', {}, basis('official'), ' 停靠　', basis('estimate'), ' 通過')), list);
  const tick = () => {
    sync();
    const sec = app.clock.sec + (run.date === app.clock.date ? 0 : run.date === shift(app.clock.date, -1) ? 86400 : NaN), delay = app.delayOf(run), w = Number.isNaN(sec) ? null : locate(train, sec - delay);
    // held back from a closed line: standing, at a guessed place; the delay shown is TRA's own, not the hold
    const held = app.control.held(run), still = held || app.control.unsure(run) > 0 || app.control.stuckNow(run), told = app.control.reportedMinutes(run);
    const quiet = app.control.silentText(run), wait = held ? 0 : app.control.unsure(run), stood = !held && app.control.stillFor(run) >= 3 ? `。臺鐵看板顯示它停在原地 ${app.control.stillFor(run)} 分鐘，誤點還在增加` : '';
    const late = held ? `${quiet ? '' : '，受阻'}，位置為推估${told && !quiet ? `，臺鐵回報晚 ${told} 分` : ''}${quiet ? `。${quiet}` : ''}` : wait ? `，臺鐵看板 ${wait} 分鐘沒有更新，先停在這裡等回報` : app.control.reported(run) ? (told! > 0 ? `，晚 ${told} 分${stood}` : '，準點') : '';
    const sig = `${app.control.notices?.got}|${app.clock.live}`; if (sig !== noticeSig) { noticeSig = sig; notes.replaceChildren(trainNotices(app, run) ?? ''); }
    const cut = app.control.cutAt(run), done = app.control.ended(run), from = cut > 0 ? `臺鐵車站看板標示${app.name(train.calls[cut].c)}起取消` : '';
    state.textContent = app.control.cancelled(run) ? (cut === 0 ? '依臺鐵車站看板，今天停駛' : '依臺鐵公告，今天停駛') : done || (from && held) ? `${from}${held && !done ? '，位置為推估' : ''}` : Number.isNaN(sec) ? `${shortDate(run.date)} 的班次` : !w ? (sec < train.start ? `還沒發車，${hms(first.dep)} 從${app.name(first.c)}出發` : '已抵達終點') : w.kind === 'stop' ? `停在${app.name(train.calls[w.at].c)}${late}` : `${still ? '停在' : ''}${app.name(train.calls[w.from].c)}與${app.name(train.calls[w.from + 1].c)}之間${still ? '' : `，時速約 ${Math.round(w.speed * app.control.rateOf(run) * 3.6)} 公里`}${late}`;
    const there = !!w && !app.control.cancelled(run) && !done; for (const b of seeing) { b.disabled = !there; b.title = there ? '' : '這班車現在不在路上'; }
    for (const r of rows) { r.el.classList.toggle('cut', cut >= 0 && r.i >= cut); r.el.classList.toggle('past', done ? r.i < cut : !!w && (w.kind === 'run' ? r.i <= w.from : r.i < w.at)); r.el.classList.toggle('here', !done && !!w && w.kind === 'stop' && r.i === w.at); }
  };
  tick();
  app.open(`${train.no} 次`, body, { id: `train:${run.key}`, tick, onclose: () => { app.follow = false; app.selectRun(null); } });
}

/** Which train it is drawn as, how sure that is, and a way to change it. */
function stockRow(app: App, run: Run): HTMLElement {
  const { rolling } = app.data, box = h('div.stock');
  const fill = () => {
    const c = rolling.of(run), set = rolling.sets[c.id], art = h('button.stock-art', { type: 'button', title: '在車輛圖鑑打開', onclick: () => app.gallery(c.id) }), change = h('details.change-stock', {}, h('summary', {}, '更換車型'));
    const pick = h('select', { 'aria-label': '車型', onchange: () => { rolling.choose(run.train.no, pick.value || null); fill(); } }, h('option', { value: '' }, `依規則（${fullName(rolling.sets[rolling.guess(run).id])}）`), ...[...new Set(Object.values(rolling.sets).map((s) => s.group))].map((g) => h('optgroup', { label: g }, ...Object.entries(rolling.sets).filter(([, s]) => s.group === g).map(([k, s]) => h('option', { value: k, selected: c.src === 'manual' && k === c.id }, fullName(s))))));
    change.append(pick, h('p.note', {}, `${run.train.no} 次每天都會照這個選擇顯示，只存在這個瀏覽器。`));
    box.replaceChildren(art, h('p', {}, h('b', {}, set.name), ' ', basis(c.src), h('span.note', {}, c.src === 'official' ? '，節數為推估' : `，${c.why}`)), set.tone ? h('p', {}, h('b', {}, set.tone), ...(c.tone ? [' ', basis('estimate'), h('span.note', {}, `，${c.tone}。當天實際派哪一組，臺鐵沒有公布。`)] : [])) : '', change);
    // the pictures need the 3D code; on a slow or metered line they wait until it is there anyway
    const net = (navigator as { connection?: { saveData?: boolean } }).connection; if (app.micro || !net?.saveData) void import('./sprites.ts').then((m) => art.replaceChildren(m.strip(set, 314, 4.4))).catch(() => art.remove());
  };
  fill(); return box;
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
      const end = i === run.train.calls.length - 1, t = (end ? c.arr : c.dep) - add, m = app.control.incidents.meet(run), held = !!m?.s.blocked && i >= m.i0 && app.control.heldFor(run) > 0, ahead = !held && app.control.openAt(run, i) === '前方不通', cut = app.control.cutAt(run);
      // a train that ends early or went silent is as late as TRA last said; how long it has been waiting on the map is not a delay
      const off = app.control.cancelled(run) || (cut >= 0 && i >= cut) || app.control.offAt(run).includes(code), quiet = !held && !off && app.control.silent(run) > 0, seen = app.control.reported(run), told = cut >= 0 || quiet || app.control.unsure(run) > 0, delay = told ? (app.control.reportedMinutes(run) ?? 0) * 60 : seen || held ? app.control.lateMinutes(run) * 60 : 0, est = t + (quiet ? Math.max(delay, app.delayOf(run)) : delay);
      return est >= now - 60 ? [{ run, c, i, t, est, seen, delay, end, held, ahead, quiet, begin: run.train.start - add, off }] : [];
    }))).sort((a, b) => a.est - b.est || a.t - b.t).slice(0, 60);
    const status = (r: (typeof rows)[number]) => r.off ? h('span.off', {}, '停駛') : r.held ? h('span.late', { title: '預定經過的區間目前路線不通，到站時間未定' }, '受阻') : r.ahead ? h('span.late', { title: '它到這裡之前要經過目前不通的區間，時間未定' }, '前方不通') : r.quiet && r.est >= now ? h('span.late', { title: app.control.silentText(r.run) }, '沒有更新') : app.control.stuckNow(r.run) && r.est >= now ? h('span.late', { title: '列車停在原地，誤點持續增加' }, `停車中 晚${r.delay / 60}分`) : !r.seen ? (live && now < r.begin ? h('span.muted', {}, '未發車') : '') : r.est < now ? h('span.muted', {}, r.c.pass ? '已通過' : '已離站') : r.delay >= 60 ? h('span.late', { title: `預計 ${hms(r.est % 86400).slice(0, 5)}，晚 ${r.delay / 60} 分` }, hms(r.est % 86400).slice(0, 5), h('small', {}, ` 晚${r.delay / 60}分`)) : h('span.ok', {}, '準點');
    list.replaceChildren(rows.length ? h('table', {}, h('thead', {}, h('tr', {}, ...['表定', '車次', '往', live ? '即時' : '', ''].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, ...rows.map((r) => h(`tr${r.c.pass ? '.pass' : ''}${r.off ? '.cancel' : ''}`, { tabIndex: 0, onclick: () => app.selectRun(r.run, { fly: true }), onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') app.selectRun(r.run, { fly: true }); } },
        h('td.t', {}, hms(r.end ? r.c.arr : r.c.dep)), h('td', {}, iconSvg(r.run.kind, 14), ' ', h('b.no', { style: `color:var(--k-${r.run.kind})` }, r.run.train.no), special(app, r.run)),
        h('td', {}, r.end ? '終點' : app.name(r.run.train.calls.at(-1)!.c)), h('td.live', {}, live ? status(r) : ''), h('td.extra', {}, r.c.pass ? '通過' : '', ...callExtras.map((f) => f(app, r.run, r.c, r.i))))))) : h('p.empty', {}, `${shortDate(date)} 這個時間之後沒有列車。把時間軸往前拉可以看更早的班次。`));
    notes.replaceChildren(stationNotices(app, code) ?? '');
  };
  app.open(`${st.n}站`, h('div.station', {},
    h('p.route', {}, st.en), h('div.actions', {}, h('button.second', { type: 'button', onclick: () => tripPanel(app, { a: code }) }, '從這站出發'), h('button.second', { type: 'button', onclick: () => tripPanel(app, { b: code }) }, '到這站'), h('button.second', { type: 'button', onclick: () => spotPanel(app, { a: code }) }, '在這裡拍車')), notes, ...stationExtras.map((f) => f(app, code)),
    h('div.list-head', {}, toggle('顯示通過列車', pass, (v) => { pass = v; sig = ''; tick(); }), h('span', {}, basis('official'), ' 停靠　', basis('estimate'), ' 通過')), list),
    { id: `station:${code}`, tick: () => tick() });
  // Refilled when the minute moves on, when new live data or notices arrive, and every 20 s while delays glide.
  const tick = () => { const s = `${app.clock.date}|${Math.floor(app.clock.sec / (app.data.liveOn ? 20 : 60))}|${app.liveState?.got}|${app.control.notices?.got}|${app.data.liveOn}`; if (s !== sig) { sig = s; fill(); } };
  tick();
}

export function searchBox(app: App): HTMLElement {
  const box = h('div.results', { role: 'listbox', hidden: true }), input = h('input', { type: 'search', placeholder: '車次、站名或臺北到花蓮', title: '按 / 可以直接跳到這裡', 'aria-label': '搜尋車次、站名或起訖站', autocomplete: 'off', enterkeyhint: 'search' });
  const hide = () => { box.hidden = true; };
  const item = (f: () => void, ...kids: (Node | string)[]) => h('button', { type: 'button', role: 'option', onclick: () => { f(); hide(); input.blur(); } }, ...kids);
  const fill = () => {
    const q = input.value.trim().replace(/台/g, '臺');
    if (!q) return hide();
    // "臺北到花蓮" or "台北 花蓮" goes straight to 乘車查詢
    const pair = /^(\D+?)(?:\s*(?:到|往|至|-|→|>)\s*|\s+)(\D+)$/.exec(q)?.slice(1).map((x) => app.data.net.data.stations.find((s) => !s.signal && s.n === plain(x)));
    if (pair?.[0] && pair[1] && pair[0] !== pair[1]) { const [x, y] = pair; box.replaceChildren(item(() => { tripPanel(app, { a: x.c, b: y!.c }); input.value = ''; }, h('b', {}, `${x.n}到${y!.n}`), h('span', {}, '乘車查詢'))); box.hidden = false; return; }
    const runs = /^\d+$/.test(q) ? app.data.day(app.clock.date).filter((r) => r.train.no.startsWith(q)).map((r) => app.data.pick(app.clock.date, app.clock.sec, r.train.no, app.delayOf) ?? r).sort((a, b) => a.train.no.length - b.train.no.length || +a.train.no - +b.train.no).slice(0, 8) : [];
    const sts = /^\d+$/.test(q) ? [] : app.data.net.data.stations.filter((s) => !s.signal && (s.n.includes(q) || s.en.toLowerCase().includes(q.toLowerCase()))).sort((a, b) => a.n.indexOf(q) - b.n.indexOf(q) || a.n.length - b.n.length).slice(0, 8);
    box.replaceChildren(...runs.map((r) => item(() => app.selectRun(r, { fly: true }), iconSvg(r.kind, 16), h('b.no', {}, r.train.no), h('span', {}, `${app.name(r.train.calls[0].c)} ${hms(r.train.calls[0].dep)} 往${app.name(r.train.calls.at(-1)!.c)}`))),
      ...sts.map((s) => item(() => app.selectStation(s.c, { fly: true }), h('b', {}, s.n), h('span', {}, s.en))));
    if (!box.children.length) box.append(h('p.empty', {}, `${shortDate(app.clock.date)} 找不到「${input.value.trim()}」。可以輸入車次數字、站名的一部分，或「臺北到花蓮」。`));
    box.hidden = false;
  };
  input.addEventListener('input', fill); input.addEventListener('focus', fill);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') (box.querySelector('button') as HTMLButtonElement | null)?.click(); if (e.key === 'Escape') hide(); });
  addEventListener('pointerdown', (e) => { if (!(e.target as HTMLElement).closest?.('.search')) hide(); });
  return h('div.search', { role: 'search' }, input, box);
}

export function legend(app: App, kinds: { id: Run['kind']; name: string }[], onspecial: () => void) {
  const counts = new Map<string, HTMLElement>(), el = h('div.legend', { role: 'group', 'aria-label': '車種篩選' }, ...kinds.map((k) => {
    const n = h('b.no', {}, '0'); counts.set(k.id, n);
    const b: HTMLButtonElement = h('button', { type: 'button', 'aria-pressed': 'true', title: `顯示或隱藏${k.name}`, onclick: () => { if (app.hidden.has(k.id)) app.hidden.delete(k.id); else app.hidden.add(k.id); b.setAttribute('aria-pressed', String(!app.hidden.has(k.id))); } }, iconSvg(k.id, 18), h('span', {}, k.name), n);
    return b;
  })), many = h('b.no', {}, '0'), gold = h('button.legend-special', { type: 'button', title: '看今天的特殊車', onclick: onspecial }, star(17), h('span', {}, '特殊車'), many); el.append(gold); counts.set('special', many);
  return { el, update(c: Map<string, number>) { for (const [k, n] of counts) { const v = String(c.get(k) ?? 0); if (n.textContent !== v) n.textContent = v; } } };
}
