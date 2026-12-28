# 交接說明

給接手的人或 AI 模型。讀完這一份就能維護、修改與部署，不需要先前的對話紀錄。功能說明與推估依據在 [README.md](README.md)，資料授權在 [DATA-LICENSE.md](DATA-LICENSE.md)。

最後更新：2026-12-27（v2，交付報告在 [docs/v2/report.md](docs/v2/report.md)）

## 一、現況

- 網站在 Cloudflare Workers 上：網頁是靜態檔，`/api/live` 由同一個專案裡的一個小程式提供即時誤點、公告與事故。設定在 `wrangler.jsonc`。
- 兩個站：正式站 `tra-mini-3d`（https://tra-mini-3d.oxayuanxo.workers.dev ，2026-12-27 上線），預覽站 `tra-mini-3d-preview`（https://tra-mini-3d-preview.oxayuanxo.workers.dev ）。推送到 `main` 部署正式站，推送到其他分支部署預覽站。
- 後端壞掉、額度用完或連不上時，網頁自動改成依時刻表推測，不會壞。
- 程式：Node 24 以上直接執行 TypeScript（不編譯），npm workspaces 分成 `pipeline`（資料）與 `web`（網頁）。網頁用 Vite、MapLibre GL、three.js，沒有前端框架。
- 功能已經完整，進入低維護階段。每日更新、檢查、部署、退回與通知都由 `.github/workflows/` 處理，說明見 [docs/v2/architecture.md](docs/v2/architecture.md) 第五節。
- 會變的參數（網址、間隔、門檻、縮放層級、每月點數）都在 `shared/config.ts`。
- v1 的最後一版在標籤 `backup/v1-before-rewrite`。舊網址 https://oxayuanxo.github.io/TR-Mini-3d/ 只剩一個轉址頁（工作流「舊網址改成轉址」），不要關掉 GitHub Pages。

## 二、多久要維護一次

| | 間隔 | 要做什麼 |
|---|---|---|
| 最短 | 1 個月 | 看一眼儲存庫的 Issues。沒有新的就結束，約 1 分鐘。 |
| **建議** | **6 個月** | 照下面的「半年檢查」做一遍，約 30 分鐘。臺鐵大改點後也值得做一次。 |
| 最長 | 約 16 個月（到 2028 年 4 月） | Node 24 在 2028-04-30 停止支援，GitHub Actions 的版本也大約在那前後要換。超過以後每日更新可能停擺。 |

**收到通知時**：每種問題最多一個 issue，恢復後會自己關閉。

| issue | 要做什麼 |
|---|---|
| 每日更新或部署失敗 | 60 天內處理就好。臺鐵一次公布約 60 天的時刻表，這段時間網站的班次仍然正確（只少了臨時加開、停駛與改點）。超過 60 天會借用最後一週同一個星期幾的班次，並用紅字註明 |
| 每日檢查發現差異 | 可以不處理。臺鐵改點後推估的準確度變了 |
| TDX 金鑰需要處理 | 到 GitHub Secrets 更換金鑰，下次部署（最慢隔天）生效；要馬上生效就到 Actions 手動執行「每日更新」。沒換以前用備用金鑰，或依時刻表推測 |

**完全不管會怎樣**：網站會一直開得起來。先壞的是「時刻表是不是最新」，不是網站本身。

### 半年檢查

1. 看 Issues。
2. `npm ci && npm run build && npm run check && npm run smoke && npm run smoke:api`，全部通過就沒事。
3. 編組運用改版時，更新 `data/formations.json`（見第六節）。不更新也能跑，只是區間車與 EMU3000 色帶的推估會慢慢變差。
4. `npm outdated` 看套件。maplibre-gl 與 three 換大版本前先讀它們的變更說明，換完一定要跑 `npm run smoke`。Wrangler 換版後跑 `npm run smoke:api`。
5. 看 Actions 紀錄裡有沒有「deprecated」警告，有就把工作流裡的版本號往上調。
6. Cloudflare 權杖若設了到期日，到期前要重建並更新 GitHub Secrets。

### 金鑰與權杖

