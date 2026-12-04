# 先行架構整理：Vue／CSS／Express（SDD）

## 目標與範圍

使用者要求先將目前網站框架化，採前端＋獨立CSS＋Express後端。沿用目前事件地圖與移交專案，不修改另一個GeoPort/PostgreSQL系統。前一輪PDF功能保留在工作分支；這次先完成框架與相容性，之後才繼續尚未完成的影像比較、捲動導覽及3D整合。

不更換Vue3/Vite/Tailwind、不搬移資料庫或正式資料。Node.js實際以Express 5 Router與middleware承接HTTP，不只是更名；Cloudflare保留獨立Fetch入口，兩者共用同一組控制器、驗證與業務服務。

## 成功條件

- F01 前端UI在src/components、協調邏輯在src/composables、API呼叫在src/services；所有SFC樣式移到src/styles/components的外部CSS，保留scoped/global語意及既有外觀，不引入新的UI系統。
- F02 Node.js有可獨立測試的createExpressApp factory，實際使用Express Router註冊各API路由、共用middleware、靜態網站服務及JSON錯誤處理。createAtlasServer與現有啟動指令相容，正常關閉時釋放DB。
- F03 API拆成routes、controllers、services及middleware。controller負責HTTP輸入／回應與驗證，service負責DB/業務與交易；server/app.js僅保留小型Fetch dispatch。不維護兩套CRUD。
- F04 /api前綴、狀態碼、JSON格式、管理員與網站驗證、Origin/CORS、分頁、照片／GIF bytes、KML樣式／關聯及資料持久保存保持一致。舊合法客戶端仍可操作，無資料重建。
- F05 Express關閉X-Powered-By；未預期錯誤不外洩stack；body有上限，錯誤JSON受控；靜態路徑不可讀取環境檔／父目錄。PDF Range、串流與客戶端取消持續可用，PUBLIC_URL不能由Host/forwarded header偽造。
- F06 前端建置、既有核心單元/HTTP與兩個runtime契約測試通過；新增Express/架構與CSS分離測試先RED再GREEN。更新README、AGENTS、架構與部署／移交文件。
- F07 由子代理交叉審查Express與共用服務、安全與CSS；修正後複驗，架構範圍無未解決P0/P1/P2才視為完成。PDF尚未完成項目不宣稱完成。

## 實作結構

```text
src/components/               Vue元件（template/script，style src引用）
src/composables/              狀態與操作協調
src/services/                 前端API呼叫
src/styles/                   tokens/共用樣式/元件CSS
server/node.js                Node啟動與HTTP server生命週期
server/express-app.js         Express app factory、middleware與靜態檔
server/routes/api.js          共享路由manifest（path、pattern、method、handler）
server/routes/express.js      Express Router，註冊共享manifest的明確路由
server/controllers/           HTTP輸入與回應
server/services/              專案／事件／標註／媒體業務與參數化DB操作
server/middleware/            共用request context、CORS/auth/body/error
server/adapters/               Node Request/Response與Web Request/Response橋接
server/app.js                 Worker/Fetch薄入口
worker/index.js              Cloudflare入口，不import Express或Node內建模組
```

沿用JavaScript ESM與現有Prettier風格，不在這一輪額外改TypeScript或ORM。資料庫adapter與migration不因架構整理改動。

## 共用路由／context合約

`server/routes/api.js` export `apiRoutes`，每筆 `{method,path,pattern,paramNames,handler}`，path不含/api供Express mount；pattern含/api供Web Request匹配。`matchRoute(route, method, pathname)`回params或null，僅接受原先[a-zA-Z0-9-]{1,64}識別碼，保留大小寫、結尾斜線、HEAD等精確語意。

`server/middleware/context.js` export `createContext(request,env,params={})`，回 `{request,env,url,params,headers,json}`；`requestPolicy(context)`回拒絕/OPTIONS Response或null；`runController(context,handler)`捕捉已知與未知錯誤並回安全Response。Express與Worker皆使用這些共用規則，不能因框架預設行為放寬權限。

控制器皆是async `(context) => Response`；透過service呼叫共用DB與驗證，保持Fetch型控制器即可在Worker與Express共用。Express Router必須真的逐路由註冊，不以單一catch-all把舊monolith包起來。

## TDD與驗收命令

1. 保留目前PDF工作快照與原API baseline。
2. 先跑新增Express app/路由與錯誤／靜態檔／串流實際HTTP測試RED；先跑SFC外部CSS合約RED。
3. 拆控制器與業務服務、薄Fetch adapter，同時確保原核心單元/HTTP測試GREEN。
4. 實作Express app/Router與外部CSS，重跑RED套件直到GREEN。
5. Node／Worker實際CRUD/照片/驗證契約及前端build，桌機／手機截圖檢查CSS無回退。
6. 子代理交叉review→修正→再測，紀錄收斂結果。

Node24：`npm test`、`npm run test:e2e -- tests/browser/feedback-api.spec.js`、`ATLAS_API_RUNTIME=node npm run test:e2e -- tests/browser/feedback-api.spec.js`、`npm run build`、`npm audit`、`git diff --check`。PDF尚未完成的獨立RED（feedback-story及terrain-integration）保留且明示，不以刪測試營造全綠。

## 邊界與參考

永遠：先測試再改實作、參數化DB、保留既有功能與資料、metadata/金鑰不入Git。禁止：換資料來源、改管理員權限、擅自部署新付費主機、複製金鑰、刪除尚未通過的PDF驗收。

Express 5路由／錯誤規則：https://expressjs.com/en/guide/routing/ 、https://expressjs.com/en/guide/error-handling/ 。Vue外部style src：https://vuejs.org/api/sfc-spec.html 。版本以實際npm及lockfile為準。
