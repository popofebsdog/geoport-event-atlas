# 公開服務與移交

## 服務入口

| 用途 | 位址 |
| --- | --- |
| 原始碼與問題追蹤 | [GitHub](https://github.com/popofebsdog/geoport-event-atlas) |
| Cloudflare Pages 前端 | [GeoPORT 調查報告記事](https://geoport-event-atlas.pages.dev) |
| Worker API | [API健康狀態](https://geoport-event-atlas-api.popofebsdog-geoport.workers.dev/api/health) |
| 公開移交檔及每次發布驗證 | [GitHub Releases](https://github.com/popofebsdog/geoport-event-atlas/releases) |

網址為本專案獨立服務；發布狀態、驗證時間及來源commit以Release附件為準。新D1不複製原站或本機QA資料。可讀API的紀錄、座標、描述及照片皆公開；寫入仍需管理員金鑰，建立另需正式Turnstile與正確來源。

## 本機與正式設定分離

`wrangler.toml`預設仍使用本機placeholder及localhost，供CI／本機開發。`env.production`綁新資料庫`geoport-event-atlas`與新Worker。正式設定`LOCAL_DEV=false`，兩個允許的前端origin／Turnstile hostname為Pages正式網域及本帳號GitHub Pages網域，不含路徑。

管理員金鑰、Turnstile secret只存Worker secrets；前端只拿API origin及公開site key。`.admin-key.txt`與`.deployment-secrets.json`是本機私密檔，不能進Git、Release或移交ZIP。Wrangler OAuth憑證也不得複製進GitHub Actions。

## 維護者發布流程

先在PR取得Node／Worker完整CI成功並review，再合併main；核對main的來源樹與已測PR相同後才部署。先將現有正式D1完整匯出至限制權限的私密檔，記錄原資料欄位及附件bytes摘要，禁止假設資料庫為空。0007／0008為追加式；完成後核對原資料。必須新Worker先行、確認正常後才發布新版前端。需要Node24、既有Cloudflare登入及此帳號的Worker/D1/Pages權限。

```bash
npm ci
# 先完成私密備份與現有資料核對，不能將備份加入Git或Release
npx wrangler d1 export DB --remote --env production --output /secure/path/atlas-backup.sql
npx wrangler d1 migrations apply DB --remote --env production
npm run api:deploy
VITE_API_URL=https://geoport-event-atlas-api.popofebsdog-geoport.workers.dev VITE_TURNSTILE_SITE_KEY=0x4AAAAAAGjxA2aMVd0fAAn2 npm run build
npx wrangler pages deploy dist --project-name geoport-event-atlas --branch main
```

第一次部署前需以`npx wrangler secret put ADMIN_TOKEN --env production`及`npx wrangler secret put TURNSTILE_SECRET --env production`安裝專屬金鑰。後續部署不需重新產生或覆寫。回退優先只退前端，保留新Worker與schema／收據。舊Worker不支援submission_id防重，若須退API，先停止新版及快取前端寫入，處理結果未確認的提交。D1不倒退、清空或刪收據。詳見[資料備份與回復](HANDOFF.md#資料備份與回復)。

GitHub內附的GitHub Pages部署workflow屬另一選項，需要維護者自行配置範圍受限的Cloudflare API token及repo Variables；這次直接以本機Wrangler登入部署，不會把個人OAuth token當永久Actions secret。

## 驗證與移交

發布後核對正式首頁／資產、API健康、既有專案／紀錄讀取與遷移前後資料一致性、來源/CORS、匿名與錯誤金鑰寫入拒絕、正式Turnstile及實際表單。資料測試只用專門建立的驗收紀錄，測完清理，不搬原站資料。第三方地圖、PDF及來源網站限制照常生效；TIFF／R2未啟用。

移交ZIP從合併main的Git tracked內容建立，另附Release驗證紀錄、commit與SHA-256。接手部署至另一帳號時，必須建立自己的D1／Pages／Turnstile並替換production設定及Secrets，不應操作目前服務。
