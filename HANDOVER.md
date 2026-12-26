# 交接說明

給接手的人或 AI 模型。讀完這一份就能維護、修改與部署，不需要先前的對話紀錄。功能說明與推估依據在 [README.md](README.md)，資料授權在 [DATA-LICENSE.md](DATA-LICENSE.md)。

最後更新：2026-12-25

## 一、現況

- 網站：https://oxayuanxo.github.io/TR-Mini-3d/ ，由 GitHub Pages 提供，沒有後端，沒有任何金鑰。
- 程式：Node 24 以上直接執行 TypeScript（不編譯），npm workspaces 分成 `pipeline`（資料）與 `web`（網頁）。網頁用 Vite、MapLibre GL、three.js，沒有前端框架。
- 功能已經完整，進入低維護階段。每天的更新、檢查、部署與失敗通知都由 `.github/workflows/pages.yml` 處理。

## 二、多久要維護一次

| | 間隔 | 要做什麼 |
|---|---|---|
| 最短 | 1 個月 | 看一眼儲存庫的 Issues。沒有新的就結束，約 1 分鐘。 |
| **建議** | **6 個月** | 照下面的「半年檢查」做一遍，約 30 分鐘。臺鐵大改點後也值得做一次。 |
| 最長 | 約 16 個月（到 2028 年 4 月） | Node 24 在 2028-04-30 停止支援，GitHub Actions 的版本也大約在那前後要換。超過以後每日更新可能停擺。 |

**收到失敗通知時**：出現「每日更新或部署失敗」的 issue，60 天內處理就好。臺鐵一次公布約 60 天的時刻表，這段時間網站的班次仍然正確（只少了臨時加開、停駛與改點）。超過 60 天，網站會借用最後一週同一個星期幾的班次，並用紅字註明，不會變成空白。

**完全不管會怎樣**：網站會一直開得起來。先壞的是「時刻表是不是最新」，不是網站本身。

### 半年檢查

1. 看 Issues。「每日檢查發現差異」不影響網站，代表臺鐵改點後推估的準確度變了，看紀錄再決定要不要調整。
2. `npm ci && npm run data && npm run check && npm run build && npm run smoke`，全部通過就沒事。
3. 編組運用改版時，更新 `data/formations.json`（見第六節）。不更新也能跑，只是區間車與 EMU3000 色帶的推估會慢慢變差。
4. `npm outdated` 看套件。maplibre-gl 與 three 換大版本前先讀它們的變更說明，換完一定要跑 `npm run smoke`。
5. 看 Actions 紀錄裡有沒有「deprecated」警告，有就把 `pages.yml` 裡的版本號往上調。

## 三、哪些資料會自己更新

| 資料 | 怎麼更新 | 過期或抓不到時 |
|---|---|---|
| 時刻表、備註、加班車、專開車、停駛、改點 | 每天 04:20 重抓，13:10 補跑一次（GitHub 常晚一到數小時開始） | 重試三次，仍失敗就保留上一版並開 issue；用完後借同星期幾的班次 |
| 股道、停靠月台、待避、通過時刻的推估 | 每天跟著時刻表重算 | 同上 |
| 車型推估 | 開網頁時計算。車次換人跑時（起訖站和 `duty-trains.json` 不同），自動改用一般規則 | 標「推估」 |
| 新增車站、新車種 | 自動加入。新站先放在所屬路線的對應位置，沒有股道圖 | 不會漏車、不會壞掉 |
| 票價與費率 | 每 7 天重抓（約 171 MB），費率由票價表反推 | 沿用上一次的，畫面註明日期 |
| 即時誤點、公告、停駛、事故 | 開著網頁時由瀏覽器直接問 TDX，需要訪客自己的金鑰 | 自動回到時刻表模式 |
| 底圖 | OpenFreeMap 線上圖磚 | 列車、軌道、海岸線照常顯示 |
| 日出日落 | 依日期計算 | 不會過期 |
| 網站本身 | 訪客離開 30 分鐘以上再回來會自動換新版，其餘時候出現「更新」提示 | 舊分頁找不到檔案時會自己重新整理 |

**不會自己更新**（變動很慢，要人判斷）：軌道與月台圖資 `data/rail`、航照校準與量測、平交道、警示燈清單、各站月台用途表 `data/platform-use.json`（2026-12-24 取自中文維基百科）、編組運用 `data/formations.json`、站名的日文韓文與注音、電子票證規定 `data/ticket-rules.json`、低倍率地形 `web/public/hills`、車輛模型。

