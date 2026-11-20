# GeoPORT Event Atlas

這是獨立事件地圖專案，不是另一個 GeoPort 災情蒐集系統。依本 repository 實際架構維護，不加入 Sequelize、Express 或其他框架來替換現有實作。

- 前端：Vue 3 + Vite + Tailwind CSS + Leaflet，入口 src/App.vue。
- API：server/app.js 共用邏輯，server/node.js 為 Node 原生 HTTP + SQLite 入口，worker/index.js 為 Cloudflare Workers + D1 入口。
- 兩種後端維持相同 API／驗證規則；修改共用行為需驗證兩種執行方式。
- API 前綴 /api，資料庫版本在 migrations/，不得重建或清空既有資料。
- 地圖底圖／資料圖層／建立標註是三個獨立入口。事件固定顯示，標註及地質圖可選；標註交換用 KML／KMZ，API 幾何使用 GeoJSON。
- 使用 Node.js 24；npm ci、npm test、npm run test:e2e、ATLAS_API_RUNTIME=node npm run test:e2e、npm run build。
- 本機開發與測試需分開執行，避免 8787/5174 連接埠共用導致測試修改開發資料。
- 環境檔、資料庫、備份及金鑰不得提交。遠端部署只能使用接手者自己的 D1、網域及 Secrets。
- 詳見 docs/HANDOFF.md 與 docs/architecture.md。
