// How late the trains are, at a glance: a small "+minutes" beside the number of a late train on the map, a count on a button beside 我的位置, and the list behind it.
// A train on time shows nothing. On an ordinary day none to six trains are ten minutes late, so the map stays as empty as it was.
import { h } from '../core/dom.ts';
import { iconSvg } from '../map/shapes.ts';
import { VERY } from '../map/trains.ts';
import { icon } from '../ui/icons.ts';
import { basis, type App } from '../core/app.ts';
import { noticePanel } from './noticepanel.ts';
import { headline } from './notices.ts';
import { MANY } from './wake.ts';
import type { Active, Run } from '../core/data.ts';

/** Minutes from which a train is marked; from VERY on the mark is filled. */
export const LATE = 10;
const KEY = 'tra-late';
const shown = () => {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
};
/** Minutes TRA gives for a train that is late enough to mark; 0 for all others, for other days and without live data. */
export const lateBy = (app: App, r: Run): number => {
  const m = app.control.reportedMinutes(r) ?? 0;
  return m >= LATE && !app.control.cancelled(r) ? m : 0;
};
export const lateMark = (app: App) => {
  let on = shown();
  return {
    of: (r: Run) => (on ? lateBy(app, r) : 0),
    get on() {
      return on;
    },
    set on(v: boolean) {
      on = v;
      try {
        if (v) localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, 'off');
      } catch {
        /* kept for this visit */
      }
    },
  };
};
export const lateTag = (m: number) => h(`b.late-tag.no${m >= VERY ? '.very' : ''}`, {}, `+${m}`);

/** The button: how many are late now. It opens the list, and closes it again. */
export function lateKey(
  app: App,
  trains: () => Active[],
  mark: ReturnType<typeof lateMark>,
  focus: (on: boolean) => void,
) {
  const n = h('b.no', { hidden: true }, '0'),
    el = h(
      'button.key.late-key',
      {
        type: 'button',
        hidden: true,
        'aria-pressed': 'false',
        'aria-label': '誤點列車',
        onclick: () => (app.showing() === 'late' ? app.close() : latePanel(app, trains, mark, focus)),
      },
      icon('clock'),
      n,
    );
  return {
    el,
    update() {
      const live = app.control.hears();
      if (el.hidden === live) el.hidden = !live;
      if (!live) return;
      const v = String(trains().filter((a) => lateBy(app, a.run)).length),
        open = String(app.showing() === 'late');
      if (el.getAttribute('aria-pressed') !== open) el.setAttribute('aria-pressed', open);
      if (n.textContent !== v) {
        n.textContent = v;
        n.hidden = v === '0';
      }
      const tip = v === '0' ? `誤點列車：目前沒有列車晚 ${LATE} 分以上` : `誤點列車：${v} 班晚 ${LATE} 分以上`;
      if (el.title !== tip) {
        el.title = tip;
        el.setAttribute('aria-label', tip);
      }
    },
  };
}
/** All late trains, the latest first. While it is open the map holds the others back. */
export function latePanel(
  app: App,
  trains: () => Active[],
  mark: ReturnType<typeof lateMark>,
  focus: (on: boolean) => void,
) {
  const why = h('div.late-why'),
    sum = h('p.late-sum'),
    list = h('div.late-list');
  let sig = '';
  const tick = () => {
    const on = app.control.hears(),
      all = on ? trains().map((a) => ({ run: a.run, m: lateBy(app, a.run) })) : [],
      late = all.filter((x) => x.m).sort((a, b) => b.m - a.m || +a.run.train.no - +b.run.train.no),
      s = `${on}${all.length}${app.clock.live}${app.liveState?.at}${app.control.notices?.got}${late.map((x) => x.run.train.no + x.m).join()}`;
    if (s === sig) return;
    sig = s;
    const very = late.filter((x) => x.m >= VERY).length;
    sum.replaceChildren(
      ...(on
        ? [
            `路上 ${all.length} 班車，${late.length ? `${late.length} 班晚 ${LATE} 分以上${very ? `，其中 ${very} 班晚 ${VERY} 分以上` : ''}。` : `沒有一班晚 ${LATE} 分以上。`} `,
            basis(app.clock.live || app.control.past.moment() === 'real' ? 'official' : 'estimate'),
          ]
        : [app.clock.live ? '目前沒有誤點資料，列車依時刻表推測。' : '這段時間沒有紀錄，看不到當時的誤點。']),
    );
    why.replaceChildren(
      ...(app.control.active() ? app.control.current() : []).flatMap((e) => {
        const n = app.control.wake.of(e).length;
        return n >= MANY
          ? [
              h(
                'p',
                {},
                `其中 ${n} 班和這件事有關：`,
                h('button.link', { type: 'button', onclick: () => noticePanel(app, e.id) }, headline(app, e)),
                `${e.passed ? '（公告已撤下）' : e.impact === 'restored' ? '（已恢復）' : ''} `,
                basis('estimate'),
              ),
            ]
          : [];
      }),
    );
    list.replaceChildren(
      ...late.map(({ run, m }) => {
        const at = app.control.lastStation(run),
          name = app.data.typeName(run.train.cls).replace(/\(.*/, '');
        return h(
          'button',
          { type: 'button', onclick: () => app.selectRun(run, { fly: true }) },
          lateTag(m),
          iconSvg(run.kind, 16),
          h('b.no', {}, run.train.no),
          h('span', {}, `${name}，往${app.name(run.train.calls.at(-1)!.c)}`),
          h('small', {}, at ? app.name(at) : ''),
        );
      }),
    );
  };
  tick();
  focus(true);
  const box = h('input', {
    type: 'checkbox',
    checked: mark.on,
    onchange: () => {
      mark.on = box.checked;
      app.map.triggerRepaint();
    },
  }) as HTMLInputElement;
  app.open(
    '誤點列車',
    h(
      'div.tardy',
      {},
      sum,
      why,
      list,
      h('label.switch', {}, box, '在地圖上標出誤點分鐘'),
      h(
        'p.note',
        {},
        `車次旁的「+分鐘」只標晚 ${LATE} 分以上的列車，晚 ${VERY} 分以上是實心。右邊是臺鐵最後回報的車站。開著這一頁時，地圖上其他列車會變淡。`,
      ),
    ),
    { id: 'late', tick, onclose: () => focus(false) },
  );
}
