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
| Worker 請求 | [每天 100,000 次](https://developers.cloudflare.com/workers/platform/limits/) | 每個開著的頁面最多每分鐘 1 次，約可供 1,600 個「觀看小時」 |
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
- 30 秒內的重複要求直接回記憶體裡的答案。TDX 標示臺鐵看板的來源**每 60 秒更新一次**，問得更勤也不會更新。
- 有自訂網域時，外面再加一層 30 秒的 Cache API，設定檔一個開關即可。

回應格式（固定版本號，網頁不認得就當作沒有資料）：

```json
{ "v": 1, "at": 1798201860, "next": 60, "state": "live",
  "trains": [["145", "3400", 2, 1, "20:30:12"]], "notices": [], "news": [] }
```

- 53 KB 的原始看板縮成約 4.9 KB，壓縮後約 1.3 KB。
- `next` 告訴瀏覽器幾秒後再問，額度吃緊時所有人一起放慢。
- `state` 有 `live`、`held`（上游失敗，沿用上一份）、`budget`（額度放慢）、`off`（沒有可用資料）。
- 公告文字的解析留在瀏覽器，Worker 只轉送需要的欄位。
- 只接受 `GET /api/live` 與 `GET /api/health`；其他路徑回一個短的 404。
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

## 三、TDX 額度

一次看板約 0.0007 到 0.001 點（看流量以壓縮前或後計算，TDX 頁面沒有寫明）。

| 方案 | 費用 | 能做到 |
|---|---|---|
| 免費，自動調整間隔 | 0 元 | 每天約 75 到 105 次看板，加上公告。只有人看的時候才問：一天約 1 小時多的觀看時間每分鐘更新；4 小時約每 2 到 3 分鐘；從早到晚都有人看約每 11 到 15 分鐘 |
| [銅級](https://tdx.transportdata.tw/pricing) | 每月 200 元起，200 點；學生、教職員可申請半價 | 每天 19 小時每分鐘更新，每月約 37 到 49 點，綽綽有餘 |

間隔由 `LiveHub` 計算：`max(60 秒, 今天剩餘的觀看時間 ÷ 今天剩餘的額度)`。平常日沒用完的額度留給後面的日子；有事故時優先給看板與公告。兩種方案的程式相同，只差一個設定值。

依 [model.md](model.md) 的量測，平常日 8 分鐘更新一次只比每分鐘多差約 0.1 公里，所以免費方案夠用；弱點是事故日。

訪客自備金鑰的模式保留在「資料狀態」的進階區，從瀏覽器直接問 TDX，不經過 Worker。TDX 的使用原則建議應用程式自建中繼、不要由用戶端直接存取，所以它不再是主要途徑。

## 四、降級對照表

| 發生什麼 | `/api/live` | 畫面 |
|---|---|---|
| TDX 逾時、5xx、格式改變 | 回上一份，`held`；1、2、5、10 分鐘退避 | 沿用上一筆誤點，30 分鐘後改為離線推測 |
| TDX 429 或點數用完 | `budget` 或 `off`，到下個月 1 日或額度釋出 | 同上 |
| TDX 金鑰失效 | `off`，記錄一行；每日檢查會開 issue | 離線推測 |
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

階段 4 完成前不需要動手，也請不要把金鑰貼在對話裡。

| 位置 | 名稱 | 內容 |
|---|---|---|
| GitHub Secrets | `CLOUDFLARE_API_TOKEN` | 用「[Edit Cloudflare Workers](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)」範本建立，只限這個帳號 |
| GitHub Secrets | `CLOUDFLARE_ACCOUNT_ID` | Cloudflare 帳號代碼 |
| Worker Secrets | `TDX_CLIENT_ID`、`TDX_CLIENT_SECRET` | 在 Cloudflare 頁面或以 `wrangler secret put` 輸入 |
| 設定檔 | `points`（每月點數） | 免費填 3；升級後填購買的點數 |

本機開發把 TDX 金鑰放在 `.dev.vars`，會加進 `.gitignore` 與金鑰檢查。
