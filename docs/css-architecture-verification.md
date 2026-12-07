# 元件 CSS 分層驗證

驗證日期：2026-12-04。對應 [架構規格](specs/2026-12-04-express-architecture.md) F01、F06、F07。

本次只將 Vue SFC 的樣式內容搬到外部 CSS，沒有修改元件 script、template、設計值或互動。其他原本沒有 style block 的元件沒有新增空白樣式檔；共用 tokens、foundation、workspace、reader 等檔案保持原位置。

## 分檔與作用域

| 元件 | 外部樣式 | 保留作用域 |
| --- | --- | --- |
| `src/components/AnnotationStyleEditor.vue` | `src/styles/components/annotation-style-editor.css` | scoped |
| `src/components/EventTour.vue` | `src/styles/components/event-tour.css` | scoped |
| `src/components/MapAnnotations.vue` | `src/styles/components/map-annotations.css` | global |
| `src/components/PdfPreview.vue` | `src/styles/components/pdf-preview.css` | global |
| `src/components/TerrainView.vue` | `src/styles/components/terrain-view.css` | scoped |

各元件透過 Vue 原生 `<style src="…">` 引用；原有 scoped 樣式仍由 Vue 編譯，包括 TerrainView 的 `:deep()` 規則。五段原始 CSS 都沒有相對 `url()` 資源，無需改寫資源位置。沒有在共用樣式入口重複匯入這些檔案。

## TDD 與內容完整性

新增 `tests/css-architecture.test.js`，檢查元件 style 全部使用外部 CSS、檔案存在且不為空、路徑位於元件樣式目錄、不重複引用，以及五個既有元件的 scoped/global 語意。

- RED：以 Node.js 24 執行 `node --test tests/css-architecture.test.js`，確認因 `AnnotationStyleEditor.vue must use an external CSS style src` 失敗；當時尚未改動任何 production style block。
- GREEN：搬移後，同一測試 1/1 通過。
- 抽取前後逐一比較所有元件的 script、script setup、template SHA-256，全部一致。
- 五個外部 CSS 檔案的原文 SHA-256，與原 SFC style 內容全部一致；不僅是格式化後或壓縮後等值。
- `npm run build` 通過；既有 PDF bundle 大小提示仍在，未因本次分檔增加新的依賴。
- `git diff --check` 對本次 CSS 與測試變更通過。

抽取前原文與雜湊存於 `.local/css-qa/original-styles.json`。這是本機驗證資料，不包含帳密或正式資料。

## 桌機與手機畫面對照

以獨立前端開發服務執行，所有 API 使用固定假資料攔截；沒有啟動或連接資料庫、沒有借用其他工作者的服務。時間固定、尊重減少動態偏好，PDF 使用既有測試 fixture；3D 採真實 TerrainView 元件的 WebGL 不支援狀態，不宣稱已完成 3D 功能整合。

兩種視窗為 1280×900 與 390×900。每種尺寸各保存七個頁面狀態的抽取前後截圖，共 14 組，以 RGB 像素逐點比較：

| 頁面狀態 | 1280px 差異像素 | 390px 差異像素 |
| --- | ---: | ---: |
| 地圖圖層控制 | 0 | 0 |
| 標註管理 | 0 | 0 |
| 標註樣式表單 | 0 | 0 |
| 紀錄編輯表單 | 0 | 0 |
| PDF 閱讀頁面 | 0 | 0 |
| 事件時間導覽 | 0 | 0 |
| 3D 不支援狀態 | 0 | 0 |

另已目視檢查桌機 PDF 閱讀、導覽、地圖控制，以及手機表單、標註與 3D 狀態；未見本次 CSS 分檔造成的外觀差異。QA 過程無瀏覽器 pageerror。

本機證據位置：

- `.local/css-qa/before/`：抽取前截圖。
- `.local/css-qa/after/`：抽取後截圖。
- `.local/css-qa/{before,after}/verified.json`：視窗、狀態與錯誤摘要。
- `.local/css-qa.mjs`：使用 API mock 的畫面驗證腳本。

這些本機證據不需要加入版本控制。CSS 架構合約測試隨程式保留。

## 驗證邊界

本紀錄證明 CSS 搬移保持原文、作用域與已檢查畫面；不代替 Express 安全、雙 runtime API 或尚未完成的 PDF 功能驗收。架構整體是否收斂，仍需完成獨立交叉檢核。
