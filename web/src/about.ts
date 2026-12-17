// Where the data comes from and how far it can be trusted.
import { h } from './dom.ts';
import { basis, type App } from './app.ts';
import { choice, setTheme, type Choice } from './theme.ts';
import { welcome } from './welcome.ts';

const link = (href: string, text: string) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
export function aboutPanel(app: App) {
  const n = new Map<string, number>(); for (const s of app.data.net.stations.values()) n.set(s.level, (n.get(s.level) ?? 0) + 1);
  const row = (a: Node | string, ...b: (Node | string)[]) => h('div', {}, h('dt', {}, a), h('dd', {}, ...b));
  app.open('資料說明', h('div.about', {},
    h('p', {}, h('b', {}, '本站非臺鐵官方網站。'), '班次與票價以國營臺灣鐵路公司公告為準，搭車前請再確認。'),
    h('div.row', {}, h('label', {}, '外觀 ', h('select', { onchange: (e: Event) => setTheme((e.target as HTMLSelectElement).value as Choice) }, ...([['auto', '跟隨系統'], ['light', '淺色'], ['dark', '深色']] as const).map(([v, t]) => h('option', { value: v, selected: choice() === v }, t)))),
      h('button.link', { type: 'button', onclick: () => welcome(app, app.control) }, '再看一次歡迎說明')),
    h('h3', {}, '畫面上的標示'),
    h('dl', {},
      row(basis('official'), '停靠時刻、車站里程、票價，直接取自臺鐵開放資料。'),
      row(basis('estimate'), '通過時刻、行經股道、停靠月台、道岔動作，由時刻表與軌道圖資推算。'),
      row(basis('manual'), '有人用股道校正工具改過的股道與月台。')),
    h('h3', {}, '股道圖資完整度'),
    h('dl', {},
      row(`完整 ${n.get('完整') ?? 0} 站`, '月台、編號、道岔齊全，每條靠月台的股道都能進出。'),
      row(`部分 ${n.get('部分') ?? 0} 站`, '可以使用，但有缺口，多半是缺月台編號。車站頁會列出缺什麼。'),
      row(`示意 ${n.get('示意') ?? 0} 站`, '圖資沒有月台或股道不足，畫面上的月台是示意。')),
    h('h3', {}, '資料來源'),
    h('dl', {},
      row('時刻表、車站、里程、票價', link('https://data.gov.tw/dataset/6138', '臺鐵開放資料'), `，依政府資料開放授權條款使用。目前資料日期 ${app.data.status.published.slice(0, 10)}。`),
      row('軌道、道岔、月台、底圖', '© ', link('https://www.openstreetmap.org/copyright', 'OpenStreetMap contributors'), '，依 ODbL 授權。本站整理後的軌道資料同樣以 ODbL 釋出。'),
      row('即時誤點與營運公告', link('https://tdx.transportdata.tw/', '交通部 TDX 運輸資料流通服務'), '，需自備金鑰。停駛只採用公告文字明確寫出、或臺鐵車站看板標示取消的車次，回看過去的時刻時不套用。路線不通時，預定經過的列車停在進入中斷區間前的車站或臺鐵最後回報的位置並畫淡，那是推估位置；看板超過十分鐘沒有更新、又已晚過下一站預定時間十分鐘的列車也一樣（看板本來就不追蹤的路段，例如平溪線三貂嶺以後，不算）。列車在畫面上不會倒退。'),
      row('圖磚', link('https://openfreemap.org/', 'OpenFreeMap')))), { id: 'about' });
}
