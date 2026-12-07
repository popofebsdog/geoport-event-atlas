# Cloudflare 與 GitHub Pages 部署

本專案此次公開發布採 Cloudflare Pages 前端＋Worker/D1，實際位址與維護流程見[公開服務](cloud-release.md)。下列 GitHub Pages 為另一種發布選項；接手至新帳號者仍須建立自己的服務與Secrets。

新專案預設只跑CI，不會因上傳或推送而部署。內附「Deploy GeoPORT (manual)」工作由 Actions 的 Run workflow 手動執行，適合設定完成後發布自己的服務。若使用Node.js主機，改依 node-deployment.md，無須設定本頁服務。

## 建立自己的 Cloudflare 後端

1. 登入接手者自己的Cloudflare帳號，建立新D1：

```bash
npx wrangler login
npx wrangler d1 create geoport-event-atlas
```

2. 將回傳的ID填入 `wrangler.toml` 的 `env.production.d1_databases.database_id`，並核對 `database_name`、Worker `name`。預設零值是本機用placeholder，不能作為正式D1 ID。
3. 將 `env.production.vars.ALLOWED_ORIGINS` 改為自己的前端origin，例如 `https://YOURNAME.github.io`（不含repository路徑）。`env.production.vars.TURNSTILE_HOSTNAMES` 為實際hostname，例如 `YOURNAME.github.io`。
4. 建立自己的Turnstile widget，允許自己的前端hostname。公開site key給前端，secret只放Worker：

```bash
npx wrangler secret put ADMIN_TOKEN --env production
npx wrangler secret put TURNSTILE_SECRET --env production
npx wrangler d1 migrations apply DB --remote --env production
npm run api:deploy
```

正式 `ADMIN_TOKEN` 自行產生長隨機值，存於密碼管理工具，不使用開發用固定值。正式設定 `LOCAL_DEV=false`，不讀本機 `.dev.vars`。不要複製原站的金鑰、D1 ID或網域。

## 設定GitHub發布

repository Settings → Secrets and variables → Actions：

| 類別 | 名稱 | 內容 |
| --- | --- | --- |
| Variables | `VITE_API_URL` | 自己的HTTPS Worker origin，不含 /api |
| Variables | `VITE_TURNSTILE_SITE_KEY` | 自己的公開Turnstile site key |
| Secrets | `CLOUDFLARE_API_TOKEN` | 只授權此Cloudflare帳號部署Worker與D1的API Token |
| Secrets | `CLOUDFLARE_ACCOUNT_ID` | 此Cloudflare帳號ID |

API Token依部署需要授予Workers Scripts Edit、D1 Edit及Account Settings Read；盡量限制在該帳號。管理員金鑰與Turnstile secret已由上面的Wrangler指令保存於Worker，不放進前端或repository。

在Settings → Pages啟用GitHub Actions作為來源；帳號與repository需能啟用Pages。私有repository若無法啟用Pages，可採獨立Node.js部署，不需為了交付原始碼調整repository可見性。

確認CI已通過，再到Actions手動執行「Deploy GeoPORT (manual)」。流程會測試、建置、套D1 migrations、部署Worker、檢查API健康、發布Pages；缺少設定或部署失敗時會中止。

只有前端需要更新且API已部署時，可選用 `deploy/github-pages.yml` 範例，複製至 `.github/workflows/` 後手動執行。它只發布前端，不套D1 migration或部署Worker。

## 發布後驗收

- 以新網站網址打開總覽，新安裝為空資料。
- 新增測試地區、事件與照片，重新整理後確認保存。
- 另一個視窗在約15秒同步週期內看到新資料。
- 三個地圖入口、KML／KMZ、PDF指定頁碼及手機操作正常。
- 來源若禁止內嵌，應有原網站／原檔入口；平台不能解除來源權限。
- 清理自己建立的測試資料，依HANDOFF.md安排備份及回復演練。

Secrets不會因複製repository或原始碼自動轉移。目前新服務的發布狀態以[公開服務與Release驗證](cloud-release.md)為準；來源正式站沒有改動。
