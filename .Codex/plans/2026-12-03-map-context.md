# R02 / R07 / R10 地圖操作與官方地質圖例

依據：`docs/specs/2026-12-03-feedback.md`。Root 已指定實作範圍與合作介面；不修改 App、workspace、共用 records 或 API router。

## 成功條件
- [x] 事件名稱預設只常駐焦點，hover 可讀名稱，同位置 popup 可逐筆選取，全部名稱可明確開啟。
- [x] 四類紀錄用顏色與形狀共同辨識；2D 指北針、fractional wheel/button zoom 與可變寬比例尺可操作且可清理。
- [x] 官方斷層、位態／傾角、不連續面與 2010–2015 等高線可獨立開關，不誤稱獨立劈理圖層。
- [x] 固定官方圖例 API 驗證與裁切範圍、轉 EPSG:3826、拒絕轉址、限制 10 秒及 512 KiB，僅解析 50K 表格並回乾淨 JSON。
- [x] 圖例按 moveend debounce 更新；空值／錯誤／重試／舊請求與卸載均有保護。
- [x] MapLayers 保留底圖／圖層／建立標註三工具，提供全部名稱、跟隨紀錄及逐筆標註可見性事件。

## 步驟
- [x] 閱讀規格、確認分工、查證官方服務與動態圖例真實輸出。
- [x] 先寫 geology 單元與純地圖／元件瀏覽器 RED 測試，記錄失敗原因。
- [x] 完成 server/geology.js 與 backend agent 接線合約，單元 GREEN。
- [x] 完成外部圖層、圖例狀態及 Vue 圖例元件，驗證資料與版面。
- [x] 完成 map focus/group popup、四類 marker、指北針／zoom／scale 與清理，瀏覽器 GREEN。
- [x] 整合 MapLayers 控制與 Root refs/事件；更新來源文件，交叉檢查與結果回報。

## 互動與視覺方向
沿用現有白灰／藍色 token 與 44px 觸控控制，資料圖層與底圖分開。參考官方地質雲按視窗列圖例、Leaflet 的 zoomSnap/scale，以及 Mapbox 導航羅盤的簡潔控制；圖例是有來源、空狀態與重試的小型資料列表，不增加裝飾性區塊。

來源：
- https://www.geologycloud.tw/map/zh-tw
- https://leafletjs.com/reference-1.9.4.html
- https://docs.mapbox.com/mapbox-gl-js/example/navigation/
- https://developers.arcgis.com/javascript/latest/api-reference/esri-widgets-Legend.html

## 驗證紀錄
RED → GREEN：
- `tests/geology.test.js` 最先執行時缺少 server/geology.js，ERR_MODULE_NOT_FOUND；實作後8項通過。與 backend agent 接的3項路由測試合計11項GREEN。
- `tests/browser/map-context.spec.js` 先確認舊地圖常駐4個名稱而非1個，且沒有類別形狀。實作後4項GREEN：focused/hover/shared popup/all names、marker shapes/compass/fractional zoom/scale width/flyTo途中destroy、390px逐筆標註/跟隨/2D3D控制、legend late reply/empty/error/retry/detach。
- 測試harness使用Vite轉換後同一Vue module URL，避免兩份Vue實例造成假性不更新；頁面使用UTF-8及實際styles/index.css。
- 真實官方圖例經 server/geology 投影四角後成功回木山層1180、巴陵層1170。成對構造WMS亦實際回PNG，較大範圍逾時限制記在docs/geology-source.md。
- Node24 geology unit/API 11項GREEN；pure Chromium 4項GREEN；git diff --check通過。整套雙runtime由Root整合驗收。Node24：`npx -p node@24 node --test tests/geology.test.js`。純地圖測試使用獨立前端測試頁，不啟停 Root 的 8787/5174 或 annotation_ui 的 8788/5175。
