# 資料授權

[LICENSE](LICENSE) 的 MIT 授權適用於本專案的程式碼，包含用程式產生的列車與設施模型。`data/` 裡的資料來自不同單位，沿用各自的授權，不適用 MIT。

| 資料 | 來源 | 授權 |
|---|---|---|
| `data/rail/`、`data/inferred-crossovers.json`、`data/station-audit.json`、`data/plans.json` | © OpenStreetMap contributors，經本專案整理；時刻部分來自臺鐵開放資料 | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |
| `data/platform-measured.json` | 本專案對照[內政部國土測繪中心](https://maps.nlsc.gov.tw/)正射影像與 OpenStreetMap 量得的月台座標，不含影像 | 座標依 ODbL 1.0；影像權利屬內政部國土測繪中心 |
| `data/track-calibration.json`、`data/crossings-measured.json` | 本專案對照國土測繪中心正射影像與 OpenStreetMap 量得的軌道位移、平交道路面位置，不含影像 | 同上 |
| `data/crossings-official.json` | 臺鐵公司開放資料：[平交道遠端監控系統設置地點](https://data.gov.tw/dataset/161254)、[平交道公開資料](https://data.gov.tw/dataset/11970) | 政府資料開放授權條款第 1 版 |
| `data/crossings.json` | 上列平交道資料與 © OpenStreetMap contributors 的道路配對而成 | ODbL 1.0；名稱、編號、里程與種類為政府資料開放授權條款第 1 版 |
| `data/scene.json`、`data/downs.json`、`data/boards.json` | © OpenStreetMap contributors 的雨棚、天橋、樓梯、電梯與樹木；股道方向由本專案統計臺鐵開放資料的時刻表 | ODbL 1.0 |
| `data/station-names.json` | 日文、韓文站名取自臺鐵訂票網站；縣市與鄉鎮取自臺鐵開放資料的車站地址 | 站名屬臺鐵；地址為政府資料開放授權條款第 1 版 |
| `data/archive/`、`data/fares/` | 臺鐵開放資料 | [政府資料開放授權條款第 1 版](https://data.gov.tw/license) |
| `data/fare-rates.json` | 由臺鐵開放資料的票價表反推的每公里費率 | 同上 |
| `data/platform-signs.json` 的警示燈資料 | [臺鐵公司開放資料](https://data.gov.tw/dataset/44081) | 政府資料開放授權條款第 1 版 |
| `data/formations.json` | 編組運用整理自[臺灣鐵道維基館](https://taiwanrailwiki.miraheze.org/)，經本專案改寫 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `data/duty-trains.json` | 上列車次在臺鐵時刻表裡的起訖站 | 政府資料開放授權條款第 1 版 |
| `data/platform-use.json` | 整理自[中文維基百科](https://zh.wikipedia.org/)各車站條目的月台配置表 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `data/coast.json` | © OpenStreetMap contributors 的海岸線，經簡化 | ODbL 1.0 |
| `web/public/hills/` | [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) 縮小而成，臺灣一帶為 USGS 的 SRTM、GMTED2010 與 NOAA ETOPO1 | 美國政府公開資料，可自由使用；請標示來源 |
| `data/train-types.json` | 交通部 TDX 運輸資料流通服務 | 依 TDX 的使用規定 |
| `data/ran`、`tests/data/ran-*.json.gz`（過去各天每班車的回報車站、時刻與誤點）、`data/holds.json`（由此統計的各站待避次數） | 交通部 TDX 運輸資料流通服務，歷史資料，經整理縮短 | 依 TDX 的使用規定 |
| `data/ticket-rules.json` | 依臺鐵公告的乘車規定整理 | 規定內容以臺鐵公告為準 |

建置後的 `web/dist/data/` 是上述資料的整理結果，授權相同。轉用時請保留來源標示；修改後公開 ODbL 或 CC BY-SA 的資料，也要用相同授權釋出。

列車顯示器的版面、用語與點陣字取自同一作者的另外兩個專案，隨本專案的程式碼一起適用 MIT 授權，字型除外（見 [`web/src/scene/pids/fonts/LICENSES.md`](web/src/scene/pids/fonts/LICENSES.md)）：

| 用在哪裡 | 來源專案 | 程式 |
|---|---|---|
| 車內顯示器 | [TR-PIDS-Onboard-Simulator](https://github.com/OxayuanxO/TR-PIDS-Onboard-Simulator) | `web/src/scene/pids/` |
| 月台顯示器 | [TR-PIDS-Simulator](https://github.com/OxayuanxO/TR-PIDS-Simulator) | `web/src/scene/station/pids.ts`、`words.ts` |

第三方套件、字型與圖磚依各自的授權。`web/src/scene/assets/tra-sign.woff2` 是 Noto Sans CJK TC 的子集，依 [SIL Open Font License 1.1](web/src/scene/assets/OFL.txt) 釋出。電腦版放大時較細的地形，由瀏覽器向 AWS 開放資料的 [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) 下載，不含在儲存庫裡。本專案不是臺鐵官方產品，授權不包含臺鐵或其他單位的名稱與商標。
