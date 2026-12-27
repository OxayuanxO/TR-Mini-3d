// The page with all notices: every source in its own words, the trains concerned, and what the boards show that no notice speaks of yet.
import { nowMs } from '../core/now.ts';
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import { dateOf } from '../core/clock.ts';
import type { Alert } from '../../../shared/notice.ts';
import { uniq } from '../../../shared/words.ts';
import { hms } from '../../../shared/model/engine.ts';
import type { Hint } from '../../../shared/live.ts';
import type { Event, Said } from './merge.ts';
import { cancelCount, clock, headline, tag } from './notices.ts';
import { hopes, wakeOf } from './aftermath.ts';
import { boardCancels, jamList, stallList } from './boards.ts';

function trainButtons(app: App, a: Alert) {
  const today = dateOf(nowMs());
  return a.trains.map((no) => {
    const r = app.data.pick(today, app.clock.sec, no, app.delayOf),
      off = a.cancelled.includes(no) || (!!r && app.control.cancelled(r)),
      part = a.partial.includes(no),
      label = `${no}${off ? ' 停駛' : part ? ' 部分停駛' : ''}`;
    return r
      ? h(`button.chip${off ? '.off' : ''}`, { type: 'button', onclick: () => app.selectRun(r, { fly: true }) }, label)
      : h('span.chip', {}, label);
  });
}
/** "12/27 的 3117、3122 次" */
const offText = (off: NonNullable<Alert['off']>) =>
  uniq(off.map((x) => x.date))
    .map(
      (d) =>
        `${+d.slice(4, 6)}/${+d.slice(6)} 的 ${uniq(off.filter((x) => x.date === d).map((x) => x.no)).join('、')} 次`,
    )
    .join('，');
