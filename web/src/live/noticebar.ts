// The row under the search box. It is not in the page at all while nothing is the matter, and it is one row however much is.
import { h } from '../core/dom.ts';
import { pal } from '../core/theme.ts';
import type { App } from '../core/app.ts';
import type { Alert } from '../../../shared/notice.ts';
import { put } from '../map/map.ts';
import type { Event } from './merge.ts';
import type { Jam } from './told.ts';
import { MANY } from './wake.ts';
import type { Stall } from './watch.ts';
import { cancelCount, cutText, headline, jamTitle, loose, lost, marked, severity, stallTitle, tag } from './notices.ts';
import { noticePanel } from './noticepanel.ts';

export function noticeBar(app: App) {
  let sig = '',
    known: Set<string> | null = null,
    closed = new Map<string, { name: string; impact: string }>();
  const el = h('section.notices', { 'aria-label': '臺鐵營運公告', hidden: true });
  const serious = (a: Event) => ['stop', 'heavy'].includes(severity(a).tone),
    // a closed line before a train off the rails, and that before one that broke down
    grave = (a: Alert) => (severity(a).tone === 'stop' ? 0 : a.cause.some((c) => c.what !== '故障') ? 1 : 2);
  /** Over, but many trains are still late from it. */
  const wakes = (a: Event) => {
      const n = a.impact === 'restored' ? app.control.wake.of(a).length : 0;
      return n >= MANY ? n : 0;
    },
    fill = (list: Event[], n: number, stalls: Stall[], jams: Jam[]) => {
      const of = (a: Event): [Node, string, string] => [tag(a), headline(app, a), a.id],
        rows: [Node, string, string?][] = [
          ...list
            .filter(serious)
            .sort((a, b) => grave(a) - grave(b))
            .map(of),
          ...list
            .filter(wakes)
            .map((a): [Node, string, string] => [
              h('span.sev.heavy', {}, '仍有誤點'),
              `還有 ${wakes(a)} 班車晚點，${headline(app, a)}${a.passed ? '的公告已撤下' : '已恢復'}`,
              a.id,
            ]),
          ...jams.map((j): [Node, string, string] => [h('span.sev.heavy', {}, '大誤點'), jamTitle(app, j), 'jams']),
          ...stalls.map((g): [Node, string, string] => [
            h('span.sev.heavy', {}, lost(g) ? '失聯' : '停滯'),
            stallTitle(app, g),
            'stalls',
          ]),
          ...list.filter((a) => !serious(a) && !wakes(a)).map(of),
          ...(n
            ? [
                [
                  h('span.sev.stop', {}, '取消'),
                  n === 1
                    ? `臺鐵車站看板：${cutText(app, marked(app)[0])}`
                    : `臺鐵車站看板標示 ${n} 班車取消或部分取消`,
                ] as [Node, string],
              ]
            : []),
        ],
        [sign, text, id] = rows[0];
      el.replaceChildren(
        h(
          'button',
          { type: 'button', title: text, onclick: () => noticePanel(app, id) },
          sign,
          h('span.notice-title', {}, text),
          rows.length > 1 ? h('span.notice-more', {}, `共 ${rows.length} 則`) : '',
        ),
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
        list
          .map((a) => `${a.id}${a.updated}${a.impact}${a.gone ?? ''}${a.passed ?? ''}${a.said.length}/${wakes(a)}`)
          .join() +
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
            app.toast(
              a.passed
                ? `「${headline(app, a)}」的公告已撤下，列車恢復通過`
                : `臺鐵公告：${headline(app, a)} ${a.impact === 'restored' ? '已恢復' : '改為單線行車'}`,
            );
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
