// TRA's notices and news: a short bar over the map, the full text of every source in a panel, and the notes on train and station pages.
import { nowMs } from '../core/now.ts';
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import { dateOf } from '../core/clock.ts';
import type { Run } from '../core/data.ts';
import type { Alert } from '../../../shared/notice.ts';
import { uniq } from '../../../shared/words.ts';
import { hms } from '../../../shared/model/engine.ts';
import { pal } from '../core/theme.ts';
import type { Hint, Page } from '../../../shared/live.ts';
import type { Event, Said } from './merge.ts';
import type { Jam } from './told.ts';
import type { Stall } from './watch.ts';
import { put } from '../map/map.ts';

const clock = (ms: number | null | undefined) => {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return '';
  const d = new Date(ms + 288e5).toISOString();
  return `${+d.slice(5, 7)}/${+d.slice(8, 10)} ${d.slice(11, 16)}`;
};
/** The one word that says how bad it is; also used for the bar's colour. */
export function severity(a: Alert, now = nowMs()): { word: string; tone: 'stop' | 'heavy' | 'mid' | 'light' } {
  if (a.start !== null && a.start > now) return { word: '預告', tone: 'light' };
  if (a.gone) return { word: '公告撤下', tone: 'mid' };
  if (a.status === 0) return { word: '營運停止', tone: 'stop' };
  if (a.impact === 'blocked') return { word: '路線中斷', tone: 'stop' };
  if (a.cancelled.length) return { word: '停駛', tone: 'stop' };
  if (a.impact === 'single') return { word: '單線行車', tone: 'heavy' };
  if (a.partial.length) return { word: '部分停駛', tone: 'heavy' };
  if (a.impact === 'restored') return { word: '已恢復', tone: 'light' };
  // TDX's Level is used last: it called a fatal accident that closed the line "light"
  if (a.news && !a.impact) return { word: '行車消息', tone: /停駛|停止/.test(a.title) ? 'heavy' : 'mid' };
  if (a.impact === 'slow') return { word: '延誤', tone: 'mid' };
  return a.level === 1
    ? { word: '重度影響', tone: 'heavy' }
    : a.level === 2
      ? { word: '中度影響', tone: 'mid' }
      : a.level === 3
        ? { word: '輕度影響', tone: 'light' }
        : { word: '公告', tone: 'mid' };
}
const tag = (a: Alert) => {
  const s = severity(a);
  return h(`span.sev.${s.tone}`, {}, s.word);
};
/** "死傷事故：隆田–善化" rather than a bare "死傷事故". */
export function headline(app: App, a: Alert) {
  if (a.news) {
    const bits = a.title.split(/[，；。]\s*/),
      k = bits.findIndex((b) => /軌|撞|故障|事故|不通|停駛|影響|脫落|斷裂|異狀|異常|感電|倒塌|封鎖/.test(b));
    return bits
      .slice(0, k + 1 || 1)
      .join('，')
      .replace(/(?:情形|事故)?說明$/, (m) => (m.startsWith('事故') ? '事故' : ''));
  }
  // the notice's own sections, else the stretch read from its words
  const where = (
    a.sections.length
      ? a.sections.map((s) => `${s.an || app.name(s.a)}–${s.bn || app.name(s.b)}`)
      : app.control.incidents
          .stretches()
          .filter((x) => x.alert.id === a.id && x.stations.length < 30)
          .map((x) => `${app.name(x.stations[0])}–${app.name(x.stations.at(-1)!)}`)
  ).join('、');
  return where && !a.title.includes(where.split('–')[0]) ? `${a.title}：${where}` : a.title;
}
/** Standing still is what the board says of a train it keeps reporting; of a silent one it only says nothing. */
const lost = (g: Stall) => g.runs.every((r) => r.silent);
const stallTitle = (app: App, g: Stall) =>
  `臺鐵看板：${g.where
    .slice(0, 3)
    .map((c) => app.name(c))
    .join('、')}附近 ${g.runs.length} 班車${lost(g) ? '很久沒有更新' : '停在原地'}`;
const jamTitle = (app: App, j: Jam) =>
  `${j.where.length > 1 ? `${app.name(j.where[0])}到${app.name(j.where.at(-1)!)}` : `${app.name(j.where[0])}附近`} ${j.runs.length} 班車大幅誤點，最多 ${j.runs[0].delay} 分`;
