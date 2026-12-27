// What TRA's boards show by themselves, before or without a notice: trains very late around one place, trains standing still, trains marked as cancelled.
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import { heading } from './aftermath.ts';
import type { Jam } from './told.ts';
import { cutText, jamTitle, loose, lost, marked } from './notices.ts';

/** Many trains very late around one place, which TRA has not spoken of. */
export function jamList(app: App) {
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
        ...heading(app, { where: j.where, runs: j.runs.map((x) => x.run), still: false }),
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
export function stallList(app: App) {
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
        ...(g.runs.length > 1 ? heading(app, { where: g.where, runs: g.runs.map((x) => x.run), still: true }) : []),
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
export function boardCancels(app: App) {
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
