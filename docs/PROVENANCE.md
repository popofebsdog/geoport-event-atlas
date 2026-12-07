# 來源與第三方資源

- 本專案由 [popofebsdog/event-atlas](https://github.com/popofebsdog/event-atlas) 的 `43726848c22a7640482ad5dbae4ee1b8f6ba1af7` 建立，包含截至2026-11-20的三個獨立地圖工具版本。
- 交付repository有自己的新Git歷史。初始移交只整理設定、文件及CI；2026-12-04依PDF意見及聊天室決定，另完成Vue／CSS／Express架構與WebGIS／時間軸功能修改，見feedback-verification.md。本repo已獨立演進，不再宣稱逐檔等同初始來源版本；本獨立專案公開後的更新仍不會自動發布原站。
- 原站的帳號、正式資料、金鑰及部署權限不隨原始碼一併轉移。
- 一般底圖來自 OpenStreetMap，衛星影像來自 Esri World Imagery；保留地圖來源標示並遵循提供者使用條件。
- 地質圖來自經濟部地質調查及礦業管理中心的1:50,000 WMS。服務參數與限制見 geology-source.md，不將外部圖資重新包裝成專案自有資料。
- PDF.js測試PDF來源與Apache-2.0聲明見 tests/fixtures/README.md。npm依賴授權以各套件為準，版本固定於package-lock.json。
- 應用程式未新增開源授權；對外授權或轉讓範圍由擁有者另行決定。
