# 架構、自動化與降級

```
臺鐵開放資料 ─每日→ GitHub Actions：抓取、驗證、建置、測試 ─部署→ Cloudflare 靜態資源（不計次數）
                                                                    │
TDX 即時資料 ←只有一個來源在問── LiveHub（Durable Object）←── /api/live ←── 瀏覽器
                                                                    │
                               /api/live 沒有回應時，瀏覽器自己沿用上一筆，再退到時刻表
```

## 一、免費額度對照

| 項目 | 免費上限 | 本專案 |
|---|---|---|
| 靜態資源請求 | [不限次數、不收費](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) | 網站本體、時刻表、車站檔全部走這裡 |
| 檔案數、單檔大小 | [20,000 個、25 MiB](https://developers.cloudflare.com/workers/platform/limits/) | 目前 811 個、共 21 MB，最大 1.08 MB |
| Worker 請求 | [每天 100,000 次](https://developers.cloudflare.com/workers/platform/limits/) | 每個開著的頁面平常每 2 分鐘 1 次，約可供 3,300 個「觀看小時」 |
| Worker CPU | [每次 10 ms](https://developers.cloudflare.com/workers/platform/limits/) | 精簡一次看板在本機實測中位數 0.14 ms、最慢 1.84 ms；Cloudflare 上待階段 4 實測 |
| Durable Object | [每天 100,000 次請求、13,000 GB-s](https://developers.cloudflare.com/durable-objects/platform/pricing/) | 只有一個；整天不休眠約 10,800 GB-s |
| TDX 免費會員 | [每月 3 點](https://tdx.transportdata.tw/pricing)，1 點為 1,500 次或 150 MB，兩者都計 | **這是真正的瓶頸**，見第三節 |

建置時檢查檔案數（上限設 15,000）與單檔大小（上限設 20 MiB），超過就不部署。

## 二、`/api/live`

需求是 15 到 30 秒的邊緣快取。查證後有兩個限制，所以做法略有不同：

1. `caches.default`（Cache API）[在 `workers.dev` 網址上不起作用](https://developers.cloudflare.com/r2/examples/cache-api/)，也[不會跨機房共用，不合併同時到達的請求](https://developers.cloudflare.com/workers/runtime-apis/cache/)。單靠它擋不住上游額度。
2. 另一種 [Workers Caching](https://developers.cloudflare.com/workers/cache/) 會合併請求，但[開啟後連靜態資源也計入請求數](https://developers.cloudflare.com/workers/platform/pricing/)，會吃掉每天 100,000 次。

因此用一個 Durable Object（`LiveHub`）當全站唯一向 TDX 提問的地方：

- 同時有很多人要資料時，只向 TDX 問一次，大家拿同一份。
- 記住 Token（24 小時）、最後一份好的答案、本月用量與退避時間，重新部署後仍在。
- 還沒到更新時間的要求，直接回記憶體裡的答案。更新時間依狀況變動，見第三節。TDX 標示臺鐵看板的來源**每 60 秒更新一次**，所以最短也不會低於 60 秒。
- **過期時先回舊的，背景只更新一次**：舊資料沒超過 2 倍間隔、也沒超過 30 分鐘，就立刻回，並請瀏覽器 5 秒後再來拿新的。更舊的（例如清晨第一個人打開）就等新資料，最多 5 秒，這段時間畫面先照時刻表走，不會先閃出幾小時前的誤點。
- 這個行為寫在 `LiveHub` 裡。Cache API 的 `put` 與 `match` [不支援 `stale-while-revalidate`](https://developers.cloudflare.com/workers/runtime-apis/cache/)，不能只靠標頭。

回應格式（固定版本號，網頁不認得就當作沒有資料）：

```json
{ "v": 1, "at": 1798201860, "next": 120, "state": "live", "mode": "calm",
  "trains": [["145", "3400", 2, 1, "20:30:12"]], "notices": [], "news": [] }
```

- 53 KB 的原始看板縮成約 4.9 KB，壓縮後約 1.3 KB。
- `next` 告訴瀏覽器幾秒後再問，剛好對齊下一次更新，所以開著的頁面平常每 2 分鐘問一次；看板沒過期時只換公告。
- `mode` 是目前的速度（`calm`、`trouble`、`night`），用來除錯與顯示。
- `state` 有 `live`、`held`（上游失敗，沿用上一份）、`budget`（額度放慢）、`off`（沒有可用資料）。
- 公告文字的解析留在瀏覽器，Worker 只轉送需要的欄位。
- 只接受 `GET /api/live`、`GET /api/train/<車次>` 與 `GET /api/health`；其他路徑回一個短的 404。
- 記錄用結構化 JSON，只在狀態改變時寫一行，不含金鑰。

`wrangler.jsonc` 草稿（階段 4 以當時的 Wrangler 結構檢查為準）：

```jsonc
{
  "$schema": "./node_modules/wrangler/config-schema.json",
  "name": "tra-mini-3d",
  "main": "worker/index.ts",
  "compatibility_date": "2026-12-26",
  "assets": { "directory": "./web/dist", "not_found_handling": "404-page", "run_worker_first": ["/api/*"] },
  "durable_objects": { "bindings": [{ "name": "LIVE", "class_name": "LiveHub" }] },
  "exports": { "LiveHub": { "type": "durable-object", "storage": "sqlite" } },
  "observability": { "enabled": true, "traces": { "enabled": true } },
  "env": { "preview": { "name": "tra-mini-3d-preview" } }
}
```

- `run_worker_first` 只列 `/api/*`。這樣就算請求數用完，網站本體仍由靜態資源提供，只有 `/api/*` 回 429。
- 含 Durable Object 的 Worker [不會產生版本預覽網址](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/)，所以預覽用另一個 Worker。預覽站預設不放 TDX 金鑰，避免兩邊搶同一份點數，也剛好用來檢查降級。

## 三、TDX 額度：四個策略

每月 3 點。一次呼叫至少 1/1,500 點，流量另計。看板一次約 0.0007 到 0.001 點（以壓縮前或壓縮後的大小計，TDX 頁面沒有寫明），程式一律用較高的算法。**主要花費是呼叫次數，不是大小**：v1 已經用 `$select` 只取 5 個欄位並要求壓縮，v2 沿用；真正能省的是少問幾次，以及把公告換到不扣點的來源。

### 1. 有人看才問，公告不扣點

沒有任何定時抓取。有人開著網頁、而且上一份已經過期，才去問；沒人開時用量是零。

所有來源、間隔、合併規則與這次脫軌的對照見 [sources.md](sources.md)。與點數有關的重點：

- 公告、最新消息與單一車次的停駛區間讀臺鐵官網，民生示警與警廣路況也不用金鑰，都不扣點。
- TDX 扣點的部分：看板平常 5 分、事故 2 分；停駛 10 分、6 分；營運通阻 30 分、6 分；高鐵通阻只在事故時每 10 分。
- 官網讀不到時，TDX 的公告改成每 5 分、消息每 10 分。
- 官網這幾頁一次解析，本機實測中位數都在 0.2 ms 以內。

### 2. 只有兩種速度

「有事故」是指以下任一：兩小時內新發布、仍有效的中斷、單線或延誤公告；15 公里內 3 班晚 15 分以上；晚 5 分以上的車佔 20%。

- 加快只要一次符合，恢復要連續 3 次不符合且滿 15 分鐘，避免來回跳。
- 掛很久的公告不會一直維持加快，兩小時後要看板也異常才算。
- 沒有列車在跑的深夜（多數日子約 00:54 到 04:45）不問看板。
- 判斷只用公告、誤點數字與車站距離，不寫死路線、車次或事故。本機實測中位數 0.03 ms。

門檻用紀錄核對過。下表是「條件成立的時間比例」：

| 條件 | 12-20（平常） | 12-24（白天平常，傍晚起大量誤點） | 12-25（事故） | 12-26（事故） |
|---|---|---|---|---|
| 任一班晚 15 分以上 | 27% | 100% | 100% | 100% |
| 晚 5 分以上的車佔 10% | 22% | 35% | 100% | 100% |
| **晚 5 分以上的車佔 20%** | 0% | 21% | 88% | 100% |
| **15 公里內 3 班晚 15 分以上** | 0% | 21% | 99% | 100% |

只看單一班車或 10% 會在平常日誤判，所以採用粗體的兩條。12-24 的 21% 全部落在 18:11 之後，白天沒有誤判。

### 3. 合併同時到達的要求

見第二節。過期瞬間有 20 人進來，TDX 只會收到 1 次呼叫。

### 4. 每月煞車

`LiveHub` 把當月呼叫次數與流量存在自己的儲存空間，重新部署也不會歸零。

- 上限是每月點數的 95%。另外保留最多 35% 給事故日，接近月底時逐步釋出。
- 平常日的額度＝（剩餘點數 − 保留）÷ 剩餘天數。剩餘時間以最近 7 天的觀看時間估計。
- 會超支時先放慢看板（最長 30 分），再放慢停駛查詢（最長 40 分）與 TDX 營運通阻。官網的公告與消息不扣點，不受影響。
- 全部放到最慢仍不夠時，改成每天固定額度，當天用完就照時刻表推測並標示，不會月底連續好幾天沒有資料。
- 事故時只在剩餘點數不足時才放慢，最長 5 分。
- TDX 回 403（多半是額度用完）時停問，每 6 小時再試一次，畫面照時刻表推測。這樣升級方案或跨月後會自己恢復。

### 5. 備用金鑰

後端可以多放一把備用金鑰，不填也能正常運作。填在 Cloudflare 的 Worker Secrets，與主要金鑰同一個地方。不做網頁版的填寫頁面，因為那等於在公開網站上多一個可以碰到金鑰的入口。

| 主要金鑰發生什麼 | 怎麼做 |
|---|---|
| 失效、被刪除、打錯（登入回 400 或 401） | 立刻改用備用 |
| 點數用完（403） | 備用屬於另一個有自己點數的帳號才改用；同帳號的點數是合併的，換了也沒用 |
| 問太快（429）、逾時、5xx | 不換，照原本的方式退避 |

- 用 `TDX_POINTS_2` 區分：沒填代表和主要金鑰同一個帳號，用量合併計算；填了數字代表另一個帳號每月的點數，用量與煞車分開算。
- 改用備用後，每 6 小時與每月 1 日再試一次主要金鑰，恢復就換回來。
- 兩把都不能用時，照時刻表推測並標示。
- `/api/health` 只寫目前用「主要」或「備用」以及原因，不含金鑰。主要金鑰失效時，每日檢查會開 issue 提醒更換。
- TDX [規定](https://tdx.transportdata.tw/pricing)每個帳號最多 3 把金鑰，點數合併計算，點數也不得轉讓給其他會員。頁面上沒有看到直接寫明能不能一人多開免費帳號，但收費的目的就是避免濫用，違反公告的使用方式[可以被停止使用](https://tdx.transportdata.tw/term)。所以不建議為了多拿免費點數另開帳號，點數不夠就升級銅級。

### 試算

假設 31 天、其中 4 天傍晚有 5 小時事故，流量用較高的算法。官網公告固定每 2 分，事故時看板每 2 分：

| 每天有人看的時間 | v1 每分鐘 | v2 用量 | 平常的看板 |
|---|---|---|---|
| 2 小時 | 第 18 天用完 | 1.20 點 | 5 分 |
| 4 小時 | | 2.18 點 | 約 6 分 |
| 6 小時 | 第 6 天用完 | 2.58 點 | 約 10 分 |
| 12 小時 | 第 3 天用完 | 2.76 點 | 約 23 分 |
| 營運時間都有人看 | 第 2 天用完 | 2.82 點 | 約 30 分 |

每天 12 小時以內撐得完整個月；整天都有人看時，由每日固定額度擋住。平常日平均位置誤差在 4、8、15、30 分時為 0.44、0.48、0.54、0.63 公里。若官網讀不到、只能全部問 TDX，每天 12 小時以內仍撐得完，看板會放慢到 13 分（4 小時）至 30 分（12 小時）。

[銅級](https://tdx.transportdata.tw/pricing)每月 200 元起有 200 點，全天每分鐘更新約用 37 到 49 點。程式相同，只改設定檔的點數。

點數算在會員帳號上，同一帳號的其他用途會一起扣，所以設定檔填的是「分給這個網站的點數」。

訪客自備金鑰的模式保留在「資料狀態」的進階區，從瀏覽器直接問 TDX，不經過 Worker。TDX 的使用原則建議應用程式自建中繼、不要由用戶端直接存取，所以它不再是主要途徑。

## 四、降級對照表

| 發生什麼 | `/api/live` | 畫面 |
|---|---|---|
| TDX 逾時、5xx、格式改變 | 回上一份，`held`；1、2、5、10 分鐘退避 | 沿用上一筆誤點，超過時限後改為離線推測（見 [model.md](model.md)） |
| TDX 429（問太快） | `held`，退避 1 分鐘起 | 同上 |
| 當月點數接近上限 | `budget`，先放慢看板，公告不受影響 | 照常顯示更新時間 |
| TDX 403（多半是點數用完） | `off`，每 6 小時再試 | 離線推測，依時刻表 |
| 民生示警或警廣讀不到 | 沿用上一份，超過 30 分鐘就不附 | 不顯示這類提示 |
| 臺鐵官網讀不到或改版 | 公告改問 TDX，每小時再試官網 | 照常；兩邊都失敗才寫「公告暫時讀不到」 |
| 主要 TDX 金鑰失效 | 改用備用金鑰，記錄一行；每日檢查會開 issue | 照常 |
| 兩把金鑰都失效，或沒有填備用 | `off`，記錄一行；每日檢查會開 issue | 離線推測 |
| Worker 每日次數用完（1027／429） | 沒有 JSON | 同上；網站本體不受影響 |
| Worker 程式錯誤、CPU 超時 | 非 200 | 同上 |
| 使用者離線 | 無 | 由 App 快取提供時刻表與看過的車站 |
| 底圖來源（OpenFreeMap）失效 | 無關 | 顯示內建海岸線與路線，列車照常 |
| 每日時刻表抓不到或不合格 | 無關 | 維持上一版；缺的日期借用最近的同星期幾並標示 |
| 部署後舊頁面要的檔案不見了 | 短 404 | 重新載入一次；再失敗就顯示重新整理按鈕 |

瀏覽器端的規則只有一條：8 秒內拿不到狀態 200、能解析、版本相符的 JSON，就當作沒有即時資料。之後以 1、2、5、10 分鐘退避，恢復時自動接回。最近 20 筆錯誤存在瀏覽器，「資料狀態」裡看得到，可以複製回報。

## 五、GitHub Actions

| 工作流 | 何時 | 做什麼 |
|---|---|---|
| `update.yml` | 每天 04:20，13:10 補跑，可手動 | 抓時刻表（重試 3 次）→ 格式與筆數檢查 → 建置 → 模型測試 T12 → 部署 → 上線檢查。每週重抓票價 |
| `check.yml` | 每次推送與 PR | 型別、現有 24 項檢查、模型測試、瀏覽器操作（電腦與手機、斷線模擬）、介面量測、金鑰檢查 |
| `deploy.yml` | 由上面兩個呼叫 | `wrangler deploy`；上線後檢查首頁、`version.json`、`/api/health`，失敗就 `wrangler rollback` |
| `notify` 工作 | 失敗時 | 兩次都失敗才開 issue，成功後自動關閉 |

- 完整性檢查沿用 v1 的四項門檻，加上每個檔案的格式檢查，以及和上一版比較（車站數、班次數差 20% 以上就停）。
- Wrangler 版本寫在 `package-lock.json`，不用另外的部署動作。
- GitHub 的排程[只在預設分支上執行](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)，所以每日更新要等 v2 併入 `main` 才會開始。這之前 v1 的每日更新照常運作。

## 六、程式整理

```
shared/config.ts     所有會變的參數：端點、間隔、門檻、縮放層級、車種規則、額度
shared/model/        推測模型：行程、誤點、移動、會車（不碰畫面）
worker/              index.ts、hub.ts、tdx.ts
web/src/core/        時鐘、資料、網址、儲存
web/src/ui/          四個分頁、面板、時間列、共用元件、樣式
web/src/map/         底圖、圖標、路線、事故
web/src/scene/       3D：現有的 cars、track、station、draft、tunnel 等
web/src/live/        取得、降級、事故判讀
pipeline/            每日資料與檢查
tests/               模型、Worker、介面
```

- 不引入框架。執行時仍只有 MapLibre、three.js、字型與 pbf。開發時加 Wrangler 與一個排版工具。
- 現在有 1,019 行超過 300 個字元，先用排版工具統一，再拆成每檔 400 行以內。
- **3D 模型的產生程式只搬位置與排版，不重寫幾何。** 隧道、道岔、電車線、車輛都是逐項核對照片與實測後定案的，24 項檢查也綁在上面，重寫只會帶回已經修好的問題。重寫的是介面、即時資料與推測模型。
- 排版後以同一組資料產生模型，頂點數與雜湊要和 v1 相同。

## 七、切換網址

1. 新站先以 `workers.dev` 上線，v1 的 GitHub Pages 照常運作。
2. 你確認後把 `feat/v2-rewrite` 併入 `main`。
3. v1 網址換成一個很小的頁面，保留 `#` 後面的內容轉到新網址，並移除舊的離線程式。
4. 瀏覽器的設定綁定網址，不會自動帶過去。轉址頁提供一次性的「帶走設定」，只含外觀、車型更換、股道校正與拍車點，**不含 TDX 金鑰**。

`main` 每天有機器人提交，開發期間定期把 `main` 併進 v2 分支，不改寫歷史。

## 八、需要你手動設定的

Cloudflare 權杖在待辦第 3 步開始前需要，TDX 金鑰在第 6 步之前需要（見 [todo.md](todo.md)）。請不要把金鑰貼在對話裡。

| 位置 | 名稱 | 內容 |
|---|---|---|
| GitHub Secrets | `CLOUDFLARE_API_TOKEN` | 用「[Edit Cloudflare Workers](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)」範本建立，只限這個帳號 |
| GitHub Secrets | `CLOUDFLARE_ACCOUNT_ID` | Cloudflare 帳號代碼 |
| Worker Secrets | `TDX_CLIENT_ID`、`TDX_CLIENT_SECRET` | 在 Cloudflare 頁面或以 `wrangler secret put` 輸入 |
| Worker Secrets（可不填） | `TDX_CLIENT_ID_2`、`TDX_CLIENT_SECRET_2` | 備用金鑰，之後隨時可以補填 |
| Worker Secrets（可不填） | `TDX_POINTS_2` | 備用金鑰屬於另一個帳號時，填該帳號分給本站的每月點數；同帳號就不填 |
| 設定檔 | `points`（分給本站的每月點數） | 免費填 3；同一帳號還有別的用途就填少一點；升級後填購買的點數 |

本機開發把 TDX 金鑰放在 `.dev.vars`，會加進 `.gitignore` 與金鑰檢查。
