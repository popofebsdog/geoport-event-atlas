# 2026-12-04 Express架構整理驗證

## 交付範圍

依使用者「先」整理框架的要求，在`codex/express-architecture`保存Vue前端、獨立CSS及Express後端。前一階段PDF工作已先存為`12b4ec2`，沒有回退功能或修改正式服務資料。

SDD見[架構規格](specs/2026-12-04-express-architecture.md)，工作清單見[執行計畫](../.Codex/plans/2026-12-04-express-architecture.md)。此文件只證明架構範圍，不代表PDF全部功能已完成。

## TDD與結果

| 驗證 | 結果 |
| --- | --- |
| 共用路由／context／Worker相依圖 | 新增測試先RED，共享分層後4項GREEN |
| Express app／真實HTTP | factory缺少時先RED；含後續邊界與安全回歸共10項GREEN |
| PDF上游取消 | 待回應與重新導向取消先RED；傳遞signal後2項GREEN |
| 外部元件CSS | style src合約先RED；分檔後GREEN |
| 完整單元／HTTP套件 | `npm test`：121/121通過 |
| 兩個執行方式的資料契約 | Worker及Node各1項瀏覽器API契約通過 |
| Express前端互動回歸 | 分類／日期GIF／半幅閱讀、導航、照片、PDF及三個地圖入口，13/13通過；GIS獨立API／PDF另3/3通過 |
| CSS畫面比較 | 桌機／手機14組前後畫面，像素差異為0；見[CSS證據](css-architecture-verification.md) |
| 前端建置 | `npm run build`通過；PDF閱讀器仍有既有大型chunk提示 |
| Worker打包 | `wrangler deploy --dry-run`通過，沒有發佈正式服務 |
| 開發指令實啟 | 開發啟動器同時啟動Vue及Express；首頁與health均HTTP 200，正常停止 |
| 套件檢查 | `npm audit`：0個已知弱點 |
| 差異格式 | `git diff --check`通過 |

Express測試涵蓋精確method／大小寫／結尾斜線／識別碼、CORS與OPTIONS先後、管理員及建立驗證、原始JSON位元組及路由／全域限制、偽造Host與forwarded header、隱藏檔／原始路徑穿越／symlink、分塊超限上傳、PDF Range／首段串流／斷線取消、正常輸入結束不中斷上游，以及關閉後資料持續保存。

尾端差分檢核修正absolute-form HTTP路徑正規化、只有超限Content-Length標頭時立即413，及單獨使用Express factory時預設安全PDF transport。GIS獨立比對原API的15個CRUD／媒體步驟、144個路由／method／CORS組合與8條rawHTTP路徑一致。兩個獨立代理複驗上述修正及16項Express／PDF取消／架構測試通過，架構範圍無未解P0/P1/P2。

## 獨立安全交叉檢核

2026-12-04，由非 Express 實作者逐一檢閱 Node app／Router／Request–Response adapter、關閉生命週期與共用 controllers／services，並對照架構整理前的 `12b4ec2` 行為。

獨立驗證使用暫存靜態目錄、固定假 DB／上游與隨機本機連接埠，不接正式資料。以 Node.js 24 執行 `tests/express-server.test.js`、`tests/pdf-abort.test.js`、`tests/api-architecture.test.js`，第一輪 14/14 通過；尾端相容性修正後再執行 Express／PDF 取消套件 11/11 通過。

另外以 `node:http` 傳送未經 Fetch 正規化的原始請求，確認：

- 八種點檔、原始／編碼路徑穿越及目錄符號連結請求均回 404，沒有回傳目錄外測試檔內容。
- API 大小寫、結尾斜線、錯誤百分比編碼、編碼識別碼及底線識別碼均保持 404 JSON，且不觸碰 DB；靜態錯誤百分比編碼保持 400。
- 分塊上傳超過 Node 全域 7,050,000 bytes 回 413；專案路由超過 24,000 bytes 回 400；非法 Origin 在 JSON 解析前回 403。
- PDF Range／206 與首段串流正常；客戶端取消會終止待回應上游及既有串流，正常請求輸入結束不會誤取消上游。
- Host／forwarded header 不影響固定 PUBLIC_URL，未預期錯誤不回傳私密錯誤文字或 stack。

最後複閱兩項尾端修正：absolute-form HTTP 請求保留 Express 所需的原始協定／主機前綴，但 Web Request 仍使用固定 canonical origin；宣告超限 Content-Length 在上傳前立即回 413，完整上傳與 chunked 限制仍保持一致。相關先失敗再修正的回歸測試已通過。

另外複驗 standalone Express factory 的安全 transport 預設：即使外部 env 明確帶入 `PUBLIC_FETCH: undefined`，仍使用 Node 的 DNS 固定安全 transport，保留測試網段拒絕與 SSRF 限制；獨立回歸測試通過，沒有退回未固定 DNS 的全域 fetch。

本輪未修改 Express owner 的 production 檔案；獨立原始 HTTP 實驗保留於 `.local/review-express.mjs`。本次架構安全檢核範圍沒有未解決 P0／P1／P2；不將此結論延伸為尚未完成的 PDF 功能驗收。

## 移交邊界

此分支保留PDF修正的進行中內容。`feedback-story.spec.js`的影像滑桿比較與捲動導覽，以及`terrain-integration.spec.js`的主畫面3D接線仍待完成；不能把架構通過等同完整PDF瀏覽器套件全綠。完整CI及正式發佈應等這些驗收與既有介面期望更新後再完成。

Express是Node部署選項的實際HTTP框架；原公開站仍使用Cloudflare Worker。本輪沒有變更正式站網域、資料來源、帳號或部署。
