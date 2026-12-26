// 車輛與編組: which train it is drawn as, how sure that is, where the set comes from, and how to pay for a ride in it.
import { h } from '../../core/dom.ts';
import { basis, type App } from '../../core/app.ts';
import type { Run } from '../../core/data.ts';
import { fullName } from '../../core/rolling.ts';
import { hms } from '../../../../shared/model/engine.ts';
import { grade, loadRules, noCard, ordinary } from '../ticket.ts';

/** Whether a stored-value card or TPASS will do for this train. */
export function cardLine(app: App, run: Run): HTMLElement {
  const p = h('p.note.pay-line', { hidden: true });
  void loadRules().then((r) => {
    const bar = noCard(app, run);
    if (!r || bar === null) return;
    p.hidden = false;
    p.append(
      h('b', {}, bar ? '不能用電子票證與 TPASS' : '可用電子票證'),
      bar
        ? `：這是${bar}${ordinary(app, run) ? '，要先買車票' : ''}。`
        : `：悠遊卡、一卡通、愛金卡都可以${(grade(app, run) ?? 9) < 2 ? '，但不劃座' : ''}。`,
    );
  });
  return p;
}

/** TRA's remark: long ones show two lines until tapped. */
export const noteOf = (text: string) => {
  if (text.length < 46) return h('p.note', {}, text);
  const words = h('span.clip', {}, text),
    b = h(
      'button.note',
      {
        type: 'button',
        'aria-expanded': 'false',
        title: '看全文',
        onclick: () => b.setAttribute('aria-expanded', String(!words.classList.toggle('clip'))),
      },
      words,
    );
  return b;
};

/** Which train it is drawn as, how sure that is, and a way to change it. */
export function stockRow(app: App, run: Run): HTMLElement {
  const { rolling } = app.data,
    box = h('div.stock');
  const fill = () => {
    const c = rolling.of(run),
      set = rolling.sets[c.id],
      art = h('button.stock-art', { type: 'button', title: '在車輛圖鑑打開', onclick: () => app.gallery(c.id) }),
      change = h('details.change-stock', {}, h('summary', {}, '依據與更換'));
    const pick = h(
      'select',
      {
        'aria-label': '車型',
        onchange: () => {
          rolling.choose(run.train.no, pick.value || null);
          fill();
        },
      },
      h('option', { value: '' }, `依規則（${fullName(rolling.sets[rolling.guess(run).id])}）`),
      ...[...new Set(Object.values(rolling.sets).map((s) => s.group))].map((g) =>
        h(
          'optgroup',
          { label: g },
          ...Object.entries(rolling.sets)
            .filter(([, s]) => s.group === g)
            .map(([k, s]) => h('option', { value: k, selected: c.src === 'manual' && k === c.id }, fullName(s))),
        ),
      ),
    );
    change.append(
      h('p.note', {}, `${c.why}。${c.tone ? `${c.tone}。當天實際派哪一組，臺鐵沒有公布。` : ''}`),
      pick,
      h('p.note', {}, `${run.train.no} 次每天都會照這個選擇顯示，只存在這個瀏覽器。`),
    );
    const mate = (
      [
        ['前一趟', -1],
        ['下一趟', 1],
      ] as const
    ).flatMap(([say, way]) => {
      const m = app.data.mate(run, way);
      if (!m?.sure) return [];
      const t = m.run.train,
        end = way < 0 ? t.calls.at(-1)! : t.calls[0];
      return [
        h(
          'span',
          {},
          `${say} `,
          h('button.link', { type: 'button', onclick: () => app.selectRun(m.run, { fly: false }) }, `${t.no} 次`),
          way < 0 ? `（${hms(end.arr)} 到${app.name(end.c)}）` : `（${hms(end.dep)} 往${app.name(t.calls.at(-1)!.c)}）`,
        ),
      ];
    });
    box.replaceChildren(
      art,
      h(
        'p',
        {},
        h('b', {}, set.name),
        ' ',
        set.tone ? `${set.tone} ` : '',
        basis(c.src === 'official' && c.tone ? 'estimate' : c.src),
      ),
      mate.length ? h('p.mates', {}, '同一組車 ', ...mate, ' ', basis('estimate')) : '',
      change,
    );
    // the pictures need the 3D code; on a slow or metered line they wait until it is there anyway
    const net = (navigator as { connection?: { saveData?: boolean } }).connection;
    if (app.micro || !net?.saveData)
      void import('../sprites.ts').then((m) => art.replaceChildren(m.strip(set, 338, 4.4))).catch(() => art.remove());
  };
  fill();
  return box;
}
