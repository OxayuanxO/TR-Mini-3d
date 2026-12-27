// 車輛圖鑑: every set the site can draw, to turn round and look at up close, with its formation and today's trains.
import { headKey } from './parts.ts';
import { h } from '../core/dom.ts';
import { basis, type App } from '../core/app.ts';
import type { Run } from '../core/data.ts';
import { hms } from '../../../shared/model/engine.ts';
import { dark } from '../core/theme.ts';
import { fullName } from '../core/rolling.ts';
import { depot } from '../scene/cars/depot.ts';
import { Fleet } from '../scene/cars/fleet.ts';
import { carMaterial, makeLook, setNight } from '../scene/cars/material.ts';
import { isEngine, numbers, ROLE, STOCK, type Lod } from '../scene/cars/stock.ts';
import { lengthOf, strip, unitsOf } from './sprites.ts';

import { Stage } from './stage.ts';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let last = 'emu3000';
export function openGallery(app: App, id?: string) {
  document.querySelector('dialog.gallery')?.remove();
  const { rolling } = app.data;
  if (id && rolling.sets[id]) last = id;
  const stage = new Stage(),
    list = h('div.sets', { role: 'group', 'aria-label': '選擇車輛' }),
    formation = h('div.formation'),
    info = h('div.set-info'),
    which = h('p.note', { 'aria-live': 'polite' }),
    buttons = new Map<string, HTMLButtonElement>();
  const today = new Map<string, Run[]>();
  for (const r of app.data.day(app.clock.date)) {
    const k = rolling.of(r).id;
    (today.get(k) ?? today.set(k, []).get(k)!).push(r);
  }
  const close = () => dialog.close();
  const choose = (k: string) => {
    last = k;
    const set = rolling.sets[k],
      units = unitsOf(set),
      scale = 6.5;
    for (const [x, b] of buttons) b.setAttribute('aria-pressed', String(x === k));
    buttons.get(k)!.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    stage.show(units);
    let x = 0;
    const nums = numbers(set.cars, set.nums),
      coaches = nums.filter(Boolean).length,
      label = (i: number) =>
        [nums[i] ? `第 ${nums[i]} 車` : isEngine(units[i].id) ? '機車' : '', ROLE[units[i].id]]
          .filter(Boolean)
          .join('，');
    const marks = units.map((u, i) => {
      const w = STOCK[u.id].len * scale,
        b = h(
          'button.car',
          {
            type: 'button',
            'aria-label': label(i),
            title: label(i),
            style: `left:${x}px;width:${w}px`,
            onclick: () => stage.car(i),
          },
          units.length > 1 ? nums[i] : '',
        );
      x += w;
      return b;
    });
    const pick = (i: number, quiet = false) => {
      marks.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
      which.textContent = units.length > 1 ? label(i) : '';
      if (!quiet)
        marks[i].scrollIntoView({ block: 'nearest', inline: 'center', behavior: still() ? 'auto' : 'smooth' });
    };
    stage.onpick = pick;
    formation.replaceChildren(
      h('div.formation-in', { style: `width:${Math.ceil(x)}px` }, strip(set, Math.ceil(x), scale, 0), ...marks),
    );
    formation.scrollLeft = 0;
    pick(0, true);
    const runs = (today.get(k) ?? []).sort((a, b) => a.train.start - b.train.start),
      next = runs.filter((r) => r.train.end > app.clock.sec),
      some = (next.length ? next : runs).slice(0, 10);
    info.replaceChildren(
      h('h3', {}, fullName(set)),
      h('p', {}, set.text),
      which,
      h(
        'p.note',
        {},
        `${coaches && coaches < units.length ? `${coaches} 節客車，含機車${set.cars.some((c) => c.includes('van-')) ? '與行李車' : ''}共 ${units.length} 輛` : `${units.length} 節`}，約 ${Math.round(lengthOf(set))} 公尺`,
      ),
      runs.length
        ? h(
            'p.note',
            {},
            `這天有 ${runs.length} 班以這款車表示 `,
            basis(
              runs.some((r) => {
                const c = rolling.of(r);
                return c.tone || c.src === 'estimate';
              })
                ? 'estimate'
                : 'official',
            ),
            runs.length > some.length ? `，現在在跑和接下來的 ${some.length} 班，依發車時刻：` : '：',
          )
        : h('p.note', {}, '這天的時刻表沒有班次使用這款車。想看它上路，可以在任何一班車的面板按「依據與更換」。'),
      h(
        'div.next',
        {},
        ...some.map((r) =>
          h(
            'button.chip',
            {
              type: 'button',
              onclick: () => {
                close();
                app.selectRun(r, { near: true });
              },
            },
            h('b.no', {}, r.train.no),
            ` ${hms(r.train.calls[0].dep)} ${app.name(r.train.calls[0].c)}`,
          ),
        ),
      ),
    );
  };
  const groups = [...new Set(Object.values(rolling.sets).map((s) => s.group))];
  list.append(
    ...groups.flatMap((g) => [
      h('h3', {}, g),
      ...Object.entries(rolling.sets)
        .filter(([, s]) => s.group === g)
        .map(([k, s]) => {
          const b = h(
            'button.set',
            { type: 'button', 'aria-pressed': 'false', onclick: () => choose(k) },
            strip(s, 208, 4),
            h('span', {}, fullName(s)),
          );
          buttons.set(k, b);
          return b;
        }),
    ]),
  );
  const night = h(
    'button',
    {
      type: 'button',
      'aria-pressed': String(stage.night),
      onclick: () => {
        stage.light(!stage.night);
        night.setAttribute('aria-pressed', String(stage.night));
      },
    },
    '夜間',
  );
  const dialog = h(
    'dialog.gallery',
    {
      'aria-labelledby': 'gallery-title',
      onclose: () => {
        stage.close();
        dialog.remove();
      },
    },
    h('header', {}, h('h2', { id: 'gallery-title' }, '車輛圖鑑'), headKey('button.close', 'close', '關閉', close)),
    h(
      'div.gallery-in',
      {},
      list,
      h(
        'div.show',
        {},
        h(
          'div.stage-box',
          {},
          stage.canvas,
          h(
            'div.tabs',
            { role: 'group', 'aria-label': '視角' },
            ...(
              [
                ['front', '車頭'],
                ['side', '側面'],
                ['above', '車頂'],
              ] as const
            ).map(([v, t]) => h('button', { type: 'button', onclick: () => stage.view(v) }, t)),
            night,
          ),
        ),
        formation,
        info,
      ),
    ),
  );
  document.body.append(dialog);
  dialog.showModal();
  choose(last);
}
