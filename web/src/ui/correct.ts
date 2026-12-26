// Track correction tool: fix platform numbers, say how a track may be used, pin trains to a track, and exchange it all as JSON.
import { h } from '../core/dom.ts';
import { basis, type App } from '../core/app.ts';
import { candidates, trackAt, type Override, type Yard } from '../../../shared/model/yard.ts';
import { callExtras, stationExtras } from './parts.ts';
import { getJson } from '../core/data.ts';
import type { StationFile } from '../scene/zone.ts';

const USE = { all: '停靠與通過', pass: '只供通過', none: '不使用' } as const;
const isOverride = (o: unknown): o is Override => {
  const x = o as Override;
  return (
    !!x &&
    typeof x.code === 'string' &&
    Array.isArray(x.tracks) &&
    Array.isArray(x.rules) &&
    [...x.tracks, ...x.rules].every((t) => Array.isArray(t.at) && t.at.length === 2 && t.at.every(Number.isFinite))
  );
};
export function download(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([`${JSON.stringify(data, null, 1)}\n`], { type: 'application/json' })),
    a = h('a', { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function editor(app: App, code: string) {
  const { data } = app,
    raw = data.rawYards[code],
    name = app.name(code),
    start: Override = structuredClone(data.local[code] ?? data.shipped[code] ?? { code, tracks: [], rules: [] });
  const of = (k: number) => {
    let t = start.tracks.find((x) => trackAt(raw, x.at) === k);
    if (!t) start.tracks.push((t = { at: raw.p[k] }));
    return t;
  };
  const apply = () => {
    const o: Override = {
      ...start,
      code,
      tracks: start.tracks.filter((t) => (t.platform ?? '') !== '' || (t.use && t.use !== 'all')),
    };
    data.saveLocal(code, o.tracks.length || o.rules.length ? o : null);
    app.toast(`已套用${name}站的校正，存在這個瀏覽器`);
  };
  const show = (k: number) => {
    if (app.micro) app.micro.highlight = { code, track: k };
    app.map.easeTo({ center: raw.p[k], zoom: Math.max(17.2, app.map.getZoom()), duration: 500 });
  };
  const platformText = (y: Yard, k: number) =>
    y.t[k]
      .slice(1)
      .filter((r) => r !== '*' && r !== '?')
      .join('、');
  const rows = raw.t.map((_, k) => {
    const cur = start.tracks.find((x) => trackAt(raw, x.at) === k);
    return h(
      'tr',
      {},
      h('td', {}, h('button.link', { type: 'button', onclick: () => show(k) }, `股道${k + 1}`)),
      h(
        'td',
        {},
        h('input', {
          type: 'text',
          value: cur?.platform ?? '',
          placeholder: platformText(raw, k) || '無資料',
          'aria-label': `股道${k + 1} 的月台`,
          size: 6,
          oninput: (e: Event) => {
            of(k).platform = (e.target as HTMLInputElement).value.trim();
          },
        }),
      ),
      h(
        'td',
        {},
        h(
          'select',
          {
            'aria-label': `股道${k + 1} 的用途`,
            onchange: (e: Event) => {
              of(k).use = (e.target as HTMLSelectElement).value as 'all';
            },
          },
          ...Object.entries(USE).map(([v, t]) => h('option', { value: v, selected: (cur?.use ?? 'all') === v }, t)),
        ),
      ),
    );
  });
  const ruleList = h('ul.rules'),
    drawRules = () =>
      ruleList.replaceChildren(
        ...start.rules.map((r, i) =>
          h(
            'li',
            {},
            `${r.no ? `${r.no} 次` : r.dir === 1 ? '所有順行列車' : r.dir === 2 ? '所有逆行列車' : '所有列車'}固定走股道${trackAt(raw, r.at) + 1}`,
            h(
              'button.link',
              {
                type: 'button',
                onclick: () => {
                  start.rules.splice(i, 1);
                  drawRules();
                },
              },
              '移除',
            ),
          ),
        ),
      );
  drawRules();
  const no = h('input', { type: 'text', inputMode: 'numeric', placeholder: '車次', size: 6, 'aria-label': '車次' }),
    to = h(
      'select',
      { 'aria-label': '股道' },
      ...raw.t.map((_, k) => h('option', { value: String(k) }, `股道${k + 1}`)),
    );
  const file = h('input', {
    type: 'file',
    accept: 'application/json',
    hidden: true,
    onchange: async () => {
      const f = file.files?.[0];
      if (!f) return;
      try {
        const json = JSON.parse(await f.text()) as unknown,
          list = (Array.isArray(json) ? json : [json]).filter(isOverride).filter((o) => data.rawYards[o.code]);
        if (!list.length) throw new Error('檔案裡沒有可用的校正資料');
        for (const o of list) data.saveLocal(o.code, o);
        app.toast(`已匯入 ${list.map((o) => app.name(o.code)).join('、')}`);
        app.close();
        editor(app, code);
      } catch (e) {
        app.toast(e instanceof SyntaxError ? '無法匯入：這不是匯出的校正檔' : `無法匯入：${(e as Error).message}`);
      }
    },
  });
  app.open(
    `校正${name}站股道`,
    h(
      'div.correct',
      {},
      h('p.note', {}, '股道編號對應地圖上的數字。月台留白代表沿用圖資。多個月台用逗號分開。'),
      h(
        'table',
        {},
        h('thead', {}, h('tr', {}, ...['股道', '月台', '用途'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', {}, ...rows),
      ),
      h('h3', {}, '固定車次的股道'),
      ruleList,
      h(
        'form.row',
        {
          onsubmit: (e: Event) => {
            e.preventDefault();
            const n = no.value.trim();
            if (!/^\w{1,5}$/.test(n)) return app.toast('請輸入車次');
            const run = data.find(app.clock.date, n),
              i = run?.train.calls.findIndex((c) => c.c === code) ?? -1;
            if (!run || i < 0) return app.toast(`${n} 次這一天沒有經過${name}站`);
            const t = run.train.calls,
              ok = candidates(
                raw,
                i ? t[i - 1].c + (t[i].alt ? '~' : '') : null,
                i < t.length - 1 ? t[i + 1].c + (t[i + 1].alt ? '~' : '') : null,
                true,
              ).map((o) => o.k);
            if (!ok.includes(+to.value))
              return app.toast(
                `圖資中 ${n} 次的行車方向接不到股道${+to.value + 1}，可用的是股道${ok.map((k) => k + 1).join('、')}`,
              );
            start.rules = start.rules.filter((r) => r.no !== n);
            start.rules.push({ at: raw.p[+to.value], no: n });
            no.value = '';
            drawRules();
          },
        },
        no,
        to,
        h('button.second', { type: 'submit' }, '加入'),
      ),
      h(
        'div.actions',
        {},
        h(
          'button.primary',
          {
            type: 'button',
            onclick: () => {
              apply();
              app.selectStation(code);
            },
          },
          '套用',
        ),
        h(
          'button.second',
          {
            type: 'button',
            onclick: () => {
              apply();
              const o = data.local[code];
              if (o) download(`${code}.json`, o);
              else app.toast('目前沒有校正可以匯出');
            },
          },
          '匯出 JSON',
        ),
        h('button.second', { type: 'button', onclick: () => file.click() }, '匯入 JSON'),
        file,
        h(
          'button.second',
          {
            type: 'button',
            onclick: () => {
              data.saveLocal(code, null);
              app.toast(`已還原${name}站`);
              app.selectStation(code);
            },
          },
          '還原',
        ),
      ),
      h('p.note', {}, '匯出的檔案放進專案的 data/overrides/，重新部署後所有人都會看到。'),
    ),
    {
      id: `correct:${code}`,
      onclose: () => {
        if (app.micro) app.micro.highlight = null;
      },
    },
  );
}
export function install() {
  stationExtras.push((app, code) => {
    const st = app.data.net.stations.get(code)!,
      y = app.data.yards[code],
      issues = h('span', {}),
      inferred = h('span', {});
    getJson<StationFile>(`stations/${code}.json`)
      .then((f) => {
        issues.textContent = f.issues.length ? `（${f.issues.join('、')}）` : '';
        const n = Object.values(f.edges).filter((e) => e.inf).length,
          longer = f.platforms.filter((p) => p.add).length,
          seen = f.platforms.filter((p) => p.fix !== undefined).length;
        inferred.textContent = [
          n ? `圖資缺 ${n} 處渡線，已依時刻表推估補上。` : '',
          seen ? `${seen} 座月台的長度依航照量測。` : '',
          longer ? `${longer} 座月台在航照上看不到，圖資又比停靠的列車短，長度為推估。` : '',
        ].join('');
      })
      .catch(() => undefined);
    return h(
      'div.quality',
      {},
      h(
        'p',
        {},
        h(`b.level-${{ 完整: 'a', 部分: 'b', 示意: 'c' }[st.level] ?? 'c'}`, {}, `股道圖資：${st.level}`),
        issues,
      ),
      inferred,
      data(app, code) ? h('p', {}, basis('manual'), ' 此站有手動校正') : null,
      h('div.actions', {}, h('button.second', { type: 'button', onclick: () => editor(app, code) }, '校正股道')),
      y.t.length ? null : h('p.note', {}, '沒有股道資料'),
    );
  });
  callExtras.push((app, run, c, i) => {
    const p = app.data.platform(run, i);
    return p && !c.pass
      ? h(
          `span.plat.${p.src}`,
          { title: { official: '官方即時看板', estimate: '依股道推估', manual: '手動校正' }[p.src] },
          p.text,
        )
      : c.hold
        ? h('span.plat.estimate', { title: '推估的運轉停車，時刻表沒有列出' }, '待避')
        : null;
  });
}
const data = (app: App, code: string) => !!(app.data.local[code] ?? app.data.shipped[code]);
