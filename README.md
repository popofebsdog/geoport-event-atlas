# GeoPORT 事件地圖

可獨立接手、啟動與部署的 WebGIS 事件紀錄平台，使用 **Vue 3、Tailwind CSS、Leaflet、Node.js、Express 5 與 SQLite**，亦保留 Cloudflare Workers／D1 部署選項。

- 地區專案與事件時間軸，支援座標選點、WGS84／TWD97 輸入、日期與類型篩選及逐筆導覽。
- 地圖有三個獨立入口：**底圖**（一般／衛星）、**圖層**（固定事件、可選標註及官方地質圖）、**建立標註**（點線面、KML／KMZ 匯入匯出）。
- 網頁、圖片、照片與 PDF 閱讀，保留 PDF 指定頁碼及來源網站的分享／內嵌限制。
- 管理員驗證、網站驗證、照片持久保存與資料庫版本遷移。

## 程式架構

前端元件、操作邏輯、API服務與CSS分開維護；Node.js使用Express Router與middleware，後端依路由、控制器、業務服務分層。Cloudflare入口共用相同控制器與服務，不另寫第二套CRUD。

```text
src/components/           前端Vue元件
src/composables/          工作區與地圖操作邏輯
src/services/             前端API呼叫
src/styles/               基礎、版面與元件CSS
server/express-app.js      Express應用工廠
server/node.js             Node啟動與資料庫生命週期
server/routes/             Express路由與共享路由定義
server/controllers/        HTTP輸入、驗證與回應
server/services/           業務邏輯與資料庫交易
server/middleware/         共用權限、來源、body及錯誤規則
server/adapters/            Node與Web串流橋接
server/app.js              Cloudflare共用Fetch入口
```

詳見[架構文件](docs/architecture.md)。

## 立即啟動

需要 Node.js 24（`.nvmrc`；最低 22.13）及 npm。

```bash
git clone https://github.com/popofebsdog/geoport-event-atlas.git
cd geoport-event-atlas
npm ci
npm run dev
```

開啟 <http://localhost:5174>。後端為 <http://localhost:8787/api/health>。第一次啟動為空資料庫，可從「新增地區」建立專案；本機表單金鑰為 `local-development-only-not-for-production`，只供本機開發。`npm run dev` 不需要正式帳號或金鑰。

這份專案有自己的資料庫，不會連接、搬移或覆寫原有正式站資料。地圖與外部網站仍需要網路。

## 測試

```bash
cp .dev.vars.example .dev.vars
npx playwright install --only-shell chromium
npm test
npm run test:e2e
ATLAS_API_RUNTIME=node npm run test:e2e
npm run build
```

Linux 缺少瀏覽器系統套件時，使用 `npx playwright install --with-deps --only-shell chromium`。測試會建立與清理本機測試資料；執行前請先停止使用相同連接埠的開發服務。GitHub CI 自動驗證 Node.js 與 Cloudflare 兩種執行方式，不需要正式部署憑證。

## 移交文件

| 文件 | 用途 |
| --- | --- |
| [移交與接手清單](docs/HANDOFF.md) | 交付範圍、驗收、資料及帳號交接、備份與回復 |
| [架構與目錄](docs/architecture.md) | 元件、共用 API、資料庫與安全界線 |
| [Node.js 部署](docs/node-deployment.md) | 單機部署、環境變數、持久資料與 Docker 選項 |
| [Cloudflare／GitHub 部署](docs/automatic-deployment.md) | 新帳號設定、手動發布、所需 Secrets 與 Variables |
| [操作說明](docs/webgis-usage-roadmap.md) | 地圖、事件、標註、KML／KMZ、照片與 PDF |
| [官方地質圖來源](docs/geology-source.md) | WMS 參數、座標系統、比例尺及已知限制 |
| [來源與第三方資源](docs/PROVENANCE.md) | 來源版本、圖資與測試素材 |

## 常用指令

| 指令 | 用途 |
| --- | --- |
| `npm run dev` | 同時啟動前端與本機 Node.js API |
| `npm run dev:frontend` | 僅啟動前端，5174 |
| `npm run api:node` | 僅啟動 Node.js；需先設定 `.env` 的 `ADMIN_TOKEN` |
| `npm run db:local` / `npm run api:dev` | 初始化／啟動本機 Cloudflare 模擬服務 |
| `npm run build` / `npm start` | 建置前端／啟動 Node.js 靜態網站與 API |
| `npm run archive` | 本機選用的外部網頁備份工具，另需 wget 與 zip |

推送程式碼只會執行 CI。部署需另行設定自己的服務，手動執行部署工作。`.env`、`.dev.vars`、金鑰、資料庫和備份均不得提交。