排程不會因為 60 天沒有活動而被 GitHub 停用：每天的存檔提交算活動，工作流程也會自己重新啟用。

## 四、目錄

```
pipeline/src/   資料：抓取、存檔、建路網、推估、所有檢查
  fetch-ods.ts archive.ts        抓臺鐵開放資料、存成 data/archive（每種時刻表只存一次）
  build-web-data.ts plan.ts      算出網頁要的資料（web/public/data，不進儲存庫）
  track-graph.ts build-network.ts grade.ts   從 OpenStreetMap 建出 data/rail
  curves.ts cant.ts overhead.ts tunnels.ts   彎道、超高、電車線、隧道
  use.ts platform-use.ts         月台用途表與股道的對應
  check-*.ts test-*.ts           檢查
shared/         兩邊都用：engine（列車在哪裡）、dispatch（排股道）、yard、turns、fare、compare、crossing
web/src/        網頁
  main.ts app.ts clock.ts data.ts   進入點、共用介面、時鐘、資料
  micro.ts zone.ts way.ts           3D 畫面、一個車站的軌道、列車走的路
  draft/                            軌道、月台、隧道與電車線的幾何，在背景執行緒計算
  builder.ts track/ station/ tunnel.ts overhead.ts crossing/   用程式產生的模型
  cars/ ride/ pids/                 列車、車內、車內顯示器
  train.ts panels.ts trip.ts spot.ts special.ts compare.ts yields.ts diagram.ts   各個面板
  livepanel.ts live.ts notices.ts incident.ts   即時資料與事故
  late.ts                                       誤點標示、按鈕與清單
  guide.ts welcome.ts               新手引導、首次使用的詢問
  pwa.ts sw.ts                      安裝、離線、換新版
worker/         網站後端：/api/live 等（Cloudflare Worker 與 Durable Object），設定在 wrangler.jsonc
tools/          瀏覽器操作測試與平行檢查
data/           進儲存庫的資料；每個檔的來源見 DATA-LICENSE.md
```

一天的流程：`fetch-ods` → `archive` → `build-web-data`（內含排點與排股道）→ `check-data`（把關）→ `vite build` → 部署 → 另一個工作跑完整檢查。

## 五、修改、檢查、部署

```bash
npm ci
npm run data                 # 產生 web/public/data
npm start                    # http://localhost:8787
npm run check                # 24 項檢查，逐項執行
tools/checks.sh              # 同樣的檢查，6 個一起跑，約 1 分鐘；輸出在 local/checks
npm run build && npm run smoke   # 真的打開瀏覽器操作一遍，約 1 分鐘，需要 Chrome
```

- `npm run smoke` 會在電腦與手機尺寸各操作一次：搜尋、所有面板、3D、平交道、車內視角、42 組車輛模型、新手引導、分享連結、離線、過期的時刻表，以及用假資料演一次突發事件（沒有公告、只有最新消息、恢復平常）。`OUT=資料夾` 會留下截圖，**改過畫面一定要看截圖**，檢查程式看不出「醜」。
- 推送到 `main` 就會跑全部檢查並部署，約 6 分鐘。機器人每天會提交存檔，推送前先 `git pull --rebase`。
- `npm run data` 會改動 `data/plans.json` 與 `data/archive`。那是機器人每天提交的內容，自己的提交不要帶進去：`git checkout -- data/archive data/plans.json`。
- 部署後測線上的網站：`LIVE=https://oxayuanxo.github.io/TR-Mini-3d/ npm run smoke`。
- 專案網址有子路徑。要測和線上相同的情況：`BASE_PATH=/TR-Mini-3d/ npx vite build web --outDir /tmp/sub`，再 `SITE=/tmp/sub/ BASE_PATH=/TR-Mini-3d/ npm run smoke`。

## 六、常見工作

**臺鐵改了編組運用**：在 `data/formations.json` 的 `duties` 與 `tones` 加上新的 `periods`，再執行 `npm run duties`（記下每個車次現在的起訖站）。

