# 移交與接手清單

## 交付內容

此 repository 是可獨立啟動的新專案，來源為事件地圖正式版程式碼；功能含總覽、事件時間軸、三個地圖工具、標註 KML／KMZ、官方地質圖、照片與 PDF。前端、CSS、Express後端／Worker相容入口、資料庫 migrations、測試、設定範例與部署文件完整納入。

新 Git 歷史由本次移交版本開始。沒有複製環境金鑰、正式資料庫、照片資料、瀏覽器狀態、node_modules、dist、原作者的工作暫存或自動建立原站金鑰的腳本。原站繼續運作，新專案預設不連接其 API／D1。

## 接手者第一天

1. 依 README 安裝 Node.js、下載專案並執行 `npm ci`、`npm run dev`。
2. 在空白總覽新增測試地區，再新增有時間及座標的事件；本機開發金鑰見 README。
3. 分別操作底圖、圖層、建立標註；新建一個點、一條線、一個範圍，確認開關標註可一起隱藏／顯示。
4. 匯出 KML／KMZ，在另一個測試專案匯入，檢查名稱、說明、幾何與範圍內環。
5. 試一筆照片、一筆 PDF 及 `#page=`；外部網站若限制內嵌，依畫面提供的來源入口閱讀。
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

程式碼移交不代表原 Cloudflare、GitHub Pages、Google Drive 或網域帳號已轉移。若接手既有正式站，擁有者需另行提供適當帳號權限，使用安全管道交接並輪替金鑰，再核對既有網域、D1 ID、Worker secrets 與備份。這次沒有建立新正式服務、搬移正式資料或調整原站權限。

## 資料備份與回復

Node 與 D1 是獨立資料庫，不能因為修改 VITE_API_URL 就視為完成資料搬移。專案 JSON 包含照片 ID，但不是完整照片離線備份；KML／KMZ 只含標註，不能用來還原事件或照片。

### Node.js

先停止寫入並正常關閉 Node，保存設定的 SQLite 資料檔；若仍有 WAL／SHM 附檔，應一併保留。備份存於加密或限制權限的位置，不上傳 Git。回復時在停止的測試實例還原完整備份到 DB_PATH，啟動後先核對專案、事件、標註數量與照片能否讀取，再安排正式切換。啟動時會補套尚未執行的 migrations。

### Cloudflare D1

確認 wrangler.toml 指向欲備份的資料庫，再執行：

```bash
npx wrangler d1 export DB --remote --output /secure/path/atlas-backup.sql
```

用另一個測試用 D1 演練還原：將獨立測試設定檔綁定該測試資料庫，再執行 `npx wrangler d1 execute DB --remote --config wrangler.restore.toml --file /secure/path/atlas-backup.sql`。完整 export 含資料與結構，參考[Cloudflare官方匯入匯出說明](https://developers.cloudflare.com/d1/best-practices/import-export-data/)。不要先對還原目標套 migrations；還原後先查核資料，再套用確定尚未執行的 migrations。切勿將還原指令指向仍在使用的正式資料庫。

### 發布與回退

部署前保存資料備份，記錄目前程式 commit 與環境設定。程式回退以已驗證的上一個 commit 重新建置／發布；資料庫若已變更，不自動倒退 migration 或覆寫資料。先在測試還原實例確認相容性，再決定切換時間。未在本次交付中執行正式資料還原。

## 已知限制與驗證紀錄

- 單管理員金鑰，沒有使用者帳號／角色系統。可讀 API 與已公開照片為公開資源。
- Node 使用單機 SQLite，不讓多台主機共同寫同一檔案。
- 地圖磚、官方地質圖及來源網站依賴第三方網路；外部服務失效不代表專案資料遺失。
- 網站原始權限與內嵌限制仍生效，不繞過 Google Drive 或來源網站限制。
- 密集事件／標註名稱可能遮擋，可縮放或逐筆導覽。
- Dockerfile 已提供，這次交付不宣稱 Docker 映像已實測建置。

本次驗證結果記錄在 docs/DELIVERY.md，包含乾淨安裝、兩種後端測試及新 repository 的 CI。

## 2026-12-04 架構先行整理

Node後端依使用者要求改為Express 5，控制器與業務邏輯共用且分檔；Vue元件CSS移到獨立檔案。此調整不變更資料庫來源或原站帳號。PDF意見修正的工作階段與未完成驗收分別記錄在docs/specs/，不能僅因架構測試通過就視為所有PDF需求完成。
