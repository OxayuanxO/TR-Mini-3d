# v2 規劃報告（階段 1 到 3）

2026-12-26。這份報告等待核准，核准前不改任何既有程式。

| 文件 | 內容 |
|---|---|
| [sources.md](sources.md) | 即時資訊的全部來源、合併規則、這次脫軌的對照 |
| [features.md](features.md) | 現有功能清單，84 項，v2 逐項核對用 |
| [ui.md](ui.md) | 介面體檢、改進方案、版面示意 |
| [model.md](model.md) | 推測模型的盲點、演算法、試算結果、測試方案 |
| [architecture.md](architecture.md) | Cloudflare、TDX 額度、降級、GitHub Actions、切換步驟 |

## 目前狀態

- 備份 tag：`backup/v1-before-rewrite`，指向 `0f8d0e2`，也就是線上的版本。
- 分支：`feat/v2-rewrite`，從同一個提交開出，只加了 `docs/v2/`。
- 兩者都還在本機，沒有推送。`main` 與線上網站沒有動。

## 結論

1. **搬到 Cloudflare 沒有容量問題。** 全站 811 個檔案、21 MB，靜態資源不計次數。
2. **瓶頸是 TDX 的每月 3 點，不是 Cloudflare。** 免費會員不可能全天每分鐘更新。解法是有人看才問；臺鐵官網、TDX、民生示警與警廣的即時資訊[全部納入](sources.md)，官網公告不扣點，每 2 分更新；看板平常每 5 分、事故時每 2 分，再加每月煞車。試算每天有人看 12 小時以內都撐得完整個月。
3. **共用快取由 Durable Object 提供。** Cloudflare 的 Cache API 在 `workers.dev` 網址上不起作用，也不支援「先回舊的、背景更新」。臺鐵看板來源每 60 秒才更新，問得更勤沒有好處。
4. **推測模型最大的問題是斷線。** v1 會把誤點歸零，晚點的車平均偏離 13.93 公里；新做法試算為 4.96 公里。
5. **30 到 45 分鐘後的誤點預測，整體沒有改善。** 平常日有進步，事故日沒有，所以改成顯示範圍，不假裝準確。
6. **介面最該改的是**第一眼看不到月台、手機按鈕太小、篩選擋在結果前面。

## 需要你決定的

沒有特別指定就照建議做。

| 編號 | 問題 | 建議 | 另一個選擇 |
|---|---|---|---|
| 1 | TDX 額度 | 先用免費，依狀況變速加每月煞車 | 銅級每月 200 元起，全天每分鐘更新；之後要換只改一個數字 |
| 2 | 網址 | 先用免費的 `workers.dev` | 自訂網域，每年要續約 |
| 3 | 3D 模型程式 | 只搬位置與排版，不重寫幾何 | 全部重寫，風險高，畫面不會更好 |
| 4 | 訪客自備 TDX 金鑰 | 保留，收到進階區 | 移除，設定更單純 |
| 5 | v1 的 GitHub Pages 網址 | 併入 `main` 後改成轉址 | 兩邊並存，要維護兩份 |
| 6 | 釘選班次與最近車站（新功能） | 加入 | 不加，只做現有功能 |

## 階段 4 的順序

每一步完成都要通過當時的全部檢查，才進下一步。

1. 排版、搬檔案、集中設定。畫面與模型必須和 v1 完全相同。
2. 推測模型與測試，先在測試裡贏過 v1，再接上畫面。
3. Worker、`LiveHub` 與降級，用假的 TDX 測完各種錯誤。
4. 介面：共用樣式與四個入口，再逐頁搬移，每搬一頁就核對功能清單。
5. GitHub Actions 與預覽站。到這一步才需要你建立 Cloudflare 的權杖。
6. 階段 5 的完整驗證與報告，確認後才切換網址。

## 風險

| 風險 | 處理 |
|---|---|
| 介面重寫漏掉小功能 | 功能清單逐項核對，瀏覽器操作測試沿用並擴充 |
| 已修好的 3D 問題復發（隧道閃爍、電車線中斷、黑色長條） | 不重寫幾何，模型輸出和 v1 比對 |
| 免費 TDX 在事故日不夠用 | 平時保留最多 35% 給事故日；仍不夠時沿用上一筆並標示 |
| 手機發燙 | 沿用手機與電腦分開的省電規則，單次計算設上限 |
| 臺鐵舊網址 2027-01-01 停止運作 | v2 用新網址；v1 的每日更新也要在這之前改（見 [sources.md](sources.md)） |
| 臺鐵官網改版，或不接受 Cloudflare 的連線 | 自動改問 TDX 的公告，預覽站先測 |
| Cloudflare 改變免費方案 | 網站本體是純靜態檔，可搬回 GitHub Pages，只少了即時誤點 |

## 量測的限制

即時紀錄主要來自四天，其中兩天是事故日，而且沒有錄到事故剛開始的那幾分鐘。判斷事故的門檻、偵測要多久都只能先這樣估，有公告時約 2 分，沒有公告時最慢約是當時的看板間隔（平常 5 分，煞車時更久）。每月點數的試算假設一個月有 4 天事故。Worker 的計算時間是在本機量的。這些在階段 4 都會重新確認。

## 來源

- Cloudflare：[額度](https://developers.cloudflare.com/workers/platform/limits/)、[靜態資源計費](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)、[Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/)、[workers.dev 上的限制](https://developers.cloudflare.com/r2/examples/cache-api/)、[Durable Objects 計費](https://developers.cloudflare.com/durable-objects/platform/pricing/)、[以 GitHub Actions 部署](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)
- TDX：[會員方案與計點](https://tdx.transportdata.tw/pricing)
- 以上皆於 2026-12-26 查閱。
