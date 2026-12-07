# 公開雲端交付

## 成功條件
- [ ] 最新PR Node/Worker完整CI通過，獨立review無未解問題後合併main。
- [x] GitHub repository公開前檢查tracked內容與歷史無金鑰/資料庫/正式資料，公開後驗證可讀。
- [ ] 新雲端網站與獨立API/DB部署，公開讀取及受保護寫入正常，原站不動。
- [ ] main版本移交ZIP/文件含實際網址與驗證結果，排除所有secret與資料。

## 步驟
- [x] 讀目前狀態、AGENTS/部署流程；使用者確認GitHub與網站都公開。
- [x] 定位47747101697兩runtime失敗，TDD修正並獨立複驗，不盲重跑/不降低斷言。
- [x] 提前盤點Cloudflare/Pages權限與安全部署設定，建立具體可驗收版本。
- [x] 47756624231的wheel delivery與slow PUT取得受控RED→GREEN；3D保留原17s/idle/tiles條件，Linux六次定向與後續完整案例皆通過，診斷保留。
- [x] 修復47760926893加跑發現的標註reload讀取phase等待，重驗原UI與名稱/幾何保存。
- [ ] 完整CI通過→合併→新雲端部署（repository已經安全檢查後公開）。
- [ ] 公開網站前端/健康/權限/資料來源實測→更新main移交檔。

Root owns release配置與部署；既有三代理按失敗檔分工。所有人不是單獨工作，不回退他人變更。不得複製原站金鑰/DB，不用LOCAL_DEV或測試Turnstile作正式設定，TIFF/R2仍不做。public與部署已明確授權，只有缺少必要帳號能力才請使用者處理。
