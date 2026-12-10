# 移交與接手清單

## 公開雲端服務

公開前端、API、原始碼及Release移交入口見[公開服務與維護流程](cloud-release.md)。發布結果以Release驗證附件為準；新資料庫不搬移原站或QA資料，管理員金鑰另走私密檔交接。

2026-12-10後續修正：地區專案首頁的3D切換已接上真地形，並驗證原存正式管理金鑰仍有效；發布前測試詳見[3D與金鑰檢查](overview-terrain-verification-2026-12-10.md)。本次僅更新前端；實際部署版本、完整CI及線上驗收以[12月10日發布附件](https://github.com/popofebsdog/geoport-event-atlas/releases/tag/handoff-2026-12-10)為準。12月8日的移交封存包保留為舊版紀錄。

## 交付內容

截至 2026-12-08，此 repository 是可獨立啟動的新專案，網站名稱為「GeoPORT 調查報告記事」。功能含臺灣總覽、事件／調查紀錄、三個地圖工具、標註 KML／KMZ、官方地質圖例與獨立劈理資料、照片／GIF 分區、PDF 與 DEM 3D。前端、獨立 CSS、Express 後端／Worker 相容入口、資料庫 migrations、測試、設定範例與部署文件納入交付。

專案預設「導覽模式」，上方固定「導覽模式／新增模式」切換。導覽只顯示閱讀與地圖操作，新增模式才顯示新增、編輯、刪除、匯出及建立標註；新增模式點地圖紀錄只高光時間軌，不進歷程。有表單、繪圖或處理／儲存中禁止切模式，避免丟失草稿。模式切換保留專案、分類、日期與地圖視角，模式不是管理員權限的替代。捲動導覽已移除，橫向捲動不會選取紀錄或移動地圖；時間軌加高但保持原卡片寬度。

兩種歷程首次採近景zoom16.5，後續跳點保留使用者縮放。2D不同紀錄近點／共點採短暫上下文縮放後回到最終倍率；退出歷程固定保留兩個入口，詳見[導覽與返回驗收](guide-entry-verification-2026-12-07.md)。專案及總覽的滑鼠滾輪每幀合併輸入，避免重啟動畫落後手勢；[連續縮放驗收](zoom-response-verification-2026-12-07.md)記錄實測及範圍。地區專案總覽另採較細的連續倍率與降低的滾輪幅度；＋／－按鈕仍每次四分之一級，詳見[總覽幅度校準](overview-wheel-verification-2026-12-07.md)。外部HTTPS網頁實際嵌入與操作、HTTP／來源限制提示、12秒慢速狀態與同筆同步生命週期的本輪結果見[近景與網頁驗收](guide-and-embed-verification-2026-12-07.md)。

上方維持「全部」加四類扁平篩選，地圖下方是橫向唯讀履歷。導覽的「事件歷程」只讀事件；「調查歷程」依現地調查→模擬與分析→研判成果連續前後閱讀，各類內保留日期排序及無日期狀態。歷程內可點時間軌跳轉，兩種歷程互不混用。「返回導覽」或關閉Reader留在原專案，保留分類、日期與相機；只有「所有專案」離開專案。一般照片以單張幻燈片閱讀，GIF獨立顯示，未知媒體保持可讀。Reader不再提供普通照片比較入口；獨立ImageComparison元件與測試保留，不當成地理影像比較。

新增／編輯紀錄採三步：基本內容（標題、主類型、主敘述）→時間與地點→匯入內容。匯入分網址、照片／GIF、停用的TIF；檔案類有獨立補述，前後步驟保留附件與文字。保存回應遺失／逾時後，表單保留相同提交內容並提供「重試保存」，同一識別不重複新增；結果未確認時內容暫鎖，可返回閱讀，管理金鑰與驗證仍可操作。關閉不會撤銷可能已完成的保存。

新 Git 歷史由本次移交版本開始。沒有複製環境金鑰、正式資料庫、照片資料、瀏覽器狀態、node_modules、dist、原作者的工作暫存或自動建立原站金鑰的腳本。原站繼續運作，新專案預設不連接其 API／D1。

## 接手者第一天

1. 依 README 安裝 Node.js、下載專案並執行 `npm ci`、`npm run dev`。
2. 在空白總覽新增測試地區，進入專案後切「新增模式」，依三步精靈新增有時間及座標的事件；試返回上一步，確認照片／GIF與補述保留，保存重載後再編輯。本機開發金鑰見 README。
3. 在新增模式分別操作底圖、圖層、建立標註；新建一個點、一條線、一個範圍，確認開關標註可一起隱藏／顯示。圖層只有「標註／地質資料」兩頁籤，以表格左側勾選框切換；切頁不改動原本的開關狀態。紀錄名稱開關在清單中。
4. 匯出 KML／KMZ，在另一個測試專案匯入，檢查名稱、說明、幾何與範圍內環。
5. 切回導覽模式，試一般照片、GIF、一筆 PDF 及 `#page=`，確認照片／動畫分區與補述，以及事件／調查歷程的退出方式；外部網站若限制內嵌，依畫面提供的來源入口閱讀。
6. 停止開發服務，再跑 README 的單元、兩組瀏覽器與建置指令。

上述操作使用本機測試資料，不需碰正式服務。GitHub Actions 的 CI 應為綠色。

## 環境設定對照

| 設定 | 本機預設／用途 | 正式環境由誰提供 |
| --- | --- | --- |
| `VITE_API_URL` | 預設 http://localhost:8787；前端建置時指定 | 接手者的公開 API origin，不含 /api |
| `VITE_TURNSTILE_SITE_KEY` | 本機留空 | 接手者的公開 Turnstile site key |
| `ADMIN_TOKEN` | dev 指令使用固定本機測試值 | 管理員以密碼管理工具產生長隨機值 |
| `PUBLIC_URL` | Node 公開網址，本機 HTTP | 正式必須 HTTPS |
| `ALLOWED_ORIGINS` | 允許存取 API 的前端 origin | 只填自己的網站 origin，不含路徑 |
| `TURNSTILE_SECRET` / `TURNSTILE_HOSTNAMES` | 本機開發不需填 | 接手者的驗證 secret／實際 hostname |
| `DB_PATH` | Node data/atlas.sqlite | 持久磁碟位置 |
| `PORT` / `HOST` | Node 8787／127.0.0.1 | 依主機／反向代理設定 |
| Wrangler DB ID | 零值 placeholder，只供本機模擬 | 建立自己的 D1 後填入 |

`.env.example` 是 Node／前端範例，`.dev.vars.example` 是 Cloudflare 本機範例。正式 secret 不放在前端的 `VITE_` 變數。正式建立操作需要管理員與 Turnstile，不能使用本機測試金鑰或開發略過設定。

## 選擇部署方式

- **獨立 Node.js 主機**：依 node-deployment.md 設定自己的網域、HTTPS、Turnstile 與持久 SQLite；同一個 Node 程序可提供網站和 API。
- **GitHub Pages + Cloudflare**：依 automatic-deployment.md 建立自己的 D1、Worker 與驗證設定。第一次上傳不會自動部署，需完成設定後手動發布。

程式碼移交不代表原 Cloudflare、GitHub Pages、Google Drive 或網域帳號已轉移。若接手既有正式站，擁有者需另行提供適當帳號權限，使用安全管道交接並輪替金鑰，再核對既有網域、D1 ID、Worker secrets 與備份。此次另建獨立公開服務；未搬移原站資料或調整原站權限，發布結果見Release驗證附件。

## 資料備份與回復

Node 與 D1 是獨立資料庫，不能因為修改 VITE_API_URL 就視為完成資料搬移。專案 JSON 包含照片 ID，但不是完整照片離線備份；KML／KMZ 只含標註，不能用來還原事件或照片。

### Node.js

先停止寫入並正常關閉 Node，保存設定的 SQLite 資料檔；若仍有 WAL／SHM 附檔，應一併保留。備份存於加密或限制權限的位置，不上傳 Git。回復時在停止的測試實例還原完整備份到 DB_PATH，啟動後先核對專案、事件、標註數量與照片能否讀取，再安排正式切換。啟動時會補套尚未執行的 migrations。

### Cloudflare D1

確認 wrangler.toml 的 env.production 指向欲備份的正式資料庫，再執行：

```bash
npx wrangler d1 export DB --remote --env production --output /secure/path/atlas-backup.sql
```

用另一個測試用 D1 演練還原：將獨立測試設定檔綁定該測試資料庫，再執行 `npx wrangler d1 execute DB --remote --config wrangler.restore.toml --file /secure/path/atlas-backup.sql`。完整 export 含資料與結構，參考[Cloudflare官方匯入匯出說明](https://developers.cloudflare.com/d1/best-practices/import-export-data/)。不要先對還原目標套 migrations；還原後先查核資料，再套用確定尚未執行的 migrations。切勿將還原指令指向仍在使用的正式資料庫。

### 發布與回退

部署前保存資料備份，記錄目前程式commit、Worker／Pages版本與環境設定。0007追加媒體補述，0008追加保存收據；依序備份→遷移→新Worker→新前端，核對原欄位、附件ID與bytes。回退優先只退前端並保留新Worker及schema／收據；舊Worker雖可讀寫追加式schema，卻不具新版重試防重能力，不能讓新版或快取前端繼續向舊Worker重試。若必須回退API，先停止相關寫入並處理未確認提交。不得刪除收據、倒退migration或用舊備份覆寫線上資料。還原須先用獨立測試實例演練；本次不宣稱執行正式資料還原。

## 已知限制與驗證紀錄

- 單管理員金鑰，沒有使用者帳號／角色系統。可讀 API 與已公開照片為公開資源。
- Node 使用單機 SQLite，不讓多台主機共同寫同一檔案。
- 地圖磚、官方地質圖及來源網站依賴第三方網路；外部服務失效不代表專案資料遺失。
- 網站原始權限與內嵌限制仍生效，不繞過 Google Drive 或來源網站限制。
- 密集事件／標註名稱可能遮擋，可縮放或逐筆導覽。
- Reader無普通照片比較入口；獨立比較成果沒有地理配準或量測保證。GIF與無法確認MIME的舊媒體仍可閱讀。
- 每筆最多五項照片／GIF；未保存草稿不跨重新整理保存。重試防重限於相同提交識別，舊版無識別client維持原契約。
- TIFF／GeoTIFF 僅完成架構評估，沒有上傳、顯示、轉檔、物件儲存或影像處理服務；不會將大檔交給 Worker 處理。
- Dockerfile 已提供，這次交付不宣稱 Docker 映像已實測建置。

本次驗證結果記錄在 [DELIVERY.md](DELIVERY.md)。其中 2026-11-20 是初始移交歷史；2026-12-08完整CI與正式部署結果須以本次Release驗證附件為準，不沿用舊測試數量。

12 月 4 日至 12 月 7 日後續修正與前後圖見[功能驗收](feedback-verification.md)。新專案公開服務與發布流程見[雲端移交](cloud-release.md)，不自動套用原站資料或改動原站；Node Express 與 Worker 是兩個可選部署入口，原站與其權限不變。TIFF 上傳／顯示及相依正射滑軌依使用者決定暫緩，沒有 R2 或新影像服務。保留的提案不列為已完成能力。

人工瀏覽器逐頁操作、證據圖與未完成範圍見[PDF逐頁驗收表](pdf-page-review-2026-12-04.md)。此表的測試專案是獨立本機QA資料，不是隨程式碼移交的正式資料庫。

## 2026-12-04 架構先行整理

Node後端依使用者要求改為Express 5，控制器與業務邏輯共用且分檔；Vue元件CSS移到獨立檔案。此調整不變更資料庫來源或原站帳號。PDF意見修正的工作階段與未完成驗收分別記錄在docs/specs/，不能僅因架構測試通過就視為所有PDF需求完成。