| 位置 | 名稱 |
|---|---|
| GitHub Secrets | `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` |
| GitHub Secrets，部署時自動送進 Cloudflare 的 Worker Secrets | `TDX_CLIENT_ID`、`TDX_CLIENT_SECRET`；備用（可不填）`TDX_CLIENT_ID_2`、`TDX_CLIENT_SECRET_2`、`TDX_POINTS_2` |

金鑰只在 GitHub 管理，正式站與預覽站用同一份；從 GitHub 刪掉不會刪除 Cloudflare 上已有的，要停用就到 Cloudflare 刪，或在 TDX 停用該金鑰。`/api/health` 看得到用哪一把金鑰、用了幾點、每個來源最後成功的時間，不會顯示金鑰本身。

## 三、哪些資料會自己更新

| 資料 | 怎麼更新 | 過期或抓不到時 |
|---|---|---|
| 時刻表、備註、加班車、專開車、停駛、改點 | 每天 04:20 重抓，13:10 補跑一次（GitHub 常晚一到數小時開始） | 重試三次，仍失敗或沒通過檢查就保留上一版；兩次都失敗才開 issue；用完後借同星期幾的班次 |
| 股道、停靠月台、待避、通過時刻的推估 | 每天跟著時刻表重算 | 同上 |
| 車型推估 | 開網頁時計算。車次換人跑時（起訖站和 `duty-trains.json` 不同），自動改用一般規則 | 標「推估」 |
| 新增車站、新車種 | 自動加入。新站先放在所屬路線的對應位置，沒有股道圖 | 不會漏車、不會壞掉 |
| 票價與費率 | 每 7 天重抓（約 171 MB），費率由票價表反推 | 沿用上一次的，畫面註明日期 |
| 即時誤點、公告、停駛、事故 | 有人開著網頁時，由後端向 TDX、臺鐵網站與示警平台查詢，所有訪客共用同一份。來源見 [docs/v2/sources.md](docs/v2/sources.md) | 換下一個來源；全部失敗就依最後的誤點推測，再久就依時刻表推測，畫面會註明 |
| 過去各天的實際運行（往回看用） | 有人開著網頁時由後端記下，保留 8 天；沒記到的日子由每日更新向 TDX 歷史資料補，點數不夠就不補（`npm run ran`，存在 `data/ran`，保留 30 天） | 畫面註明沒有紀錄，依時刻表 |
| 各站的待避習慣（推算誤點時在哪一站讓車） | 每日更新從實際運行學（`npm run learn`，存在 `data/holds.json`），不花點數 | 沿用之前學到的 |
| 底圖 | OpenFreeMap 線上圖磚 | 列車、軌道、海岸線照常顯示 |
| 日出日落 | 依日期計算 | 不會過期 |
| 網站本身 | 訪客離開 30 分鐘以上再回來會自動換新版，其餘時候出現「更新」提示 | 舊分頁找不到檔案時會自己重新整理 |

**不會自己更新**（變動很慢，要人判斷）：軌道與月台圖資 `data/rail`、航照校準與量測、平交道、警示燈清單、各站月台用途表 `data/platform-use.json`（2026-12-24 取自中文維基百科）、編組運用 `data/formations.json`、站名的日文韓文與注音、電子票證規定 `data/ticket-rules.json`、低倍率地形 `web/public/hills`、車輛模型。

排程不會因為 60 天沒有活動而被 GitHub 停用：每天的存檔提交算活動，工作流程也會自己重新啟用。

## 四、目錄

