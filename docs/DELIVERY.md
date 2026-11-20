# 移交版驗證紀錄

日期：2026-11-20（臺灣時間）。來源應用程式版本與交付範圍見 PROVENANCE.md。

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