function article(app: App, a: Event, focus: boolean) {
  const row = (k: string, ...v: (Node | string | null)[]) =>
    v.some((x) => x) ? h('div', {}, h('dt', {}, k), h('dd', {}, ...v)) : null;
  // a restored notice's "自14:15起" is when service came back
  const from = a.since ?? a.start,
    when =
      a.impact === 'restored'
        ? `${a.began ? `${clock(a.began)} 發生，` : ''}${a.passed ? `公告 ${clock(a.gone)} 撤下` : `${clock(a.since ?? a.updated ?? a.published) || '已'} 恢復`}`
        : from !== null || a.end !== null
          ? `${clock(from) || '即日'} 起${a.openEnd ? '，結束時間未定' : a.end !== null ? `，至 ${clock(a.end)}` : ''}`
          : '';
  const due = app.control.incidents.trains(a).slice(0, 40),
    blocked = app.control.incidents.stretches().some((s) => s.alert.id === a.id && s.blocked);
  const dir = ['南下', '北上', '雙向'][a.direction] ?? '',
    spread = app.control.incidents.where(a).flatMap((x) =>
      x.length < 30
        ? x.flatMap((c) => {
            const s = app.data.net.stations.get(c);
            return s ? [s.p] : [];
          })
        : [],
    );
  const stations = a.stations.map((c) =>
    app.data.net.stations.has(c)
      ? h('button.chip', { type: 'button', onclick: () => app.selectStation(c, { fly: true }) }, app.name(c))
      : h('span.chip', {}, c),
  );
  const read = a.sections.length
    ? []
    : app.control.incidents.stretches().filter((x) => x.alert.id === a.id && x.stations.length < 30);
  const sections = a.sections.length
    ? a.sections
        .map(
          (s) =>
            `${s.an || app.name(s.a)}–${s.bn || app.name(s.b)}${s.note ? `（${s.note.replace(/[,，]/g, '、')}）` : ''}`,
        )
        .join('、')
    : read.length
      ? `${read.map((x) => `${app.name(x.stations[0])}–${app.name(x.stations.at(-1)!)}`).join('、')}（由公告文字判讀）`
      : '';
  return h(
    'details.notice',
    { open: focus, id: `notice-${a.id}` },
    h('summary', {}, tag(a), h('b', {}, headline(app, a))),
    h(
      'p.meta',
      {},
      [
        a.published !== null ? `${clock(a.published)} 發布` : '',
        a.news && a.updated && a.updated - (a.published ?? 0) > 60_000 ? `${clock(a.updated)} 更新` : '',
        when,
        dir && `方向：${dir}`,
      ]
        .filter(Boolean)
        .join('，'),
    ),
    typeof a.expect === 'number' || a.bridge
      ? h('p.meta', {}, [hopes(a), a.bridge ? '有公路接駁' : ''].filter(Boolean).join('，'))
      : null,
    a.passed
      ? h(
          'p.note',
          {},
          `這則公告 ${clock(a.gone)} 起不再列出，臺鐵沒有說是否恢復。看板顯示之後有列車通過，推估已經恢復。`,
        )
      : a.gone && a.impact !== 'restored'
        ? h(
            'p.note',
            {},
            `這則公告 ${clock(a.gone)} 起不再列出，尚未確認恢復。經過的列車恢復正常後會收起來，最晚保留三小時。`,
          )
        : null,
    wakeOf(app, a),
    ...a.said.map((x) => source(x, a.said.length > 1)),
    a.news ? newsState(app, a) : null,
    h(
      'dl',
      {},
      row('影響說明', a.effect || null),
      row('原因', a.reason || null),
      row('路線', a.lines.join('、') || null),
      row('區間', sections || null),
      row('車站', ...(stations.length ? stations : [null])),
      row('停駛', offText(a.off ?? []) || null),
      row('車次', ...(a.trains.length ? trainButtons(app, a) : [null])),
    ),
    spread.length > 1
      ? h('p', {}, h('button.second', { type: 'button', onclick: () => app.frame(spread) }, '在地圖上看這段'))
      : null,
    due.length
      ? h(
          'div.due',
          {},
          h('p', {}, h('b', {}, '預定經過這段的車次'), ' ', h('span.basis.estimate', {}, '推估')),
          h(
            'p.note',
            {},
            `依時刻表，從事故開始到四小時後會經過這段的車次${blocked ? '；路線不通時，地圖上讓它們停在進入這段前的車站，或臺鐵最後回報的位置，並畫淡' : ''}。`,
          ),
          h(
            'div',
            {},
            ...due.map(({ run, due: t }) => {
              const c = app.control,
                m = c.incidents.meet(run),
                k = c.cutAt(run),
                off = c.cancelled(run) || (m !== null && ((k >= 0 && k <= m.i0) || c.fromAt(run) >= m.i1));
              return h(
                `button.chip${off || c.held(run) ? '.off' : ''}`,
                { type: 'button', onclick: () => app.selectRun(run, { fly: true }) },
                `${run.train.no} ${off ? '停駛' : hms(t).slice(0, 5)}`,
              );
            }),
          ),
        )
      : null,
  );
}
const FROM = { lines: '臺鐵路線運行狀態', news: '臺鐵最新消息', tdx: 'TDX 營運通阻' };
/** What one source says, in its own words and with its own time. */
function source(x: Said, many: boolean) {
  const title = x.text && x.text.includes(x.title.split('：')[0]) && x.from !== 'news' ? '' : x.title;
  return h(
    'div.said',
    {},
    h(
      'p.meta',
      {},
      x.url ? h('a', { href: x.url, target: '_blank', rel: 'noopener' }, FROM[x.from]) : FROM[x.from],
      many || x.from === 'news' || x.gone
        ? ` ${[
            x.at ? `${clock(x.at)} 發布` : '',
            x.updated && x.updated - x.at > 60_000 ? `${clock(x.updated)} 更新` : '',
            x.gone ? `${clock(x.gone)} 起不再列出` : '',
          ]
            .filter(Boolean)
            .join('，')}`
        : '',
    ),
    title && (many || x.from === 'news') ? h('p', {}, title) : null,
    x.text ? h('p.full', {}, x.text) : null,
  );
}
/** News is not taken back, so what is known of the place now is said beside it. */
function newsState(app: App, a: Alert) {
  if (a.impact === 'restored') return null;
  const j = app.control.lateNear(a);
  return h(
    'p.note',
    {},
    j
      ? `臺鐵的「營運公告」沒有列出這件事，也還沒說是否恢復。看板上${app.name(j.where[0])}到${app.name(j.where.at(-1)!)}目前有 ${j.runs.length} 班車大幅誤點，最多 ${j.runs[0].delay} 分。`
      : '臺鐵的「營運公告」沒有列出這件事，也還沒說是否恢復。看板上附近目前沒有多班車大幅誤點。',
    ' ',
    j ? h('span.basis.official', {}, '官方') : '',
  );
}
export function noticePanel(app: App, focus?: string) {
  const c = app.control,
    list = c.current(),
    n = c.notices;
  const body = h(
    'div.notices-panel',
    {},
    list.length
      ? h('div', {}, ...list.map((a, i) => article(app, a, focus ? a.id === focus : i === 0)))
      : cancelCount(app) || app.control.stalls().length || app.control.jams().length
        ? null
        : h(
            'p.empty',
            {},
            !app.clock.live
              ? '把時間軸拉回現在才會顯示營運公告。'
              : c.noticesOn()
                ? '目前沒有臺鐵營運公告。'
                : c.feed.site.fails
                  ? '公告暫時讀不到，稍後會自動再試。'
                  : '正在讀取公告。',
          ),
    jamList(app),
    boardCancels(app),
    stallList(app),
    around(app),
    h(
      'p.note',
      {},
      `資料來源：臺鐵網站的路線運行狀態、最新消息與單一車次頁，TDX 的營運通阻與車站看板${n ? `，${clock(n.got)} 取得` : ''}。公告文字明確寫出停駛、或臺鐵看板標示取消的車次，才會從地圖上拿掉；半路起取消的列車，在最後回報的位置多留三十分鐘；寫「受影響」的車次照常顯示。路線不通時，預定經過的列車停在進入中斷區間前的車站或臺鐵最後回報的位置，並畫淡，那是推估位置；列車不會在畫面上倒退。`,
    ),
  );
  app.open('營運公告', body, { id: 'notices' });
  if (focus)
    requestAnimationFrame(() => document.getElementById(`notice-${focus}`)?.scrollIntoView({ block: 'nearest' }));
}
/** Warnings and the high-speed line: for people to know, never a reason for the map to stop a train. */
function around(app: App) {
  const n = app.control.noticesOn() ? app.control.notices! : null;
  if (!n || (!n.hints.length && !n.highSpeed)) return null;
  const row = (x: Hint) =>
    h('li', {}, h('b', {}, x.kind), ` ${x.text}`, h('small', {}, ` ${clock(x.at * 1000)}，民生示警`));
  return h(
    'details.notice.hints',
    { open: !!n.highSpeed },
    h('summary', {}, h('b', {}, '天氣與高鐵')),
    n.highSpeed
      ? h('p', {}, n.highSpeed.ok ? '台灣高鐵全線正常營運，可考慮改搭。' : `台灣高鐵：${n.highSpeed.text}`)
      : null,
    n.hints.length ? h('ul', {}, ...n.hints.slice(0, 12).map(row)) : null,
    h('p.note', {}, '這些只供參考，不會影響地圖上的列車。'),
  );
}
