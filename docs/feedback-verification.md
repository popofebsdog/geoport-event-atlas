# PDF／WebGIS與時間軸修正驗收

最終更新：2026-12-07（臺灣時間）。本輪在新的私人事件地圖專案實作，依SDD先整理規格、TDD取得失敗行為，再由三位子代理互相檢核與修正。原GeoPort系統只作技術參考，未更動其工作樹、資料或權限。

## 12月7日追加需求

詳見[橫向履歷規格H01–H09](specs/2026-12-07-horizontal-history.md)。新增橫向時間軌、普通照片幻燈片、18px描述、保留使用者zoom的相機完成後閱讀，以及三階段連續調查歷程。地圖點選不再出現遮擋的選取popup，改以時間軌高光。

專案改為導覽／新增兩種明確模式，新增模式不會透過地圖點或歷程按鈕意外進閱讀；導覽隱藏資料管理。退出歷程留在同專案及目前分類／日期／視角。有未儲存表單、繪圖或儲存中禁止切換模式。權限、API、儲存與座標流程沿用。共用樣式先於App宣告layer順序，修復模式／分類／主要按鈕外觀失效。名稱checkbox改table左欄，時間軌加高不加寬、文字尺寸統一；捲動導覽依最新指示刪除，改以零相機移動、零API寫入的被動瀏覽測試確認。

手機照片44px按鈕被裁至4px的問題，先以真觸控捲動不可達取得RED，再改照片區可垂直捲動，驗證完整按鈕可tap切換；單張舞台與無橫向捲動條保留。照片的真觸控跨紀錄競態、Reader連續鍵盤焦點、半可見卡片按下時自動移位導致click遺失、3D隱藏Leaflet相機被resize同步打斷，皆由獨立可重現測試先RED再GREEN。Raster候選的底圖途中全禁更新會產生空白，已保留底圖原生必要取圖，官方昂貴疊圖才跳過飛行中間zoom；拖曳期間重用舊圖磚，放手後更新。

下方12月6日歷史數量與截圖僅代表當時版本；本輪最終數量與最新CI見[交付紀錄](DELIVERY.md)。

## 完成內容對照

| 規格 | 實際行為及主要證據 |
| --- | --- |
| R01 分類 | 事件／現調／模擬分析／研判四個檢視，另在上方提供「全部」合看；地圖與清單共用分類及篩選，舊現調不硬塞事件時序。all是前端檢視而非可儲存類別。all-records、feedback-reading/input、feedback-api與presentation測試。 |
| R02 名稱與指北針 | 預設點選不彈選取名稱窗，時間軌高光選取；hover與共點逐筆仍可讀，可開全部名稱；2D指北針。map-context、map-labels。 |
| R03 閱讀 | 桌機地圖與閱讀區各半，可展開；手機上下分區，兩區均在可視範圍內，展開後隱藏地圖，關閉回原焦點。feedback-reading、reader、pdf、photos。 |
| R04 HTTP | HTTP只提供原網站入口，HTTPS預覽與安全抓取規則保留；不抓取HTTP或放入HTTPS iframe。feedback-input/API與media安全測試。 |
| R05 日期 | 日期／時間分欄，可只有日期或無日期，臺灣日界線、顯示及編輯往返正確。feedback-input、presentation與API。 |
| R06 GIF | 獨立入口，保留動畫原bytes、總媒體數與大小驗證。GIF單元與實際HTTP／瀏覽器往返。 |
| R07 官方圖資 | GSMMA地質／斷層／位態與傾角／不連續面，地質雲獨立D303劈理（葉理）與NLSC等高線；官方視窗50K圖例、來源、比例尺、載入／失敗／重試（介面只保留checkbox，不顯示不透明度slider）。劈理官方未提供比例尺，原始Direct／Angle不推定方向語義；大曼空狀態與有資料視窗真點均驗證。geology-api、cleavage、map-context、external-layers及[來源實測](geology-source.md)。 |
| R08 標註編輯 | 點線面名稱、說明、樣式、關聯可改；KML／KMZ支援本地樣式往返，重載保留，更新不改幾何。annotation-styles、feedback-api、KML單元。 |
| R09 可見性 | 獨立標註開關、跟隨選取、共同標註與單筆隱藏；只改目前瀏覽狀態。annotation-styles及map-context。 |
| R10 縮放 | 連續級距、實際比例尺；視窗／路由切換不跑已移除地圖回呼。map-context、navigation、tour。 |
| R11 照片比較 | 閱讀區提供專案照片共同畫布、滑桿、手動右圖平移／縮放與復原、錯圖重試；明示只作視覺比對。image-comparison、feedback-story。正射TIFF的地圖滑軌是下述暫緩範圍，不以照片功能代替。 |
| R12 捲動 | 依12月7日最新指示刪除捲動導覽與監聽服務；手動橫向瀏覽不選取、不移地圖、不寫API。詳細閱讀以右側歷程入口與明確日期／上一筆／下一筆控制。feedback-story及workspace-ux零相機／零寫入檢核。 |
| R13 真3D | MapLibre實際DEM地形，事件與標註地理定位、同相機往返、基本／衛星、來源限制、失敗／不支援可回2D。terrain與主App整合測試，另真網路來源檢查。 |
| F01–F07 架構 | Vue／CSS外部分檔，Node Express實際Router，共用controllers／services／middleware，Worker相容，未重建資料。見[架構驗收](express-architecture-verification.md)。 |
| U01–U04 介面 | 持續可見篩選摘要、選取文字、直接顯示專案三個管理按鈕、鍵盤焦點、空狀態、亮暗偏好及390px可達性。圖層內標註／地質資料兩頁籤，事件改由上方四類篩選，標註與地質主要開關用固定左欄table；長圖例置詳細資訊，不推走其餘開關。移除重複header與導覽文字、總覽建立提示改名並避開指北針。workspace-ux、layer-panel、project-actions、reader及實際截圖。 |