**新車站要有股道與月台**：先確認 OpenStreetMap 已經畫好，下載 [Geofabrik 台灣圖資](https://download.geofabrik.de/asia/taiwan.html)存成 `raw/taiwan.osm.pbf`，依序執行：

```bash
npm run osm -w pipeline
node pipeline/src/infer-crossovers.ts && node pipeline/src/build-network.ts
npm run platforms && node pipeline/src/build-network.ts
npm run boards && npm run scene && node pipeline/src/match-crossings.ts
npm run data && npm run check
```

這會重建全線。航照校準依圖資的節點編號對應，圖資改過的地方會失去校準，所以沒有必要就不要重建。重建後務必比對前後的總量（隧道長度、道岔數、電桿數），2026-12 曾經因為一行程式讓 13 站的隧道牆消失，當時的檢查沒有抓到，現在 `test-tunnel` 會抓。

**每日更新失敗**：打開 issue 裡的紀錄。最常見的是臺鐵網站暫時連不上，隔天會自己恢復並關閉 issue。連續三天以上，檢查 `pipeline/src/fetch-ods.ts` 的下載網址是否改了（到 [data.gov.tw 資料集 6138](https://data.gov.tw/dataset/6138) 對照）。

**`check:data` 擋下更新**：它要求未來 7 天都有班次、班次數和平常相近、97% 以上的班次走得通、98% 以上的停靠有股道。擋下代表資料真的不正常，先看是不是臺鐵那邊缺檔。

**TDX 改版**：呼叫都在 `shared/tdx.ts`，網頁與本機伺服器共用。

**加一款車**：`web/src/cars/stock.ts` 登記，`data/formations.json` 的 `sets` 排編組，車廂內裝的顏色與座椅在 `web/src/ride/room.ts` 的 `LOOKS`。側面的臺鐵標誌與車號用 `gear.ts` 的 `plateOf`。見 README 的「列車模型」。

## 七、一定要遵守

1. **任何金鑰都不能進儲存庫或打包結果。**`.env` 不提交；訪客的金鑰只存在自己的瀏覽器、只送往 TDX。推送前跑 `npm run check:secrets`。
2. **不捏造資料。**畫面分「官方」「推估」「手動校正」。查不到就寫查不到。
3. **不寫死任何事故。**一律從公告與看板推出，恢復後自動消失。
4. **不複製其他專案的模型、程式與素材。**車內顯示器取自同一作者的 [TR-PIDS-Onboard-Simulator](https://github.com/OxayuanxO/TR-PIDS-Onboard-Simulator)，是唯一例外。
5. **模型照實物。**尺寸依實際數據，外觀參考營運中的照片，而且要多張比對；剛出廠還貼著保護膠帶的照片不能照抄。電桿與電線的樣式全線一致。
6. 標示資料來源。`data/rail` 是 OpenStreetMap 的衍生資料，依 ODbL 釋出；註明不是臺鐵官方。
7. 目前不用其他雲端後端。GitHub Pages 已足夠；只有想讓訪客不填金鑰就看到即時誤點，才需要 Cloudflare Workers 之類的代理。
8. 介面文字用白話的臺灣繁體中文，直接說明，不用行銷語氣。

## 八、容易踩到的地方

- 車站檔案互相重疊，同一條軌道由最先載入的車站畫（`micro.ts` 的 `owned`）。該站卸載後，由還在的車站補畫（patch）。改這裡要跑 `test-rails` 並實際走一趟長距離。
- 軌道的幾何在背景執行緒算（`web/src/draft/worker.ts`），頁面只把算好的數字掛上畫面，所以行進時不會卡。`draft.ts`、`track/near.ts`、`tunnel.ts`、`overhead.ts` 這些檔案不能用到 `document` 或 `window`。瀏覽器沒有背景執行緒，或執行緒讀不到檔案時，`drafts.ts` 會改在頁面上分段計算，結果相同。閒置 12 秒後執行緒會結束以釋放記憶體，需要時再開，所以每次請求都要帶齊需要的資料。
- 電車線（`line`）和只有車內看得到的隧道頂（`inner`）是走近才做，12 秒用不到就拿掉。改這裡要實際坐車進出隧道，確認頂和電線一開始就在。
- 車站佔用的顯示卡記憶體有上限（`micro.ts` 的 `most`，手機 60 MB、電腦 120 MB），超過就從最遠的開始卸載。回到全臺畫面 15 秒後會釋放大部分車站（`sweep`）。
- `Builder` 的陣列比實際內容長，長度要看 `n`（頂點）和 `m`（三角形索引），不要用 `.length`。
- 只畫一次的貼圖用 `once()` 標記，送進顯示卡後畫布會縮成一個點；要重畫得先把畫布尺寸設回來。
- 地圖上自己的圖層（行程、路線、事故、位置）用 `map.ts` 的 `put()` 更新，沒有內容時會自動關閉，省下每一格的計算。
- `edges` 是自己的軌道，`more` 是鄰站的軌道，只有形狀，沒有隧道牆。
- 橋面不是一股一片。同高、相鄰的股道在 `web/src/track/deck.ts` 併成同一片，護欄只立在外側；相鄰車站的軌道（`more`）也要算進去，不然接縫會冒出護欄。改這裡要跑 `test-decks`。
- 隧道口外的山由 `web/src/track/hill.ts` 畫，形狀是示意。400 公尺以下的短隧道是穿山還是平地上的遮罩，重建路網時由 `pipeline/src/terrain.ts` 依 `raw/hills` 的地勢起伏判斷。這個資料夾不在儲存庫裡，沒有時先執行 `node pipeline/src/hills.ts` 下載，否則短隧道都會當成平地上的。
- 月台上的東西：`station/layout.ts` 決定位置，`station/build.ts` 畫；地下站的樓梯、電梯、柱子由 `station/low.ts` 決定，`tunnel.ts` 的天花板與 `station/deep.ts` 的模型都問它，改一處就好。圖資新增了地下站的樓梯或電梯，填進 `data/halls.json` 的 `mapped`。地面與高架站往下的樓梯在 `station/wells.ts`，月台地板會跟著開洞；圖資有的位置在 `data/downs.json`（`npm run scene` 產生），平面車站圖資沒有就不畫。地下站再往下的樓梯（目前只有高雄通往捷運）寫在 `data/halls.json` 的 `down`，由 `station/descent.ts` 畫。
- 點月台或軌道：`micro.ts` 的 `edgeAt` 找出點到哪個月台邊，`station/panel.ts` 是面板，`station/view.ts` 把同一套顯示器畫成平面。先後順序是列車、站名、平交道、月台；離站點 11 像素內才算點車站。
- 月台顯示器：`station/pids.ts` 畫，`station/words.ts` 是用語，`departures.ts` 找出每個股道接下來的班次。哪一站換成液晶看板了，把站碼加進 `data/platform-boards.json` 的 `lcd`（臺鐵預計 2028 年 2 月前全部換完）。改了用語或有新站名，重跑 `node pipeline/src/build-pids-fonts.ts <TR-PIDS-Simulator>/led-font.js`；缺字時 `test-ride` 會擋下，網頁上則以系統字型代替。
- 車站面板的南下、北上由 `web/src/ways.ts` 決定，順行在西部是北上、在東部是南下；`web/src/station/boards.ts` 的站名牌用同一套規則，兩邊要一起改；臺東、南迴線與支線沒有慣用的南北說法，面板改用終點站名。
- 模型送進顯示卡後，記憶體裡的副本會釋放（`handOver`）。之後還要改的幾何要標 `userData.moves`，例如尖軌。
- 每秒畫幾張由 `web/src/power.ts` 決定，手機和電腦分開。電腦：有東西在動就跟著螢幕更新。手機：跟車與搭車每秒 30 張，車內解析度 1.5 倍，手指拖曳時恢復 60 張。兩邊共通：3D 畫面裡沒有東西在動時每秒約 6 張，碰一下立刻恢復。新增會動的模型時，要讓 `micro.ts` 的 `lively` 知道它在動，不然會變成一格一格；`map.triggerRepaint` 在 `main.ts` 被攔過，手機搭車時地圖引擎自己要求的重畫不算數。「◐」選單的「畫面」可以手動改成省電或最流暢。
- 畫質會自己調整：卡頓時先降解析度，再提早換簡單模型。測量效能要等列車與車站都建好。
- 手機在背景會收走顯示卡，頁面回來時會自動重新整理，畫面由網址還原。所以新的檢視狀態都要寫進網址。
- CSS 是全站共用的一個檔案，短的類別名稱容易互相影響。新樣式請加上面板的前綴，例如 `.spot .pass`。
- 看板的取消標記（`RunningStatus` 2）是「哪幾站不停」的唯一來源；TDX 時刻表的 `SuspendedFlag` 事故當天不會更新。標記過了預定時間會一站一站撤掉，所以同一班車的標記會越來越少：`shared/cancel.ts` 的 `startFrom`（從哪一站開始行駛）和 `cutFrom`（從哪一站起取消）都要考慮這點，終點站有沒有標記是分辨「前段停駛」與「全程停駛」的關鍵。標記可能已經撤掉的站由 `doubtful` 找出，畫面標「可能停駛」，列車留在最後回報的地方，不往那裡開。
- 即時看板會倒退：2026-12-25 20:31 那次回應把 477、2253 次退回半小時前的紀錄，下一次又恢復；也有同一班車兩筆、或漏掉一兩班的情形。`shared/tdx.ts` 的 `keepNewer` 只留最新的一筆，別拿掉。
- 列車動態看板從不回報「抵達終點站」（2026-12-16 到 25 的 9,901 筆裡一筆都沒有，而且全部是「離開」）。`nextReport` 因此不算終點站，否則最後一段的正常列車會被當成失聯。
- 停著的列車，看板每分鐘更新一次、誤點跟著增加；超過三分鐘沒更新就是已經開走，不能再說它停在原地。
- 臺鐵有兩個公告來源，TDX 分別是 `TRA/Alert` 與 `v3/Rail/TRA/News`。大事故常常只有後者，而且慢一小時、不會撤下。讀法在 `parseNews`，算數多久在 `livepanel.ts` 的 `newsNow`。消息只用來說明狀況，不會讓列車從地圖上消失。
- 沒有任何公告的大誤點由 `shared/jam.ts` 判斷，門檻用 163 次平日看板量過，不會誤報；調整前先用 `local/delays` 的紀錄重算。
- 東正線走逆行（單數車次），西正線走順行（雙數），東部也一樣。單線行車時 `zone.ts` 的 `turned` 把另一方向的路徑倒過來用。
- 公告文字的判讀在 `shared/tdx.ts`（`impactOf`、`sinceOf`、`expectOf`、`readNotice`）。同一則公告會越寫越長，以最後說的狀態為準，「預計恢復」不算恢復。遇到看錯的公告，把原文加進 `pipeline/src/test-live.ts` 再改。前端不能用正規表示式的 look-behind，舊版 Safari 會整頁打不開。
- 看板的 `Platform` 欄位一直是空的，所以停靠月台沒有官方答案可以核對。推估和各站公開的月台用途表約 98% 一致。

## 九、已知限制

- 開發時只在模擬的手機上測（Chrome、CPU 放慢 4 倍、4G 網速）。實機只有 iPhone 13 的使用回報（2026-12-25）：連玩 10 分鐘不卡，但是很燙，因此加了上面的省電規則；加了之後還沒有實機回報。
- 竹田、歸來、麟洛的月台只有 3 至 4 公尺寬，樓梯在月台外側，沒有畫；約 70 座平面島式月台在圖資裡查不到怎麼進出，也沒有畫。
- DR1000、DR3100 與觀光列車查不到車內顯示器的資料，借用 EMU800 的版面並註明。
- 25 組道岔的尖軌離另一股鋼軌約近 1 公分，看不出來。
- 編組運用表沒有列到的車次，車型約七成猜對。
- 1.2% 的正線軌道位置沒有可靠的航照可以校準；軌道高度、隧道深度與電桿位置是示意。
- 一班車（6555 次，仁德到大湖）照時刻表要跑到時速 162 公里，是時刻表本身的問題。

效能基準（2026-12-25，模擬手機，CPU 放慢 4 倍）：首次下載 0.85 MB，4G 下約 1.5 秒可操作、2.4 秒地圖完成；全臺 60 fps，臺北站 3D、駕駛艙、乘客窗都約 59 fps，坐車 12 至 14 秒掉 6 至 9 格。整個分頁的記憶體：臺北站約 295 MB，連看 20 站後約 645 MB，回到全臺 17 秒後約 260 MB。改動後明顯變差時，先查 `micro.ts` 每一格做了什麼。

耗電基準（同日，同一臺電腦的內建顯示晶片，每秒顯示卡忙碌的毫秒數，舊版 → 新版）：模擬手機看車站 228 → 61、跟車 430 → 258、駕駛艙 414 → 203、乘客窗 497 → 226；電腦版看車站 629 → 102、駕駛艙不變（約 540）。這只能比較前後，不能換算成手機的溫度。
