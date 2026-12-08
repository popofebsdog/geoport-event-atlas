# 本機三步精靈與匯入分流驗收

> 歷史範圍：以下「只限本機／未發布」描述當時的開發與驗收。2026-12-08使用者已另行授權推送GitHub及正式站；後續發布以[公開服務與Release驗證附件](cloud-release.md)為準，不將本機測試當成正式驗證。

本機分支`codex/local-media-flows`，基於已公開的`4560205364c0d16c1660615992717030c71f2abc`。此批程式、0007 migration與測試只留本機，未commit、push、合併遠端main、部署或套用遠端migration。自動化驗證於2026-12-07完成，2026-12-08接續完成最新原生Chrome編輯及手機畫面驗收。

## 完成行為

| 步驟 | 欄位與行為 |
| --- | --- |
| 1 基本內容 | 標題、主類型（原四類）、主敘述；標題全空或只有空白不能前進 |
| 2 時間與地點 | 選填日期／時間、WGS84或原TWD97轉換、座標與資料來源；單填時間或半組座標會阻擋，全空座標可沿用專案 |
| 3 匯入內容 | 網址／照片&GIF／停用的TIF；網址不顯示補述；照片與GIF有共用補充說明；管理驗證後才保存 |

每次只呈現目前一步，可返回且保留文字、座標與附件。前兩步Enter只走驗證，不提早發出寫入；新建／編輯從第一步開始，取消重開不帶舊草稿。紀錄表單沒有所屬專案選單，仍綁目前專案。地區專案表單維持原單頁流程。

照片以幻燈片呈現，GIF獨立顯示；一般照片不再從Reader進滑軌。原ImageComparison元件保留為獨立成果與測試，不冒充地理影像比較。TIF沒有上傳、解碼、顯示入口或新影像服務。

補述存為`events.media_description`，與主敘述分開；舊資料預設空字串，舊client省略更新保留資料庫寫入當下的值，明確空字串清除，null／非文字／超過5000字拒絕。照片ID、可信MIME及bytes保持，GIF不重編碼。Reader以跳脫的純文字及換行呈現補述，零附件或舊網址紀錄已有的補述仍可讀。

## 驗證結果

| 驗證 | 結果 | 本機證據 |
| --- | --- | --- |
| SDD／TDD | 欄位、順序、精靈及邊界先RED再GREEN | 規格`docs/specs/2026-12-07-local-media-flows.md`；`.local/local-media-wizard-red.log`、`local-media-wizard-edge-red.log` |
| 單元與API契約 | 150項通過；包含Node HTTP／Worker Fetch及舊schema升級 | `.local/local-media-concurrency-unit-green.log` |
| 相關瀏覽器回歸 | Node／Worker各90項通過 | `.local/local-media-regression-{node,worker}.log` |
| 最後修正後定向複驗 | Node／Worker各36項通過，含新8項及真媒體流程 | `.local/local-media-postfix-{node,worker}.log` |
| 真檔案保存 | 兩runtime各2項；PNG縮圖JPEG與送出bytes相符、GIF原始bytes相同、ID／MIME／重載／編輯／匯出正確 | `tests/browser/local-media-roundtrip.spec.js` |
| 獨立後端複驗 | 9項通過；省略欄位不覆寫並行保存的新補述 | `.local/media-description-independent-final.log` |
| 獨立精靈複驗 | 10項通過；兩個P2已關閉，無未解P1／P2 | `.local/wizard-independent-final-green.log` |
| 獨立照片比較成果 | 元件5項加故事3項通過；GIF／未知／TIFF props排除 | `.local/local-comparison-story-green.log` |
| 最終建置 | 通過4.36秒；仍有既有大chunk提示 | `.local/local-media-final-build.log` |

以上定向、新增及完整回歸數量有重疊，不加總為獨立案例數；未因此新增skip或放寬原核心斷言。

交叉review關閉三個問題：省略補述的並行PUT覆寫較新值；空白標題提早前進；定位預覽離開步驟後仍保留舊地圖。最後一項以實際remove、舊map-pane移除、返回無假空白預覽、原座標保留及重新定位真marker驗證，不以Leaflet保留的CSS class誤判。