```
pipeline/src/   資料：抓取、存檔、建路網、推估、把關
  fetch-ods.ts archive.ts        抓臺鐵開放資料、存成 data/archive（每種時刻表只存一次）
  build-web-data.ts plan.ts      算出網頁要的資料（web/public/data，不進儲存庫）
  check-data.ts shapes.ts        發布前的把關：格式、筆數、和上一版比較、整天的列車
  track-graph.ts build-network.ts grade.ts   從 OpenStreetMap 建出 data/rail
  ran.ts fetch-ran.ts            過去各天的實際運行，在點數內向 TDX 歷史資料補
  curves.ts cant.ts overhead.ts tunnels.ts   彎道、超高、電車線、隧道
  use.ts platform-use.ts         月台用途表與股道的對應
shared/         網頁、後端與資料處理共用
  config.ts                      會變的參數都在這裡
  model/                         推測模型：行程、誤點、移動、會車、封閉、看板判讀
  tdx.ts notice.ts words.ts live.ts   TDX 呼叫、公告判讀、/api/live 的格式
worker/         後端：index.ts（路由）、hub.ts（保管即時資料）、sources.ts（各來源）、keys.ts（金鑰）、budget.ts 與 mode.ts（額度與查詢間隔）、desk.ts（整理）
web/src/        網頁
  core/                          時鐘、資料、網址、返回、省電、離線（pwa.ts、sw.ts）、鍵盤
  map/                           底圖、圖標與路線、位置、日夜
  ui/                            四個分頁與各個面板、時間列、運行圖（diagram/）、樣式（css/）
  live/                          取得與降級、誤點標示、事故、公告、訪客自備金鑰
  scene/                         3D：track/ station/ cars/ ride/ pids/ crossing/ draft/，draft 在背景執行緒計算
tests/          model、scene、live、worker、pipeline 五組檢查
tools/          瀏覽器操作測試（smoke/）、後端測試、部署與上線檢查、平行檢查
data/           進儲存庫的資料；每個檔的來源見 DATA-LICENSE.md
```

一天的流程：`fetch-ods` → `archive` → `build-web-data`（內含排點與排股道）→ `vite build` → `check-data`、`check-build`、`check-secrets`（把關）→ 存檔 → 部署並檢查線上的網站，不完整就退回上一版 → 另一個工作跑完整檢查。

## 五、修改、檢查、部署

```bash
npm ci
npm start                    # 網站加後端，http://localhost:8787；.env 有 TDX 金鑰就有即時資料
npm run dev                  # 只有網頁，改了立刻看到
npm run build                # 產生 web/public/data 與 web/dist
npm run check                # 型別與全部檢查，數項一起跑，輸出在 local/checks
npm run smoke                # 真的打開瀏覽器操作一遍，需要 Chrome；可以只跑幾組，例如 npm run smoke -- phone offline
npm run smoke:api            # 後端：來源失敗、額度用完、換備用金鑰、深夜
```

- `npm run smoke` 用電腦與手機尺寸操作：所有頁面、3D、平交道、車內視角、42 組車輛模型、新手引導、分享連結、離線、過期的時刻表、封閉與復駛、版面量測，以及 v1 的 84 項功能。`OUT=資料夾` 會留下截圖，**改過畫面一定要看截圖**，檢查程式看不出「醜」。
- 推送到 `main` 就會跑全部檢查，通過才部署正式站。機器人每天會提交存檔，推送前先 `git pull --rebase`。
- `npm run data` 會改動 `data/plans.json` 與 `data/archive`，`npm run ran` 會改動 `data/ran`，`npm run learn` 會改動 `data/holds.json`。那是機器人每天提交的內容，自己的提交不要帶進去：`git checkout -- data/archive data/plans.json`。
- 看線上的網站是否完整：`npm run check:site -- <網址>`。完整操作一遍：`LIVE=<網址> npm run smoke`。
- 手動部署：`npm run deploy -- preview` 或 `npm run deploy -- production`，和工作流用同一支程式，一樣會自動退回。 這臺電腦上的本專案資料夾綁定名為 `tra-mini-3d` 的 wrangler 登入（`npx wrangler auth list` 查看），和其他專案用的帳號不同；登入過期時執行 `npx wrangler auth create tra-mini-3d`。短時間連續部署，Cloudflare 會要求等 60 秒，不要自己加時限。手動退回：`npx wrangler rollback --env ""`。
- 新增或移除 Durable Object 類別的那次部署，不能跨過去退回。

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

這會重建全線。航照校準依圖資的節點編號對應，圖資改過的地方會失去校準，所以沒有必要就不要重建。重建後務必比對前後的總量（隧道長度、道岔數、電桿數），2026-12 曾經因為一行程式讓 13 站的隧道牆消失，當時的檢查沒有抓到，現在 `tests/scene/tunnel.ts` 會抓。

