// TRA operations notices (營運通阻) from TDX: a short bar over the map, the full text in a panel, and the notes on train and station pages.
import { h } from './dom.ts';
import type { App } from './app.ts';
import { dateOf } from './clock.ts';
import type { Run } from './data.ts';
import type { Alert } from '../../shared/tdx.ts';

const clock = (ms: number | null) => { if (ms === null) return ''; const d = new Date(ms + 288e5).toISOString(); return `${+d.slice(5, 7)}/${+d.slice(8, 10)} ${d.slice(11, 16)}`; };
/** The one word that says how bad it is; also used for the bar's colour. */
export function severity(a: Alert, now = Date.now()): { word: string; tone: 'stop' | 'heavy' | 'mid' | 'light' } {
  if (a.start !== null && a.start > now) return { word: '預告', tone: 'light' };
  if (a.status === 0) return { word: '營運停止', tone: 'stop' };
  if (a.cancelled.length) return { word: '停駛', tone: 'stop' };
  if (a.partial.length) return { word: '部分停駛', tone: 'heavy' };
  return a.level === 1 ? { word: '重度影響', tone: 'heavy' } : a.level === 2 ? { word: '中度影響', tone: 'mid' } : a.level === 3 ? { word: '輕度影響', tone: 'light' } : { word: '公告', tone: 'mid' };
}
const tag = (a: Alert) => { const s = severity(a); return h(`span.sev.${s.tone}`, {}, s.word); };

/** The bar over the map. It is not in the page at all while there is no notice. */
export function noticeBar(app: App) {
  let sig = '', open = false;
  const el = h('section.notices', { 'aria-label': '臺鐵營運公告', hidden: true });
  const fill = (list: Alert[]) => {
    const [top, ...rest] = list;
    el.replaceChildren(
      h('div.notice-top', {}, tag(top), h('button.notice-title', { type: 'button', onclick: () => noticePanel(app, top.id) }, top.title),
        rest.length ? h('button.notice-more', { type: 'button', 'aria-expanded': String(open), onclick: () => { open = !open; fill(list); } }, open ? '收合' : `另有 ${rest.length} 則`) : null),
      open && rest.length ? h('ul.notice-list', {}, ...rest.map((a) => h('li', {}, tag(a), h('button.notice-title', { type: 'button', onclick: () => noticePanel(app, a.id) }, a.title)))) : '');
  };
  return {
    el,
    update() {
      const list = app.control.current(), s = list.map((a) => `${a.id}${a.updated}`).join() + open;
      if (s === sig) return;
      sig = s; el.hidden = !list.length; document.body.classList.toggle('has-notice', list.length > 0);
      if (list.length) fill(list); else el.replaceChildren();
    },
  };
}

function trainButtons(app: App, a: Alert) {
  const today = dateOf(Date.now());
  return a.trains.map((no) => { const r = app.data.find(today, no), off = a.cancelled.includes(no), part = a.partial.includes(no), label = `${no}${off ? ' 停駛' : part ? ' 部分停駛' : ''}`; return r ? h(`button.chip${off ? '.off' : ''}`, { type: 'button', onclick: () => app.selectRun(r, { fly: true }) }, label) : h('span.chip', {}, label); });
}
function article(app: App, a: Alert, focus: boolean) {
  const row = (k: string, ...v: (Node | string | null)[]) => (v.some((x) => x) ? h('div', {}, h('dt', {}, k), h('dd', {}, ...v)) : null);
  const when = a.start !== null || a.end !== null ? `${clock(a.start) || '即日'} 起${a.end !== null ? `，至 ${clock(a.end)}` : ''}` : '';
  const dir = ['南下', '北上', '雙向'][a.direction] ?? '';
  const stations = a.stations.map((c) => (app.data.net.stations.has(c) ? h('button.chip', { type: 'button', onclick: () => app.selectStation(c, { fly: true }) }, app.name(c)) : h('span.chip', {}, c)));
  const sections = a.sections.map((s) => `${s.an || app.name(s.a)}–${s.bn || app.name(s.b)}${s.note ? `（${s.note}）` : ''}`).join('、');
  return h('details.notice', { open: focus, id: `notice-${a.id}` },
    h('summary', {}, tag(a), h('b', {}, a.title)),
    h('p.meta', {}, [a.published !== null ? `${clock(a.published)} 發布` : '', when, dir && `方向：${dir}`].filter(Boolean).join('，')),
    a.text ? h('p.full', {}, a.text) : null,
    h('dl', {}, row('影響說明', a.effect || null), row('原因', a.reason || null), row('路線', a.lines.join('、') || null), row('區間', sections || null),
      row('車站', ...(stations.length ? stations : [null])), row('車次', ...(a.trains.length ? trainButtons(app, a) : [null]))),
    a.url ? h('p', {}, h('a', { href: a.url, target: '_blank', rel: 'noopener' }, '臺鐵原始公告')) : null);
}
export function noticePanel(app: App, focus?: string) {
  const c = app.control, list = c.current(), n = c.notices;
  const body = h('div.notices-panel', {},
    list.length ? h('div', {}, ...list.map((a, i) => article(app, a, focus ? a.id === focus : i === 0))) : h('p.empty', {}, app.live.kind === 'none' ? '填入 TDX 金鑰才能收到臺鐵營運公告。' : app.clock.live ? '目前沒有臺鐵營運公告。' : '把時間軸拉回現在才會顯示營運公告。'),
    h('p.note', {}, `資料來源：TDX 臺鐵營運通阻${n ? `，${clock(n.got)} 取得` : ''}。只有公告文字明確寫出停駛的車次，才會從地圖上拿掉；寫「受影響」的車次照常顯示。${c.noticeError ? `上次查詢失敗：${c.noticeError}。` : ''}`));
  app.open('營運公告', body, { id: 'notices' });
  if (focus) requestAnimationFrame(() => document.getElementById(`notice-${focus}`)?.scrollIntoView({ block: 'nearest' }));
}
/** On a train page: whether a notice stops it, and the notices that name it. */
export function trainNotices(app: App, run: Run): HTMLElement | null {
  const list = app.control.forTrain(run);
  if (!list.length) return null;
  const off = app.control.cancelled(run), part = app.control.partly(run);
  return h('div.notice-box', {}, h('p', {}, h(`span.sev.${off ? 'stop' : 'heavy'}`, {}, off ? '停駛' : part ? '部分停駛' : '受影響'), ` 臺鐵公告${off ? '今天這班車停駛，不建議搭乘' : part ? '這班車部分區間停駛' : '提到這班車'}。`),
    h('details', {}, h('summary', {}, `相關公告 ${list.length} 則`), ...list.map((a) => h('button.link', { type: 'button', onclick: () => noticePanel(app, a.id) }, a.title))));
}
export function stationNotices(app: App, code: string): HTMLElement | null {
  const list = app.control.forStation(code);
  if (!list.length) return null;
  return h('div.notice-box', {}, h('details', {}, h('summary', {}, h(`span.sev.${severity(list[0]).tone}`, {}, severity(list[0]).word), ` 與本站有關的公告 ${list.length} 則`), ...list.map((a) => h('button.link', { type: 'button', onclick: () => noticePanel(app, a.id) }, a.title))));
}
