# 移交版驗證紀錄

## 本輪現況：2026-12-06

本輪是在獨立私人專案中持續修改與驗證；尚未部署新公開網站，未搬移原站資料、設定或權限。網站名稱為「GeoPORT 調查報告記事」。

- 瀏覽篩選維持「全部」加事件、現調、模擬分析、研判四類；「事件歷程」與「調查歷程」分開閱讀，不混用上一筆／下一筆集合。
- 事件歷程只能讀事件；調查歷程可在三個調查分類切換，空分類保留退出入口。「返回全部資料」關閉閱讀並回全部；關閉閱讀區保留目前分類。
- 圖層面板只有標註／地質資料兩頁籤；分類符號位於上方篩選，名稱開關位於清單。官方地質圖例與劈理資料保留來源、空資料及錯誤重試狀態。
- 一般照片與 GIF 分區；全專案一般照片可作視覺比較，GIF／未知 MIME 不進比較。原始媒體 ID、bytes 與 API `photos` 陣列保留，分類資訊由儲存的 MIME 提供。
- Node Express 與 Cloudflare Worker 共用資料與權限規則；本機 QA 資料不隨程式碼交付。3D 使用 DEM 地形，回 2D 保留既有 Leaflet 地圖。
- 正射 TIFF／GeoTIFF 僅完成架構評估，沒有上傳／顯示／處理 API，沒有啟用 R2 或購買新影像服務。一般照片比較沒有地理配準能力。

### 本輪最終驗證

以下為本輪凍結版本的本機驗證；下方歷史測試數量不代表目前結果。遠端雙CI連結見下表，執行結果與commit以GitHub檢查記錄為準。

| 項目 | 2026-12-06 最終結果 |
| --- | --- |
| 最後驗證版本 | 產品、測試及移交文件均在[PR #1](https://github.com/popofebsdog/geoport-event-atlas/pull/1)的最終版本，commit以GitHub記錄為準 |
| 完整單元／安全測試 | Node 24 `npm test`：141通過、0失敗 |
| Node 完整瀏覽器回歸 | 140通過、0失敗、4項live case明示略過 |
| Worker 完整瀏覽器回歸 | 140通過、0失敗、4項live case明示略過 |
| 建置、依賴稽核與內容檢查 | Vite建置成功；Worker dry-run成功532.70KiB；完整npm audit為0；27份Markdown無失效本機連結；無環境金鑰／資料庫／正式備份入Git |
| 新私人 repository CI | [PR #1：Verify node／Verify worker](https://github.com/popofebsdog/geoport-event-atlas/pull/1/checks)，雙runtime均執行乾淨安裝、141單元、144瀏覽器案例及前端建置 |

首次遠端檢查曾出現3D／標註的5秒等待失敗，另有一例瀏覽器context建立協定錯誤。6秒真worker啟動與真PUT回應分別取得RED／GREEN，測試改成有界且精確的終態／成功回應同步，未調整產品功能或降低成功條件；獨立代理4例複驗通過。第二輪確認3D可載入，並發現輔助紀錄按鈕硬編白底與暗色文字衝突；已先取得對比1.153的RED，再將兩處背景改用surface token，淺／深色皆≥4.5。多階段流程設定個別90秒總budget，單次15秒來源限制及精確幾何／方位驗證不變；手機指北針在真點擊前等待瀏覽器尺寸及setup新角度真正繪製完成，保留5秒回正北與傾角斷言。遠端public trace曾證實真點擊已收到、繪圖延遲後精確回0；受控6.5秒RAF延遲亦RED／GREEN。標註真POST延6秒亦RED／GREEN。長3D流程再按責任拆成獨立context，完整保留原幾何／分類／樣式／截圖／清理斷言，使用真idle/paint同步；整套新增4個獨立案例（140→144），沒有新增skip。API依賴fixture負責清理，避免finally覆蓋原失敗。後續完整結果以上方PR最新commit為準，早期失敗不當作完成證據。

4項略過是即時第三方地質／地形／原生縮放測試；已另以真正瀏覽器及獨立live檢核，不將CI fixture當第三方可用性證明。最新歷程UI由主代理真實操作並截圖，三位子代理無未解P0／P1／P2。Vite保留PDF／MapLibre大型分包提示；Docker映像本輪未建置。

SDD、RED／GREEN 證據與逐項矩陣見[功能驗收](feedback-verification.md)與[PDF 逐頁驗收](pdf-page-review-2026-12-04.md)。未執行的正式部署、正式資料搬移與 TIFF 能力不列為完成。

## 歷史紀錄：2026-11-20 初始移交

以下保留初始交付當時的結果。來源應用程式版本與交付範圍見 PROVENANCE.md；69 項單元測試、29 組瀏覽器操作與該次 CI 僅對應此歷史版本。

## 交付整理

- 使用已提交程式碼建立獨立目錄與新Git歷史，排除原站金鑰、資料庫、照片、建置結果及舊工作紀錄。
- 清除原站D1 ID、hostname與個人Drive測試檔連結；本機模擬使用零值D1 placeholder。
- README、HANDOFF、架構與兩種部署文件已同步最新三個地圖入口。
- CI自動測試Node／Worker兩種執行方式；正式部署改為手動且需要接手者自己的服務設定。

## 驗證進度

- [x] Node.js 24乾淨npm ci安裝與69項單元測試。
- [x] 正式前端建置。
- [x] 新目錄實際啟動前端與Node.js，健康檢查與空資料庫讀取。
- [x] 新目錄Node.js完整29組瀏覽器操作。
- [x] 新GitHub repository的Worker／Node雙CI皆通過。
- [x] 版本控制內容檢查，未包含環境金鑰／資料檔／原站部署綁定。

## 未執行的項目

沒有為新專案部署公開網站、建立正式D1、複製正式資料、移交原帳號權限，或執行正式備份還原。Dockerfile保留，但本次未實際建置Docker映像。

## GitHub驗證結果

交付 repository：[popofebsdog/geoport-event-atlas](https://github.com/popofebsdog/geoport-event-atlas)，私人專案。初始程式碼 commit：`03b54fe931e34ee0a586a8e54b48352cf9b21c70`。

[CI 44654704729](https://github.com/popofebsdog/geoport-event-atlas/actions/runs/44654704729)的Verify worker與Verify node均成功；各自完成乾淨安裝、69項單元測試、29組瀏覽器操作及前端建置。新repository沒有部署Secrets或Variables，也沒有複製來源帳號的服務設定。

版本控制內容共109個檔案，已檢查環境／資料檔排除、憑證樣式、原站D1綁定與個人路徑；應用程式及測試逐檔比對來源相同，所有本機Markdown文件連結可解析。
