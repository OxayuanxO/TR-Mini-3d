// The entrance 鐵道迷: the six tools for those who like the railway for its own sake, and what there is to know about this site.
import { h } from '../core/dom.ts';
import type { App } from '../core/app.ts';
import { livePanel } from '../live/settings.ts';
import { aboutPanel } from './about.ts';
import { comparePanel } from './compare.ts';
import { icon } from './icons.ts';
import { goRow } from './parts.ts';
import { markOf, specialPanel } from './special.ts';
import { spotPanel } from './spot.ts';
import { yieldPanel } from './yields.ts';

export function hubPanel(app: App) {
  const { diagram } = app,
    today = () => {
      const n = { tour: 0, charter: 0, extra: 0 };
      for (const r of app.data.day(app.clock.date)) {
        const m = markOf(app, r);
        if (m) n[m.kind]++;
      }
      const say = [
        n.tour ? `觀光 ${n.tour} 班` : '',
        n.charter ? `專開 ${n.charter} 班` : '',
        n.extra ? `加班 ${n.extra} 班` : '',
      ].filter(Boolean);
      return say.length ? say.join('，') : '這天沒有觀光、專開或加班列車';
    };
  app.open(
    '鐵道迷',
    h(
      'div.hub',
      {},
      goRow(icon('star'), '今日特殊車', today(), () => specialPanel(app, diagram)),
      goRow(icon('camera'), '拍車助手', '選個地點，看接下來經過的車與光線', () => spotPanel(app)),
      goRow(icon('train'), '車輛圖鑑', '每種車的 3D 模型、編組與今天的班次', () => app.gallery()),
      goRow(icon('diagram'), '運行圖', '一條線上所有列車的時間與里程', () => {
        app.close();
        diagram.toggle(true);
      }),
      goRow(icon('meet'), '待避與交會', '誰在哪一站讓誰先走', () => yieldPanel(app, diagram)),
      goRow(icon('compare'), '改點比較', '兩個日期的時刻表差在哪裡', () => comparePanel(app, diagram)),
      h('h3', {}, '關於本站'),
      goRow(icon('pulse'), '資料狀態', '每個來源最後更新的時間', () => livePanel(app.control)),
      goRow(icon('info'), '資料來源與標示說明', '官方、推估與手動校正，授權，安裝與離線使用', () => aboutPanel(app)),
      goRow(icon('walk'), '新手引導', '帶你走一遍，約一分鐘', () => app.tour()),
    ),
    { id: 'hub' },
  );
}
