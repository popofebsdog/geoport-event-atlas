# GeoPORT Event Atlas

這是獨立事件地圖專案，不是另一個 GeoPort 災情蒐集系統。依使用者2026-12-04明確要求，Node.js後端採Express 5；保留SQLite與Cloudflare相容入口，不因框架整理更換資料來源。

- 前端：Vue 3 + Vite + Tailwind CSS + Leaflet，入口 src/App.vue；元件CSS置src/styles/components並以SFC style src引用，保留原scoped/global。
- API：server/express-app.js為Express app factory，server/node.js負責啟動與DB生命週期，server/routes/express.js註冊原生Express路由；server/routes/api.js、controllers/、services/、middleware/共用，server/app.js為薄Fetch dispatcher，worker/index.js為Workers/D1入口。
- 兩種後端維持相同 API／驗證規則；修改共用行為需驗證兩種執行方式。
- API 前綴 /api，資料庫版本在 migrations/，不得重建或清空既有資料。
- 專案預設導覽模式，新增模式才顯示新增／管理。歷程入口在右側資訊區；退出留在原專案與分類，只有「所有專案」離開專案。
- 地圖底圖／資料圖層／建立標註是三個獨立入口，建立標註只在新增模式。事件固定顯示，標註及地質圖可選；標註交換用 KML／KMZ，API 幾何使用 GeoJSON。
- 使用 Node.js 24；npm ci、npm test、npm run test:e2e、ATLAS_API_RUNTIME=node npm run test:e2e、npm run build。
- 本機開發與測試需分開執行，避免 8787/5174 連接埠共用導致測試修改開發資料。
- 環境檔、資料庫、備份及金鑰不得提交。遠端部署只能使用接手者自己的 D1、網域及 Secrets。
- 詳見 docs/HANDOFF.md 與 docs/architecture.md。

- 共用樣式必須在App之前匯入，以先宣告Tailwind CSS layer順序；不得讓base覆蓋元件的選取樣式。時間軸為加高的橫向被動履歷，沒有捲動導覽服務。