## 原生瀏覽器與限制

原生Chrome在`localhost:5206`、獨立本機API8866及`.local/media-flow-qa.sqlite`操作，沒有使用原開發資料庫或正式資料。已確認：逐步檢查、返回保留、最後保存純網址（補述為空）、重載、編輯照片紀錄、補述再次保存、既有附件ID／MIME／bytes不變，以及新增下一筆回到空白第一步。390×844 CSS手機畫面沒有橫向溢出，亮暗與照片／GIF閱讀已檢查，暫時viewport設定已重設。

原生Chrome的檔案選擇受現有擴充套件未開放file URL權限阻擋，沒有修改擴充權限，**不宣稱原生選檔完成**。檔案匯入功能由上述真Node／Worker自動化瀏覽器file input測試；原生Reader的附件則明確以獨立本機API放入測試檔案後重載。補述建立／編輯保存由原生表單實際操作。

證據保存在忽略的`.local/media-flow-browser-qa/`：`wizard-final-step1.jpg`、`wizard-final-step3.jpg`、`wizard-final-mobile.jpg`、`reader-light.jpg`、`reader-mobile-dark.jpg`、`fixture-proof.json`及`final-verification.json`。皆為標示驗收的獨立測試資料，未放到正式站。先前自動測試改寫的歷史QA圖已恢復原Git blob，新圖僅保存在本機證據目錄。

### 後續照片／GIF實際選檔驗收（2026-12-08）

使用者另要求照片與GIF新增／編輯也實際操作。Chrome選檔仍受原擴充權限限制，沒有更動權限；改以可連到同一本機網站的內建瀏覽器，透過真正的file chooser加入測試檔案，**沒有以API預先放入附件取代上傳**。

- 新增照片一張與GIF一個、填補述，返回第一步再前進：兩個預覽來源指紋及補述完全相同；保存後重載、重新編輯確認都在。
- 編輯時再實際追加一張照片及一個GIF、更新補述，返回第一步再前進：四項預覽均已載入、來源指紋與文字保留；保存並重載後，兩張照片、兩個GIF及新補述皆可見。
- 本機API只用於保存後的唯讀核對：原兩個附件ID與SHA256不變，新檔內容與選檔後草稿一致；兩個GIF都與原111 bytes測試檔完全相同，解碼各為兩幀。

驗收紀錄為「照片與GIF精靈實測 1208（已編輯）」，保留在獨立本機測試專案供查看。證據在`.local/media-manual-1208/`，包括`create-draft.json`、`create-saved.json`、`edit-draft.json`、`edit-reloaded-assets.json`、`result.json`、`create-returned.jpg`、`edit-returned.jpg`及`edit-reloaded-with-notes.jpg`。內建瀏覽器保留重載後的編輯畫面；Chrome未保存的空附件草稿已取消。此補驗未改產品程式，沒有commit、push、部署或遠端資料庫操作。

## 接續使用

本機預覽為`http://localhost:5206`，測試專案「本機媒體匯入驗收」。服務啟動時可直接操作；本機畫面目前保留空白精靈第一步。該預覽暫時停用熱更新以避免文件／測試改動重載表單，程式更新後須重新整理。

主要修改：`src/components/RecordEditor.vue`、`src/styles/components/record-editor.css`、`src/composables/useAtlasWorkspace.js`、`src/components/EventReader.vue`與其CSS；後端為`migrations/0007_media_description.sql`、`server/validation.js`、`server/controllers/events.js`、`server/services/events.js`。測試與表單helper按真步驟更新，既有日期、座標、權限與媒體檢查保留。

公開網站仍為先前已上線的4560205，相關[公開移交R2](https://github.com/popofebsdog/geoport-event-atlas/releases/tag/handoff-2026-12-07-r2)只封包該commit。後續若要發布此本機版本，必須先另外授權，再處理0007遠端migration、CI、版本與部署；這份驗收文件不表示已發布。
