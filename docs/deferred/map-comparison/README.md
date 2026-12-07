# 暫緩：正射影像／底圖圖資比較提案

2026-12-04，使用者明確指示「先不做上傳 tif 功能」。本輪因此不新增 TIFF 上傳、影像處理，或依賴專案正射影像來源的 MapComparison production 實作。待未來確認合法且可用的圖磚來源與儲存／處理方式後，才重新決定範圍。

此目錄保留縮減範圍前的測試提案與失敗證據，**沒有實作、沒有通過，不能列為已完成能力**。這些檔案因使用者暫緩而移出 active tests；不是刪除失敗測試或宣稱功能已通過。現有照片比較、時間軸／主題 UX 及標註回歸測試仍保留在 active tests。

## 保留內容

| 檔案 | 原位置／用途 |
| --- | --- |
| `map-comparison.test.js` | 原 `tests/map-comparison.test.js`；4項純函式契約提案 |
| `map-comparison.spec.js` | 原 `tests/browser/map-comparison.spec.js`；5項瀏覽器契約與內嵌真 Leaflet harness 提案 |
| `playwright.proposal.config.mjs` | 原本機 `.local/playwright-map-comparison.config.mjs`；獨立前端 harness 設定快照 |
| `red-evidence.md` | 已實際執行的 RED 結果及尚未執行範圍 |

這些檔案不在 `npm test` 的 `tests/*.test.js` 或 Playwright 的 `tests/browser` 目錄中，不會加入本輪回歸套件。檔案內的匯入路徑與設定保留原始提案，不能直接在此目錄當成已可執行的功能測試。

## 原測試設計

純函式4項：同一視窗的0／50／100%裁切；Leaflet平移後的螢幕至圖層座標轉換；分隔位置邊界；兩種用途的正射／參考來源分類。

瀏覽器5項：單一Leaflet相機下的pan／zoom／resize同步裁切；沒有專案正射影像時提供上傳下一步且不載入替代假圖；左右圖磚失敗與獨立重試；超出範圍及退出清理／重用空pane；WMS宣告CRS與請求參數。

瀏覽器影像僅為攔截 `comparison.invalid` 請求及既有測試 PNG 的抽象 fixture，從未放入可信來源 catalog 或真實使用者介面。沒有使用 CORONA 代替使用者的正射影像，也沒有建立任意 URL 代理。

## 未來恢復條件

先確認來源、兩用途的產品範圍、TileJSON metadata合約與部署限制，再更新SDD。經使用者授權後，將提案恢復至原測試位置、恢復獨立前端設定並重新確認RED，再寫最小production實作、取得GREEN、進行真實來源及子代理交叉檢核。不要僅因提案存在而自動開工。

## 已確認但尚未開工的 TIFF 條件

使用者指定的主應用是**在新的事件地圖專案獨立上傳正射 TIFF，比較兩期正射影像，或與底圖／官方圖資對照**；不是以 CORONA 示範取代專案影像，也不是把一般照片比較當成此次主要應用。不更動另一個既有 GeoPort 系統。

未來若恢復，必須先確認影像的地理參考、CRS、覆蓋、日期中繼資料與可用圖磚／TileJSON；不能從檔名猜年代，或讓尚未完成處理的檔案出現在可比較來源中。比較維持同一Leaflet相機與兩側裁切，不新增可能失同步的第二張地圖；沒有真實正射來源時應提供下一步，不能畫替代假圖。

使用者隨後明確暫緩「上傳 tif」功能，因此上述只是保留需求，**本輪沒有實作上傳API、儲存、處理服務、TileJSON來源或MapComparison renderer**。Cloudflare免費額度與TIFF儲存／處理成本仍需另行評估；沒有預設R2、Workers或其他平台能免費承擔任意檔案與處理量。未經新的授權與來源／部署決策，不恢復這些提案。