**每日更新失敗**：打開 issue 裡的紀錄。最常見的是臺鐵網站暫時連不上，隔天會自己恢復並關閉 issue。連續三天以上，檢查 `pipeline/src/fetch-ods.ts` 的下載網址是否改了（到 [data.gov.tw 資料集 6138](https://data.gov.tw/dataset/6138) 對照）。

**`check:data` 擋下更新**：它檢查每個檔的格式、未來 7 天都有班次、班次數和平常相近、97% 以上的班次走得通、98% 以上的停靠有股道，並和上一版比較。班次數或車站數差兩成以上會先擋三天，之後自動接受。其他原因擋下代表資料真的不正常，先看是不是臺鐵那邊缺檔。資料檔加了新欄位時，也要寫進 `pipeline/src/shapes.ts`。

**TDX 或其他來源改版**：TDX 的呼叫在 `shared/tdx.ts`，後端與訪客自備金鑰共用；其他來源在 `worker/sources.ts`，公告判讀在 `shared/notice.ts`。網址都在 `shared/config.ts`。

**升級 TDX 方案**：把 `shared/config.ts` 的 `points` 改成購買的點數，查詢間隔會自動縮短。

**加一款車**：`web/src/scene/cars/stock.ts` 登記，`data/formations.json` 的 `sets` 排編組，車廂內裝的顏色與座椅在 `web/src/scene/ride/room.ts` 的 `LOOKS`。側面的臺鐵標誌與車號用 `gear.ts` 的 `plateOf`。見 README 的「列車模型」。

## 七、一定要遵守

1. **任何金鑰都不能進儲存庫或打包結果。**`.env` 不提交；後端的金鑰只在 Cloudflare 的 Secrets；訪客的金鑰只存在自己的瀏覽器、只送往 TDX。推送前跑 `npm run check:secrets`。
2. **不捏造資料。**畫面分「官方」「推估」「手動校正」。查不到就寫查不到。
3. **不寫死任何事故。**一律從公告與看板推出，恢復後自動消失。
4. **不複製其他專案的模型、程式與素材。**例外只有同一作者的兩個專案：車內顯示器取自 [TR-PIDS-Onboard-Simulator](https://github.com/OxayuanxO/TR-PIDS-Onboard-Simulator)（已同步到 2026-12-28 的 `ebc1582`），月台顯示器取自 [TR-PIDS-Simulator](https://github.com/OxayuanxO/TR-PIDS-Simulator)。來源寫在 README、`DATA-LICENSE.md` 與網站的「資料來源與標示說明」，改了要一起改。
5. **模型照實物。**尺寸依實際數據，外觀參考營運中的照片，而且要多張比對；剛出廠還貼著保護膠帶的照片不能照抄。電桿與電線的樣式全線一致。
6. 標示資料來源。`data/rail` 是 OpenStreetMap 的衍生資料，依 ODbL 釋出；註明不是臺鐵官方。
7. 後端保持輕量，留在 Cloudflare 免費方案內：每次請求 10 毫秒以內，不在裡面解析時刻表。沒有人開著網頁就不查詢。
8. 後端壞掉時網頁仍要能用。新增的即時功能都要想好沒有資料時顯示什麼。
9. 介面文字用白話的臺灣繁體中文，直接說明，不用行銷語氣。

## 八、容易踩到的地方

- 車站檔案互相重疊，同一條軌道由最先載入的車站畫（`micro.ts` 的 `owned`）。該站卸載後，由還在的車站補畫（patch）。改這裡要跑 `tests/scene/rails.ts` 並實際走一趟長距離。
- 軌道的幾何在背景執行緒算（`web/src/scene/draft/worker.ts`），頁面只把算好的數字掛上畫面，所以行進時不會卡。`draft.ts`、`track/near.ts`、`tunnel.ts`、`overhead.ts` 這些檔案不能用到 `document` 或 `window`。瀏覽器沒有背景執行緒，或執行緒讀不到檔案時，`drafts.ts` 會改在頁面上分段計算，結果相同。閒置 12 秒後執行緒會結束以釋放記憶體，需要時再開，所以每次請求都要帶齊需要的資料。
- 電車線（`line`）和只有車內看得到的隧道頂（`inner`）是走近才做，12 秒用不到就拿掉。改這裡要實際坐車進出隧道，確認頂和電線一開始就在。
- 車站佔用的顯示卡記憶體有上限（`micro.ts` 的 `most`，手機 60 MB、電腦 120 MB），超過就從最遠的開始卸載。回到全臺畫面 15 秒後會釋放大部分車站（`sweep`）。
- `Builder` 的陣列比實際內容長，長度要看 `n`（頂點）和 `m`（三角形索引），不要用 `.length`。
- 只畫一次的貼圖用 `once()` 標記，送進顯示卡後畫布會縮成一個點；要重畫得先把畫布尺寸設回來。
- 地圖上自己的圖層（行程、路線、事故、位置）用 `map.ts` 的 `put()` 更新，沒有內容時會自動關閉，省下每一格的計算。
- `edges` 是自己的軌道，`more` 是鄰站的軌道，只有形狀，沒有隧道牆。
- 橋面不是一股一片。同高、相鄰的股道在 `web/src/scene/track/deck.ts` 併成同一片，護欄只立在外側；相鄰車站的軌道（`more`）也要算進去，不然接縫會冒出護欄。改這裡要跑 `tests/scene/decks.ts`。
- 隧道口外的山由 `web/src/scene/track/hill.ts` 畫，形狀是示意。400 公尺以下的短隧道是穿山還是平地上的遮罩，重建路網時由 `pipeline/src/terrain.ts` 依 `raw/hills` 的地勢起伏判斷。這個資料夾不在儲存庫裡，沒有時先執行 `node pipeline/src/hills.ts` 下載，否則短隧道都會當成平地上的。
- 月台上的東西：`station/layout.ts` 決定位置，`station/build.ts` 畫；地下站的樓梯、電梯、柱子由 `station/low.ts` 決定，`tunnel.ts` 的天花板與 `station/deep.ts` 的模型都問它，改一處就好。圖資新增了地下站的樓梯或電梯，填進 `data/halls.json` 的 `mapped`。地面與高架站往下的樓梯在 `station/wells.ts`，月台地板會跟著開洞；圖資有的位置在 `data/downs.json`（`npm run scene` 產生），平面車站圖資沒有就不畫。地下站再往下的樓梯（目前只有高雄通往捷運）寫在 `data/halls.json` 的 `down`，由 `station/descent.ts` 畫。
- 點月台或軌道：`micro.ts` 的 `edgeAt` 找出點到哪個月台邊，`station/panel.ts` 是面板，`station/view.ts` 把同一套顯示器畫成平面。先後順序是列車、站名、平交道、月台；離站點 11 像素內才算點車站。
- 月台顯示器：`station/pids.ts` 畫，`station/words.ts` 是用語，`departures.ts` 找出每個股道接下來的班次。哪一站換成液晶看板了，把站碼加進 `data/platform-boards.json` 的 `lcd`（臺鐵預計 2028 年 2 月前全部換完）。改了用語或有新站名，重跑 `node pipeline/src/build-pids-fonts.ts <TR-PIDS-Simulator>/led-font.js`；缺字時 `tests/scene/ride.ts` 會擋下，網頁上則以系統字型代替。
- 車站面板的南下、北上由 `web/src/core/ways.ts` 決定，順行在西部是北上、在東部是南下；`web/src/scene/station/boards.ts` 的站名牌用同一套規則，兩邊要一起改；臺東、南迴線與支線沒有慣用的南北說法，面板改用終點站名。
- 模型送進顯示卡後，記憶體裡的副本會釋放（`handOver`）。之後還要改的幾何要標 `userData.moves`，例如尖軌。
- 每秒畫幾張由 `web/src/core/power.ts` 決定，手機和電腦分開。電腦：有東西在動就跟著螢幕更新。手機：跟車與搭車每秒 30 張，車內解析度 1.5 倍，手指拖曳時恢復 60 張。兩邊共通：3D 畫面裡沒有東西在動時每秒約 6 張，碰一下立刻恢復。新增會動的模型時，要讓 `micro.ts` 的 `lively` 知道它在動，不然會變成一格一格；`map.triggerRepaint` 在 `core/pace.ts` 被攔過，手機搭車時地圖引擎自己要求的重畫不算數。「外觀」裡的「畫面」可以手動改成省電或最流暢。
- 畫質會自己調整：卡頓時先降解析度，再提早換簡單模型。測量效能要等列車與車站都建好。
- 手機在背景會收走顯示卡，頁面回來時會自動重新整理，畫面由網址還原。所以新的檢視狀態都要寫進網址。
- CSS 分成 `web/src/ui/css/` 的幾個檔，但全站共用，短的類別名稱容易互相影響。新樣式請加上面板的前綴，例如 `.spot .pass`。字級、圓角與顏色只用 `docs/v2/ui.md` 定好的幾種，`tools/check-style.ts` 會擋。
- 看板的取消標記（`RunningStatus` 2）是「哪幾站不停」的唯一來源；TDX 時刻表的 `SuspendedFlag` 事故當天不會更新。標記過了預定時間會一站一站撤掉，所以同一班車的標記會越來越少：`shared/model/cancel.ts` 的 `startFrom`（從哪一站開始行駛）和 `cutFrom`（從哪一站起取消）都要考慮這點，終點站有沒有標記是分辨「前段停駛」與「全程停駛」的關鍵。標記可能已經撤掉的站由 `doubtful` 找出，畫面標「可能停駛」，列車留在最後回報的地方，不往那裡開。
- 即時看板會倒退：2026-12-25 20:31 那次回應把 477、2253 次退回半小時前的紀錄，下一次又恢復；也有同一班車兩筆、或漏掉一兩班的情形。`shared/tdx.ts` 的 `keepNewer` 只留最新的一筆，別拿掉。
- 列車動態看板從不回報「抵達終點站」（2026-12-16 到 25 的 9,901 筆裡一筆都沒有，而且全部是「離開」）。`nextReport` 因此不算終點站，否則最後一段的正常列車會被當成失聯。
- 停著的列車，看板每分鐘更新一次、誤點跟著增加；超過三分鐘沒更新就是已經開走，不能再說它停在原地。
- 臺鐵有兩個公告來源，TDX 分別是 `TRA/Alert` 與 `v3/Rail/TRA/News`。大事故常常只有後者，而且慢一小時、不會撤下。讀法在 `shared/notice.ts` 的 `parseNews`。消息只用來說明狀況，不會讓列車從地圖上消失。
- 沒有任何公告的大誤點由 `shared/model/jam.ts` 判斷，門檻用 163 次平日看板量過，不會誤報；調整前先用 `local/delays` 的紀錄重算。
- 事故的連鎖延誤分兩塊：`web/src/live/wake.ts` 判斷哪些晚點的車和某件事故有關，`web/src/live/chain.ts`（算式在 `shared/model/chain.ts`）推估還沒發車的下一班會晚多少。兩者都是推估，畫面一定要標，也不能混進臺鐵的誤點數字；地圖車次旁的「+分鐘」只用看板的。
- 接續只採用運用表寫明的（`Turns.sure`）。2026-12-27 早上，本站猜的 191 接 172 不成立，172 準點開車。
- 追晚點的規則在 `shared/model/delay.ts`（追多少）、`shared/model/slack.ts`（哪裡有餘裕）、`shared/model/trouble.ts`（哪裡有車正在變晚，不追）。不要再用「全臺有多少車晚點」當條件：恢復後好幾個小時晚點的車還是很多，用它當條件就誰都不會追。改數字前用 `node tests/model/move.ts` 看八天紀錄的誤差。
- 誰先走、在哪裡待避由 `shared/model/ahead.ts` 從現在的誤點往後跑一個半小時決定，不看時刻表原定的待避站；需要的東西由 `outlook.ts` 從看板讀出（停了多久、放行間隔）。時刻、待避清單、站內股道都用它的結果。改規則或數字前後都要跑 `node tests/model/ahead.ts`，它拿 TDX 事後的逐分鐘紀錄當實際位置來量，不要只用一班車的例子調。沒有任何車次或車站寫在裡面，也不要加。
- 看板的狀態欄（`TrainStationStatus`）永遠是 2，進站或離站只能看時間：第一筆約在到站時，最後一筆約在離站後一分鐘（`shared/model/delay.ts` 的 `known`）。
- 往回看由 `web/src/live/past.ts` 管：哪個時刻有紀錄（`covers`）決定用紀錄還是時刻表，兩者不混用。新增會顯示時刻的面板時，用 `control.tells()` 判斷要不要帶誤點，不要用 `clock.live`，否則往回看會變成時刻表。運行圖用 `data.asRun(日期)` 取得當天實際的到開時刻。
- 事故的規則不寫死任何一件：`npm run smoke -- kinds1 kinds2 kinds3` 用 13 種假事故（各路線、死傷、電車線、號誌、落石、地震、只寫一站、跨過半夜、兩處同時）從公告前走到全部準點，公告的收尾方式也各不相同。改規則一定要跑這組，並把新遇到的類型加進 `tools/smoke/kinds.mjs`。
- 事故發生的時間讀自消息內文的「發生時間：115年12月26日15時09分」（`beganOf`），沒寫就用最早一則公告的時間（同一處換了新公告時，後端把第一則的時間留在 `first`）。
- 東正線走逆行（單數車次），西正線走順行（雙數），東部也一樣。單線行車時 `zone.ts` 的 `turned` 把另一方向的路徑倒過來用。
- 公告文字的判讀在 `shared/notice.ts` 與 `shared/words.ts`（`impactOf`、`sinceOf`、`expectOf`、`readNotice`）。同一則公告會越寫越長，以最後說的狀態為準，「預計恢復」不算恢復。遇到看錯的公告，把原文加進 `tests/live/notices.ts` 再改。前端不能用正規表示式的 look-behind，舊版 Safari 會整頁打不開。
- 看板的 `Platform` 欄位一直是空的，所以停靠月台沒有官方答案可以核對。推估和各站公開的月台用途表約 98% 一致。

## 九、已知限制

- 往回看只有兩種日子有實際紀錄：當時有人開著網頁，或每日更新有點數去補。免費額度一個月大約補得了 9 天。
- 前瞻是推估，調度員不一定照規則走；猜錯時那幾分鐘會差好幾公里。停著的車還要停多久，照附近過去 75 分鐘的放行速度算，不要改回「已停多久的幾倍」。量測結果在 [docs/v2/model.md](docs/v2/model.md)。
- 開發時只在模擬的手機上測（Chrome、CPU 放慢 4 倍、4G 網速）。實機只有 iPhone 13 的使用回報（2026-12-25）：連玩 10 分鐘不卡，但是很燙，因此加了上面的省電規則；加了之後還沒有實機回報。
- 竹田、歸來、麟洛的月台只有 3 至 4 公尺寬，樓梯在月台外側，沒有畫；約 70 座平面島式月台在圖資裡查不到怎麼進出，也沒有畫。
- DR1000、DR3100 與觀光列車查不到車內顯示器的資料，借用 EMU800 的版面並註明。
- 25 組道岔的尖軌離另一股鋼軌約近 1 公分，看不出來。
- 編組運用表沒有列到的車次，車型約七成猜對。
- 1.2% 的正線軌道位置沒有可靠的航照可以校準；軌道高度、隧道深度與電桿位置是示意。
- 一班車（6555 次，仁德到大湖）照時刻表要跑到時速 162 公里，是時刻表本身的問題。

效能基準（v1，2026-12-25；v2 同時量測的結果相同，見 [docs/v2/report.md](docs/v2/report.md)。模擬手機，CPU 放慢 4 倍）：首次下載 0.85 MB，4G 下約 1.5 秒可操作、2.4 秒地圖完成；全臺 60 fps，臺北站 3D、駕駛艙、乘客窗都約 59 fps，坐車 12 至 14 秒掉 6 至 9 格。整個分頁的記憶體：臺北站約 295 MB，連看 20 站後約 645 MB，回到全臺 17 秒後約 260 MB。改動後明顯變差時，先查 `micro.ts` 每一格做了什麼。

耗電基準（同日，同一臺電腦的內建顯示晶片，每秒顯示卡忙碌的毫秒數，舊版 → 新版）：模擬手機看車站 228 → 61、跟車 430 → 258、駕駛艙 414 → 203、乘客窗 497 → 226；電腦版看車站 629 → 102、駕駛艙不變（約 540）。這只能比較前後，不能換算成手機的溫度。
