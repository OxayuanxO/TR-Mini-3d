# 台鐵 Mini 3D

全台台鐵列車的 3D 網頁：看列車怎麼跑、研究時刻表。涵蓋全線全站與支線。本專案與國營臺灣鐵路股份有限公司無關。

## 在自己的電腦執行
需要 [Node.js](https://nodejs.org/) 24 以上。
```bash
git clone <儲存庫網址> tra-mini-3d && cd tra-mini-3d
npm install
npm start
```
打開 http://localhost:8787 。程式開著時，每天會自動抓新的時刻表並存檔。

### 開啟即時誤點（選用）
1. 到 [TDX](https://tdx.transportdata.tw/) 免費註冊，建立 API 金鑰。
2. 複製 `.env.example` 為 `.env`，填入 `TDX_CLIENT_ID` 與 `TDX_CLIENT_SECRET`，重新執行 `npm start`。

有金鑰時，頁面提供即時誤點、車站看板的預計時間，以及臺鐵營運通阻公告（公告明寫停駛的車次會從地圖上拿掉）。

只在有人開著頁面、時間軸停在「現在」時查詢：誤點預設每 60 秒一次，公告每 5 分鐘一次；深夜沒有列車時暫停，閒置時放慢，本月用量超前時自動拉長間隔。用量顯示在右下角的即時資料面板。免費額度每月 3 點，以 60 秒查一次估算約可看 50 小時，快用完時會自動停止。誤點與月台紀錄存在 `local/`，不會進入儲存庫。

## 部署到 GitHub Pages
1. 把專案推上 GitHub 的 `main` 分支。
2. 儲存庫的 Settings → Pages → Source 選「GitHub Actions」。
3. Settings → Actions → General → Workflow permissions 選「Read and write permissions」。

之後每天台灣時間約 04:20 自動更新並部署，也能在 Actions 頁手動執行。抓資料失敗會重試三次；仍失敗時開一個 issue 通知，網站維持上一版，之後成功時會自動關閉該 issue。

網站不含任何金鑰。訪客可以在首次開啟的歡迎畫面或即時資料面板填自己的 TDX 金鑰，金鑰只存在該瀏覽器，也只送往 TDX。

## 修正股道與月台
- **校正單一車站**：在車站頁按「校正股道」，改完匯出 JSON，放進 `data/overrides/`。畫面會標「手動校正」。
- **匯出慣用月台**：本地版的即時資料面板可匯出，存成 `data/platform-history.json` 後隨網站部署。
- **可改的設定**：電子票證與 TPASS 規則在 `data/ticket-rules.json`，列車編組在 `data/formations.json`。

## 開發
| 指令 | 用途 |
|---|---|
| `npm run dev` | 開發伺服器 |
| `npm run update` | 抓時刻表並存檔 |
| `npm run check` | 型別、路網、列車運行、工具檢查 |
| `npm run check:events` | 抽查 20 筆待避與越行，和臺鐵原始檔核對 |
| `npm run check:secrets` | 確認儲存庫與打包結果沒有金鑰 |
| `npm run osm -w pipeline` | 重建軌道資料（先把 [Geofabrik 台灣圖資](https://download.geofabrik.de/asia/taiwan.html) 存成 `raw/taiwan.osm.pbf`） |
| `node pipeline/src/infer-crossovers.ts` | 重建軌道後，補上時刻表能證明存在、但圖資沒有的渡線 |
| `npm run fares -w pipeline -- --fresh` | 票價調整後重建票價檔（下載約 171 MB） |

說明文件：[階段 0 盤點](docs/phase-0.md)、[各站股道完整度](docs/stations.md)。

## 資料來源
- 時刻表、車站、里程、票價：臺鐵開放資料（政府資料開放授權條款第 1 版）
- 軌道、道岔、月台、底圖：© OpenStreetMap contributors，[ODbL](https://opendatacommons.org/licenses/odbl/)；`data/rail` 是其衍生資料，同樣以 ODbL 釋出
- 即時資料：交通部 TDX 運輸資料流通服務
- 圖磚：OpenFreeMap