/** Trains TRA's boards mark as cancelled, each with the run, the call it ends before (0 all of it, -1 only the stations marked) and the one it begins at. */
const marked = (app: App) =>
  Object.entries(app.control.noticesOn() ? (app.control.notices!.cancels ?? {}) : {}).map(([no, at]) => {
    const run = app.data.pick(dateOf(nowMs()), app.clock.sec, no, app.delayOf);
    return { no, at, run, k: run ? app.control.cutAt(run) : -1, from: run ? app.control.fromAt(run) : 0 };
  });
const cutText = (app: App, x: ReturnType<typeof marked>[number]) =>
  `${x.no} ${x.k === 0 ? '全程取消' : x.k > 0 ? `${app.control.doubts(x.run!).length ? '最晚' : ''}${app.name(x.run!.train.calls[x.k].c)}起取消` : x.from > 0 ? `從${app.name(x.run!.train.calls[x.from].c)}開始行駛` : `${x.at.map((c) => app.name(c)).join('、')}取消`}`;
const cancelCount = (app: App) =>
  Object.keys(app.control.noticesOn() ? (app.control.notices!.cancels ?? {}) : {}).length;

/** The bar over the map. It is not in the page at all while there is no notice. */
export function noticeBar(app: App) {
  let sig = '',
    open = false,
    known: Set<string> | null = null,
    closed = new Map<string, { name: string; impact: string }>();
  const el = h('section.notices', { 'aria-label': '臺鐵營運公告', hidden: true });
  new ResizeObserver(() => document.body.style.setProperty('--told', `${el.offsetHeight}px`)).observe(el); // the buttons of a phone stand below it
  const stallRow = (g: Stall) => [
    h('span.sev.heavy', {}, lost(g) ? '失聯' : '停滯'),
    h('button.notice-title', { type: 'button', onclick: () => noticePanel(app, 'stalls') }, stallTitle(app, g)),
  ];
  const jamRow = (j: Jam) => [
    h('span.sev.heavy', {}, '大誤點'),
    h('button.notice-title', { type: 'button', onclick: () => noticePanel(app, 'jams') }, jamTitle(app, j)),
  ];
  const item = (a: Event) => [
    tag(a),
    h('button.notice-title', { type: 'button', onclick: () => noticePanel(app, a.id) }, headline(app, a)),
  ];
  const boards = (n: number) => [
    h('span.sev.stop', {}, '取消'),
    h(
      'button.notice-title',
      { type: 'button', onclick: () => noticePanel(app) },
      n === 1 ? `臺鐵車站看板：${cutText(app, marked(app)[0])}` : `臺鐵車站看板標示 ${n} 班車取消或部分取消`,
    ),
  ];
  const fill = (list: Event[], n: number, stalls: Stall[], jams: Jam[]) => {
    const grave = (a: Alert) => (severity(a).tone === 'stop' ? 0 : a.cause.some((c) => c.what !== '故障') ? 1 : 2),
      wide = innerWidth >= 900; // a train off the rails before one that broke down
    const rows = [
        ...list
          .filter((a) => ['stop', 'heavy'].includes(severity(a).tone))
          .sort((a, b) => grave(a) - grave(b))
          .map(item),
        ...jams.map(jamRow),
        ...stalls.map(stallRow),
        ...list.filter((a) => !['stop', 'heavy'].includes(severity(a).tone)).map(item),
        ...(n ? [boards(n)] : []),
      ],
      two = wide && list.filter((a) => ['stop', 'heavy'].includes(severity(a).tone)).length + jams.length > 1 ? 1 : 0,
      [top] = rows,
      also = rows.slice(1, 1 + two),
      rest = rows.slice(1 + two);
    el.replaceChildren(
      h(
        'div.notice-top',
        {},
        ...top,
        rest.length
          ? h(
              'button.notice-more',
              {
                type: 'button',
                'aria-expanded': String(open),
                onclick: () => {
                  open = !open;
                  fill(list, n, stalls, jams);
                },
              },
              open ? '收合' : `另有 ${rest.length} 則`,
            )
          : null,
      ),
      ...also.map((r) => h('div.notice-top', {}, ...r)),
      open && rest.length ? h('ul.notice-list', {}, ...rest.map((r) => h('li', {}, ...r))) : '',
    );
  };
  return {
    el,
    update() {
      const list = app.control.current(),
        n = cancelCount(app),
        jams = app.control.jams(),
        stalls = loose(app);
      const s =
        list.map((a) => `${a.id}${a.updated}${a.impact}${a.gone ?? ''}${a.said.length}`).join() +
        open +
        n +
        jams.map((j) => jamTitle(app, j)).join() +
        stalls.map((g) => g.where.join() + g.runs.length + lost(g)).join() +
        (n === 1 ? cutText(app, marked(app)[0]) : '') +
        pal.paper;
      if (s === sig) return;
      sig = s;
      const any = list.length > 0 || n > 0 || stalls.length > 0 || jams.length > 0;
      el.hidden = !any;
      document.body.classList.toggle('has-notice', any);
      if (any) fill(list, n, stalls, jams);
      else el.replaceChildren();
      // something new and serious while the page is open: say so once, not on the first look
      const ids = new Set([
        ...list.filter((a) => ['stop', 'heavy'].includes(severity(a).tone)).map((a) => a.id),
        ...stalls.map((g) => `stall:${g.where[0]}`),
        ...jams.flatMap((j) => j.where.map((c) => `jam:${c}`)),
      ]);
      if (known) {
        const fresh = list.find((a) => ids.has(a.id) && !known!.has(a.id)),
          stall = stalls.find((g) => !known!.has(`stall:${g.where[0]}`)),
          jam = jams.find((j) => !j.where.some((c) => known!.has(`jam:${c}`)));
        if (fresh)
          app.toast(`${fresh.news ? '臺鐵消息' : '臺鐵公告'}：${headline(app, fresh)}（${severity(fresh).word}）`);
        else if (jam) app.toast(jamTitle(app, jam));
        else if (stall) app.toast(stallTitle(app, stall));
      }
      if (app.control.noticesOn() || app.control.feed.site.fails) known = ids; // the delays may come before the notices: what those say then is not new
      // and when it is over: a closed line reported back, or its notice taken down
      if (app.control.noticesOn()) {
        for (const a of list) {
          const was = closed.get(a.id)?.impact;
          if (was && was !== a.impact && (a.impact === 'restored' || (a.impact === 'single' && was === 'blocked')))
            app.toast(`臺鐵公告：${headline(app, a)} ${a.impact === 'restored' ? '已恢復' : '改為單線行車'}`);
        }
        const now = new Map(
          list
            .filter((a) => a.impact === 'blocked' || a.impact === 'single' || a.status === 0)
            .map((a) => [a.id, { name: headline(app, a), impact: a.status === 0 ? 'blocked' : a.impact }] as const),
        );
        for (const [id, { name }] of closed)
          if (!list.some((a) => a.id === id))
            app.toast(
              app.control.told.over.has(id) ? `「${name}」的公告已撤下，列車恢復通過` : `「${name}」的公告已撤下`,
            );
        closed = now;
      }
      // the closed or disrupted track, drawn over the rails
      if (
        !put(
          app.map,
          'incident',
          app.control.incidents.features({
            blocked: pal.now,
            other: getComputedStyle(document.documentElement).getPropertyValue('--heavy').trim() || '#a34400',
          }).features,
        )
      )
        sig = '';
    },
  };
}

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
        ? `${clock(a.since ?? a.updated ?? a.published) || '已'} 恢復`
        : from !== null || a.end !== null
          ? `${clock(from) || '即日'} 起${a.openEnd ? '，結束時間未定' : a.end !== null ? `，至 ${clock(a.end)}` : ''}`
          : '';
  const due = app.control.incidents.trains(a).slice(0, 40),
    blocked = app.control.incidents.stretches().some((s) => s.alert.id === a.id && s.blocked);
  const dir = ['南下', '北上', '雙向'][a.direction] ?? '',
    spread = app.control.incidents
      .stretches()
      .filter((x) => x.alert.id === a.id)
      .flatMap((x) =>
        x.stations.flatMap((c) => {
          const s = app.data.net.stations.get(c);
          return s ? [s.p] : [];
        }),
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
      ? h(
          'p.meta',
          {},
          [
            typeof a.expect === 'number' && a.impact !== 'restored' ? `公告預計 ${clock(a.expect)} 恢復` : '',
            a.bridge ? '有公路接駁' : '',
          ]
            .filter(Boolean)
            .join('，'),
        )
      : null,
    a.gone
      ? h(
          'p.note',
          {},
          `這則公告 ${clock(a.gone)} 起不再列出，尚未確認恢復。經過的列車恢復正常後會收起來，最晚保留三小時。`,
        )
      : null,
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
/** Warnings, road reports and the high-speed line: for people to know, never a reason for the map to stop a train. */
function around(app: App) {
  const n = app.control.noticesOn() ? app.control.notices! : null;
  if (!n || (!n.hints.length && !n.highSpeed)) return null;
  const row = (x: Hint) =>
    h(
      'li',
      {},
      h('b', {}, x.kind),
      ` ${x.text}`,
      h('small', {}, ` ${clock(x.at * 1000)}，${x.from === 'road' ? '警廣路況' : '民生示警'}`),
    );
  return h(
    'details.notice.hints',
    { open: !!n.highSpeed },
    h('summary', {}, h('b', {}, '天氣、路況與高鐵')),
    n.highSpeed
      ? h('p', {}, n.highSpeed.ok ? '台灣高鐵全線正常營運，可考慮改搭。' : `台灣高鐵：${n.highSpeed.text}`)
      : null,
    n.hints.length ? h('ul', {}, ...n.hints.slice(0, 12).map(row)) : null,
    h('p.note', {}, '這些只供參考，不會影響地圖上的列車。'),
  );
}
/** Trains standing still or silent outside the places already told of as jams. */
const loose = (app: App) => {
  const at = new Set(app.control.jams().flatMap((j) => j.where));
  return app.control.stalls().filter((g) => !g.where.some((c) => at.has(c)));
};
/** Many trains very late around one place, which TRA has not spoken of. */
function jamList(app: App) {
  const all = app.control.jams();
  if (!all.length) return null;
  const c = app.control,
    quiet = (j: Jam) =>
      c
        .stalls()
        .filter((g) => g.where.some((x) => j.where.includes(x)))
        .flatMap((g) => g.runs)
        .filter((r) => r.silent && !j.runs.some((x) => x.run.key === r.run.key));
  return h(
    'div.notice-box',
    { id: 'notice-jams' },
    ...all.map((j) =>
      h(
        'div',
        {},
        h('p', {}, h('span.sev.heavy', {}, '大誤點'), ` ${jamTitle(app, j)} `, h('span.basis.official', {}, '官方')),
        h(
          'div',
          {},
          ...j.runs.map(({ run, delay }) => {
            const still = c.stillFor(run);
            return h(
              'button.chip',
              { type: 'button', onclick: () => app.selectRun(run, { fly: true }) },
              `${run.train.no} 晚 ${delay} 分${still >= 3 ? '，停著' : ''}`,
            );
          }),
          ...quiet(j).map((r) =>
            h(
              'button.chip.off',
              { type: 'button', onclick: () => app.selectRun(r.run, { fly: true }) },
              `${r.run.train.no} ${r.min} 分鐘沒有更新`,
            ),
          ),
        ),
        h(
          'p',
          {},
          h(
            'button.second',
            {
              type: 'button',
              onclick: () =>
                app.frame(
                  j.where.flatMap((x) => {
                    const s = app.data.net.stations.get(x);
                    return s ? [s.p] : [];
                  }),
                ),
            },
            '在地圖上看這段',
          ),
        ),
      ),
    ),
    h(
      'p.note',
      {},
      '臺鐵目前沒有這一段的公告。誤點分鐘是臺鐵看板的數字；把它們歸成同一處是本站的判斷：相鄰三站內有四班以上晚 15 分以上，而且最久的晚 30 分以上。原因看板沒有說。',
    ),
  );
}
/** Trains the live board shows standing still with no notice about them yet. */
function stallList(app: App) {
  const groups = loose(app);
  if (!groups.length) return null;
  return h(
    'div.notice-box',
    { id: 'notice-stalls' },
    h(
      'p',
      {},
      h('span.sev.heavy', {}, groups.every(lost) ? '失聯' : '停滯'),
      groups.every(lost)
        ? ' 臺鐵還沒發公告，但看板很久沒有更新這些列車'
        : groups.some(lost)
          ? ' 臺鐵還沒發公告，但看板顯示這些列車停在原地，或很久沒有更新'
          : ' 臺鐵還沒發公告，但看板顯示這些列車停在原地',
      ' ',
      h('span.basis.official', {}, '官方'),
    ),
    ...groups.map((g) =>
      h(
        'div',
        {},
        h('p', {}, `${g.where.map((c) => app.name(c)).join('、')}附近`),
        ...g.runs.map(({ run, min, silent }) =>
          h(
            'button.chip',
            { type: 'button', onclick: () => app.selectRun(run, { fly: true }) },
            `${run.train.no} ${silent ? `${min} 分鐘沒有更新` : `停 ${min} 分，晚 ${app.control.reportedMinutes(run) ?? 0} 分`}`,
          ),
        ),
      ),
    ),
    h(
      'p.note',
      {},
      '依臺鐵即時看板：停在同一處五分鐘以上、誤點十分以上且還在增加的列車，以及過了下一站的預定時間二十分鐘還沒有更新的列車（附近另有列車停住時為十分鐘）。看板標示取消的列車列在「取消」，不算在這裡。原因看板沒有說，請以臺鐵公告為準。',
    ),
  );
}
/** Trains TRA's own station boards mark as cancelled, with the stations. */
function boardCancels(app: App) {
  const all = marked(app);
  if (!all.length) return null;
  const part = all.filter((x) => x.k !== 0 && x.run);
  return h(
    'div.notice-box',
    {},
    h(
      'p',
      {},
      h('span.sev.stop', {}, '取消'),
      part.length === all.length
        ? ` 臺鐵車站看板標示 ${all.length} 班車只行駛一部分`
        : ` 臺鐵車站看板標示取消 ${all.length} 班${part.length ? `，其中 ${part.length} 班只取消一段` : ''}`,
      ' ',
      h('span.basis.official', {}, '官方'),
    ),
    h(
      'div',
      {},
      ...all.map((x) =>
        x.run
          ? h(
              x.from > 0 ? 'button.chip' : 'button.chip.off',
              { type: 'button', onclick: () => app.selectRun(x.run!, { fly: true }) },
              cutText(app, x),
            )
          : h('span.chip', {}, cutText(app, x)),
      ),
    ),
    ...part.slice(0, 6).flatMap((x) => {
      const t = app.control.lastSeen(x.run!);
      return t ? [h('p.note', {}, `${x.no} 次：${t}。`)] : [];
    }),
  );
}
/** On a train page: whether a notice stops it, and the notices that name it. */
export function trainNotices(app: App, run: Run): HTMLElement | null {
  const c = app.control,
    list = c.forTrain(run),
    at = c.offAt(run),
    m = c.incidents.meet(run);
  const page = c.marks.page(run),
    cutBy = c.marks.parts(run),
    note = page && (page.note || page.late.length) ? pageNote(page) : null;
  if (!list.length && !at.length && !cutBy) return note && h('div.notice-box', {}, note);
  const named = list.some((a) => a.trains.includes(run.train.no)),
    off = c.cancelled(run),
    part = c.partly(run),
    k = off ? 0 : c.cutAt(run),
    from = off ? 0 : c.fromAt(run),
    maybe = c.doubts(run),
    end = run.train.calls.at(-1)!.c;
  const where = m ? `${app.name(run.train.calls[m.i0].c)}–${app.name(run.train.calls[m.i1].c)}` : '';
  const n = (i: number) => app.name(run.train.calls[i].c),
    gap = cutBy?.gaps[0],
    by = `${c.marks.source(run)}${cutBy ? '寫著' : '標示'}這班車`;
  const say = off
    ? cutBy
      ? `${by}今天停駛，不建議搭乘`
      : at.length && !named
        ? `臺鐵車站看板標示這班車在 ${at.map((x) => app.name(x)).join('、')} 取消，不建議搭乘`
        : '臺鐵公告今天這班車停駛，不建議搭乘'
    : from > 0
      ? `${by}${app.name(run.train.calls[0].c)}到${app.name(run.train.calls[from].c)}間取消，今天從${app.name(run.train.calls[from].c)}開始行駛`
      : k > 0
        ? `${by}${maybe.length ? '最晚' : ''}從${app.name(run.train.calls[k].c)}起取消${at.includes(end) ? `，不會開到${app.name(end)}` : ''}${maybe.length ? `。${maybe.map((i) => app.name(run.train.calls[i].c)).join('、')}過了表定時間，看板的標示可能已經撤下，也可能不停` : ''}${c.lastSeen(run) ? `。${c.lastSeen(run)}` : ''}`
        : gap
          ? `${by}${n(gap[0])}到${n(gap[1])}間停駛`
          : at.length
            ? `${by}在 ${at.map((x) => app.name(x)).join('、')} 取消`
            : part
              ? '臺鐵公告這班車部分區間停駛'
              : m && m.s.blocked
                ? `這班車預定 ${hms(m.due % 86400).slice(0, 5)} 經過 ${where}，這段目前路線不通。${c.held(run) ? '地圖上讓它停在進入這段前的車站，或臺鐵最後回報的位置，並畫淡；實際位置以臺鐵公布為準' : '可能延誤或停駛'}`
                : m
                  ? `這班車預定 ${hms(m.due % 86400).slice(0, 5)} 經過 ${where}，公告指出這段有狀況，可能延誤`
                  : '臺鐵公告提到這班車';
  const cause = list.flatMap((a) =>
    a.impact === 'restored' ? [] : a.cause.filter((x) => x.no === run.train.no).map((x) => ({ a, what: x.what })),
  )[0];
  // another set may have taken over the rest of the run: 132 came off the rails at 柳營 and was reported at 汐止 three hours later
  const x = c.reported(run) ? app.liveState!.trains[run.train.no] : null,
    at_ = x ? run.train.calls.findIndex((q) => q.c === x.station) : -1,
    gone =
      cause &&
      at_ >
        Math.max(
          ...c.incidents
            .where(cause.a)
            .flat()
            .map((s) => run.train.calls.findIndex((q) => q.c === s)),
        )
        ? app.name(x!.station)
        : '';
  const word = cause
    ? cause.what
    : off
      ? '停駛'
      : at.length || part || gap
        ? '部分停駛'
        : m?.s.blocked
          ? '受阻'
          : '受影響';
  return h(
    'div.notice-box',
    {},
    h(
      'p',
      {},
      h(`span.sev.${off || cause || m?.s.blocked ? 'stop' : 'heavy'}`, {}, word),
      cause
        ? ` 臺鐵${cause.a.news ? '消息' : '公告'}說，${{ 故障: '故障的', 出軌: '出軌的', 碰撞: '發生碰撞的' }[cause.what] ?? '出事的'}就是這班車。${gone ? `看板後來仍有這個車次的回報，最後在${gone}。` : ''}${off || at.length || part ? `${say}。` : ''}`
        : ` ${say}。`,
      m && !named && !cause && !cutBy ? h('span.basis.estimate', {}, '推估') : '',
    ),
    note,
    list.length
      ? h(
          'details',
          {},
          h('summary', {}, `相關公告 ${list.length} 則`),
          ...list.map((a) =>
            h('button.link', { type: 'button', onclick: () => noticePanel(app, a.id) }, headline(app, a)),
          ),
        )
      : '',
  );
}
/** What TRA's own page of this train says today. */
const pageNote = (x: Page) =>
  h(
    'p',
    {},
    x.note ? `臺鐵說明：${x.note}。` : '',
    x.late.length ? `單一車次頁上最近的誤點是${x.late.at(-1)![0]} ${x.late.at(-1)![1]} 分。` : '',
    ` ${clock(x.at * 1000)} 讀取 `,
    h('span.basis.official', {}, '官方'),
  );
export function stationNotices(app: App, code: string): HTMLElement | null {
  const list = app.control.forStation(code);
  if (!list.length) return null;
  return h(
    'div.notice-box',
    {},
    h(
      'details',
      {},
      h(
        'summary',
        {},
        h(`span.sev.${severity(list[0]).tone}`, {}, severity(list[0]).word),
        ` 與本站有關的公告 ${list.length} 則`,
      ),
      ...list.map((a) => h('button.link', { type: 'button', onclick: () => noticePanel(app, a.id) }, headline(app, a))),
    ),
  );
}
