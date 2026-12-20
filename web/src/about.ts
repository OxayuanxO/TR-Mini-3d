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
      row(basis('official'), '停靠時刻、車站里程、票價，直接取自臺鐵開放資料。車種名稱寫明型號的列車（例如 EMU3000、普悠瑪），以及備註公告有親子車廂的推拉式自強，車型也算官方。'),
      row(basis('estimate'), '通過時刻、行經股道、停靠月台、道岔動作，由時刻表與軌道圖資推算。區間車與多數觀光列車的車型和節數，依機務段編組運用推測，和當天實際派車可能不同。'),
      row(basis('manual'), '有人用股道校正工具改過的股道與月台，以及你在班次面板裡自己換過的車型。')),
    h('h3', {}, '特殊車、日夜與駕駛室'),
    h('dl', {},
      row('特殊車', '專開列車、加班車與行駛日期取自臺鐵時刻表。哪一組觀光列車來跑，除了時刻表備註寫明的車次，都是依車種和路線推測。地圖上以金色星號標示，點選後才顯示名稱，虛線框表示推測。'),
      row('EMU3000 色帶', '車廂連接處上緣的色帶有紅（熱情）、藍（知性）、綠（靜謐）和四彩特仕（加上代表豐饒的黃）。特仕車看時刻表車種就能分辨；其他三色臺鐵沒有公布當天派哪一組，這裡依各機務段的編組運用推測。'),
      row('推拉式自強的編組', '常態是 12 節客車加前後機車，共 14 節。第 12 車在臺鐵備註公告的班次是親子車廂，在車種寫明有自行車車廂的班次是多用途車廂，其他班次是一般座位。連假加掛的第 13 車或第 1A 車，時刻表不會寫，可以在班次面板按「依據與更換」自己換上。'),
      row('日夜', '依臺灣的日出日落時間算太陽位置，跟著時間軸走，不含天氣。可以在右上的 ◐ 關掉。'),
      row('列車面板', '沒有誤點時，到開時間就是臺鐵時刻表。誤點時劃掉原時刻，改寫原時刻加上臺鐵回報的誤點，是推估；已經過的站只有原定時刻，實際幾分到沒有公開資料。待避與交會由兩班車的時刻推算，其中一班誤點時，實際順序由臺鐵調度。'),
      row('駕駛室', '軌道、道岔和月台依圖資；電線桿、電車線、隧道內壁和房屋是示意，沒有號誌。速度由時刻表推估，排點以 130 公里為上限，追回誤點時最多 140 公里。'),
      row('拍車助手', '通過時刻是推估，可能差一兩分鐘。順光、逆光只看太陽方向，沒有考慮山、建築和天氣。')),
    h('h3', {}, '股道圖資完整度'),
    h('dl', {},
      row(`完整 ${n.get('完整') ?? 0} 站`, '月台、編號、道岔齊全，每條靠月台的股道都能進出。'),
      row(`部分 ${n.get('部分') ?? 0} 站`, '可以使用，但有缺口，多半是缺月台編號。車站頁會列出缺什麼。'),
      row(`示意 ${n.get('示意') ?? 0} 站`, '圖資沒有月台或股道不足，畫面上的月台是示意。')),
    h('h3', {}, '列車模型'),
    h('p', {}, '車輛外觀參考公開照片與車輛尺寸，由本站自行建模，沒有使用其他專案的模型，也沒有放上授權角色與官方標誌。彩繪列車的圖案是示意。'),
    h('h3', {}, '資料來源'),
    h('dl', {},
      row('時刻表、車站、里程、票價', link('https://data.gov.tw/dataset/6138', '臺鐵開放資料'), `，依政府資料開放授權條款使用。目前資料日期 ${app.data.status.published.slice(0, 10)}。`),
      row('軌道、道岔、月台、底圖', '© ', link('https://www.openstreetmap.org/copyright', 'OpenStreetMap contributors'), '，依 ODbL 授權。本站整理後的軌道資料同樣以 ODbL 釋出。'),
      row('即時誤點與營運公告', link('https://tdx.transportdata.tw/', '交通部 TDX 運輸資料流通服務'), '，需自備金鑰。停駛只採用公告文字明確寫出、或臺鐵車站看板標示取消的車次，回看過去的時刻時不套用。路線不通時，預定經過的列車停在進入中斷區間前的車站或臺鐵最後回報的位置並畫淡，那是推估位置；過了下一站預定時間二十分鐘、看板還沒有更新的列車也一樣，附近另有列車停住時縮短為十分鐘（看板本來就不追蹤的路段，例如平溪線三貂嶺以後，不算）。看板標示半路起取消的列車只畫到取消前，最後回報的三十分鐘後從地圖拿掉。列車在畫面上不會倒退。看板的誤點每分鐘才更新一次、以整分鐘計，所以畫面上的列車會稍微放慢或加快來對上回報，最快不超過時速 140 公里，多出來的時間在停站時補。文字寫的誤點一律是臺鐵回報的數字。'),
      row('EMU3000 與區間車的編組運用', link('https://taiwanrailwiki.miraheze.org/wiki/%E9%99%84%E4%BB%B6:%E8%87%BA%E9%90%B5EMU3000%E5%9E%8B%E9%9B%BB%E8%81%AF%E8%BB%8A', '臺灣鐵道維基館'), '，EMU3000 是 2026-12-15 的版本，區間車是 2026-12-29 起的版本，由車迷整理，依 CC BY-SA 4.0 授權。'),
      row('圖磚', link('https://openfreemap.org/', 'OpenFreeMap')))), { id: 'about' });
}