## 12月6日及之前的子代理檢核歷史

後端／影像、標註／介面、GIS三個視角交叉檢閱彼此程式與實際HTTP／畫面。已針對下列可重現缺口取得RED、修復與獨立GREEN：Express absolute-form及超限宣告長度、安全transport預設、PDF取消、GIF控制區塊、舊close事件清空新標註表單、長清單摘要／清除焦點、手機閱讀CSS優先序、3D底圖來源競態、popover／copyright遮擋控制、照片比較切圖與舊錯誤狀態。

使用者後續真實操作又找到並完成獨立RED／GREEN：Vue覆寫Leaflet類別造成3D回2D圖磚寬度0；fieldset匿名內容盒造成地質頁無法捲動；D303官方Note五種寫法造成合法劈理被拒；官方圖例文字換行誤當br分段、同code不同地層年代去重遺失及前端重複key；新增全部後手機分類誤換兩列。全部檢視的新增與編輯另由獨立代理攔截API body確認不傳all，重載仍一致。

最新回饋已完成三位子代理的獨立交叉檢核，沒有未解P0／P1／P2。四類扁平篩選維持不變，導覽分事件歷程／調查歷程；空調查分類也保持歷程鎖定，地圖點選入口共用集合守門，明確退出才跨流程。另修復調查分類鍵盤焦點被閱讀區搶走、退出後All失焦及390px瀏覽區超出視窗；新增與同類／跨類編輯保存亦有獨立檢核。

縮放修正保留原生動畫與比例尺，先留舊層直到新圖磚可畫；真按鈕與滾輪每120ms六次輸入均接受，空白取樣由2／44到0／54。切換專案遇CSS zoom的相機競態另有RED／GREEN。劈理標記採穩定ID重用，避免每次視窗變更全部清除；過期請求不覆蓋新結果。GIF舊錯誤回呼不能汙染新紀錄，獨立測試重現後修復。

CI發現5秒斷言早於有效慢啟動／慢儲存，新增6秒真worker與PUT控制回歸取得RED／GREEN；另以RED驗出3D輔助紀錄按鈕固定白底造成暗色對比不足，兩處背景改用surface token，淺／深色皆符合4.5；其餘修正限測試同步與有界失敗診斷，來源15秒限制、實際成功／錯誤與持久化斷言不變。

長3D驗收已依分類、手機閱讀、底圖／可見性、返回2D、來源重試及專案切換拆為獨立context，保留所有原斷言及截圖，真idle／paint同步後再進下一動作；setup相機繪圖與指北針點擊期限分開。Node／Worker完整144案例各140通過、4項既有live略過。

完整套件結果與GitHub CI見[交付紀錄](DELIVERY.md)，人工操作見[PDF逐頁驗收表](pdf-page-review-2026-12-04.md)。真外部DEM以AWS公開服務與實際衛星影像驗證；自動CI使用確定性圖磚fixture，live case獨立執行，不宣稱每次CI都證明第三方可用。最新IAB與實際Chrome皆顯示真3D；回2D後可見有效圖磚。

## 實際資料前後圖

以下使用原公開站唯讀資料快照「台七乙線－大曼」及實際衛星圖磚鏡射於本機畫面，未寫入正式API，不以測試fixture補畫面。前圖為Express架構里程碑b4614c8，後圖為本輪介面修正中的歷史階段；最終四類篩選／兩種歷程畫面見逐頁表；測試中的fixture截圖與這組真資料圖分開。這些截圖不是宣稱新私人專案已複製正式資料庫。

| 桌機修改前 | 桌機修改後 |
| --- | --- |
| ![修改前](images/workspace-before-desktop-light.png) | ![修改後](images/workspace-after-desktop-light.png) |

| 手機修改前 | 手機修改後／暗色 |
| --- | --- |
| ![手機修改前](images/workspace-before-mobile-light.png) | ![手機暗色](images/workspace-after-mobile-dark.png) |

另有[桌機暗色](images/workspace-after-desktop-dark.png)及[手機亮色](images/workspace-after-mobile-light.png)。實際圖表明來源、選取與比例尺，地圖／照片未套反色濾鏡。

## 明確暫緩與限制

使用者最後指示先不做TIFF上傳。沒有新增TIFF上傳API、R2、影像處理主機或正射圖資比較renderer；兩類正射滑軌需求與測試提案保留於[暫緩紀錄](deferred/map-comparison/README.md)。不以CORONA、歷史地形或普通照片冒充使用者正射影像。

Cloudflare帳戶目前未啟用R2（唯讀查核回10042）；沒有更改帳戶方案或新增費用。TIFF本機部分基準與局限見[可行性](orthophoto-feasibility.md)。Express為Node部署選項；Cloudflare入口仍為Worker，不能把程式重構稱成已將公開站搬到Express主機。

Dockerfile已保留，但本輪未建置Docker映像。PDF與3D為按需載入，建置仍提示其中的程式包較大。第三方地圖／DEM／地質服務可能失效，介面保留回復與重試。
