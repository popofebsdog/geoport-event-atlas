# 提案階段 RED 證據

執行日期：2026-12-04。環境：Node.js 24；獨立前端服務與攔截圖磚 fixture，沒有連線正式資料庫。

## 純函式

當時命令：`node --test tests/map-comparison.test.js`。

實際結果：4項失敗、0項通過。預期失敗原因為 renderer 純函式尚不存在，斷言收到 `undefined` 而非 `function`；測試使用動態匯入捕捉缺檔，並以明確功能斷言失敗，沒有將 import error 當成驗收結果。

```text
✖ map comparison splits a shared viewport exactly at zero, half and full width
✖ map comparison converts every screen corner to moving Leaflet layer coordinates
✖ map comparison clamps a divider without inventing a second camera
✖ the two comparison purposes require real orthophoto sources and never substitute catalog imagery

Expected: 'function'
Received: 'undefined'
Tests: 4; pass: 0; fail: 4
```

## 瀏覽器

提案共5項瀏覽器測試；其中僅第一項實際執行過功能缺少的RED，其他4項尚未單獨執行，不能宣稱它們已經通過或已完成驗證。

當時命令：`node node_modules/@playwright/test/cli.js test --config=.local/playwright-map-comparison.config.mjs --grep "one Leaflet camera"`。

最終RED證據：使用 `Accept: application/javascript` 先探測 Vue 元件，避免被開發服務的 SPA HTML fallback 誤認為成功。因 `src/components/MapComparison.vue` 尚未實作，收到404，明確斷言失敗：

```text
✘ orthophoto comparison uses one Leaflet camera and screen-stable clipping through pan, zoom and resize

the map comparison renderer exists before exercising its behavior
Expected: 200
Received: 404
Tests: 1; pass: 0; fail: 1
```

尚未建立 MapComparison.vue、useMapComparison.js、裁切 helper 或相關production CSS；沒有取得任何GREEN。原本機失敗截圖／上下文位於 `.local/map-comparison-results/`，僅作開發證據，不是使用者資料或可交付成果。
