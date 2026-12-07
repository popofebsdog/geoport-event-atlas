# PDF逐頁瀏覽器驗收表

最終驗收：2026-12-07（臺灣時間；檔名保留初次驗收日期）。依《網站問題1203.pdf》12頁核對，並套用聊天室後續決定；PDF是改善意見，功能範圍以使用者決定為準。

人工操作使用真正瀏覽器、Express與獨立本機QA資料庫；寫入僅在「PDF逐頁驗收（獨立本機測試）」等驗收專案。原公開站只有唯讀檢查。地質與DEM另接真實官方／公開來源，測試紀錄只驗操作，不代表正式資料。最新畫面為左地圖、右資訊，手機地圖在前。

| PDF頁 | 問題與實際驗收 | 結果 |
| --- | --- | --- |
| 1 | 封面與案例名稱，沒有功能問題。 | 不適用 |
| 2 | 四類資料分開；現調／模擬／研判可無時間，圖示與關聯標註能辨別；All可合看。 | 已解決 |
| 3 | 四類圖示直接整合上方篩選，保留分類數量；無獨立冗餘legend。[最新桌機](images/pdf-browser-qa/final-desktop-light.jpg) | 已解決 |
| 4 | 2D／3D都有指北針，3D可回正北；點選不再彈名稱窗，改由橫向時間軌高光；hover、主動開全部名稱及共點各筆保留。 | 已解決 |
| 5 | 桌機左地圖右資訊，時間軌在地圖下方；手機地圖在前、Reader在後，pending時先保留閱讀區空間再移動相機，展開／回復可用。12月6日舊幾何數值已由橫向時間軌版型取代。 | 已解決 |
| 6 | HTTP來源可新增／編輯／重開，提供原網站連結、不建立HTTP內嵌iframe；不保證外部網站持續可用。 | 已解決 |
| 7 | 日期、時間皆可選填，只有日期不補時分；實際上傳GIF並分區顯示，照片比較不含GIF或未知媒體；原bytes另由測試確認。[調查與GIF](images/pdf-browser-qa/final-investigation-history.jpg) | 已解決 |
| 8 | 官方地質／斷層／位態／不連續面／獨立D303劈理／等高線，六checkbox固定表格左欄；真WMS曾載入60／60圖磚，真劈理視窗15點；圖例依視窗，來源／比例尺／空資料／錯誤重試仍在。[真劈理](images/pdf-browser-qa/final-official-cleavage.jpg) | 已解決；覆蓋依官方來源 |
| 9 | KML三筆實際匯入、樣式與名稱／關聯可改，重載保留；單筆checkbox可切，跟隨紀錄與共同標註正確，清單不顯示多餘點／線／面型態。[表格開關](images/pdf-browser-qa/final-annotation-table.jpg) | 已解決 |
| 10 | 縮放按鈕每次四分之一級；總覽滾輪採[較細的連續幅度](overview-wheel-verification-2026-12-07.md)，保留真實比例尺（max110px）。平移放手後才更新圖磚；底圖保留必要途中載入避免空白，官方疊圖略過中間zoom；沿用地圖與marker。初次歷程zoom16.5（依12月7日再次拉近要求調整），此後保留使用者zoom，同座標不重飛；共點／近點不同筆有上下文過渡，相機真正抵達才提交閱讀內容；調查返回後雙入口保留。[導覽與返回驗收](guide-entry-verification-2026-12-07.md)。[近景與網頁驗收](guide-and-embed-verification-2026-12-07.md) | 已解決 |
| 11 | 加高且卡片等寬的橫向時間軌無原生捲動條，分段按鈕／鍵盤／觸控可用；捲動導覽依最新決定移除，手動捲動不選取或移動地圖。一般照片單張幻燈片，另可作視覺滑桿比較與手動對齊。正射TIFF的兩期／底圖地理滑軌只完成架構，依最新決定不得上傳或顯示，照片不冒充正射比較。[架構](imagery-architecture.md) | 部分完成：正射功能暫緩 |
| 12 | 真DEM＋衛星3D在IAB及實際Chrome均顯示；N指北針可回正北。修復回2D Leaflet類別被覆寫的黑幕，最新返回後12張有效圖磚、3D canvas已移除。[3D](images/pdf-browser-qa/final-real-terrain.jpg)／[回2D](images/pdf-browser-qa/final-return-2d.jpg) | 已解決 |

## 12月7日最新畫面

真正瀏覽器本機QA操作：[導覽入口／表格／加高時間軸](images/horizontal-history-qa/final-guide-desktop-light.jpg)、[新增模式](images/horizontal-history-qa/final-edit-desktop-light.jpg)、[照片幻燈片](images/horizontal-history-qa/final-history-desktop-light.jpg)、[深色導覽](images/horizontal-history-qa/final-guide-tablet-dark.jpg)、[真DEM與128px時間軸](images/horizontal-history-qa/final-terrain-desktop-dark.jpg)、[返回2D仍可閱讀](images/horizontal-history-qa/final-return-2d-dark.jpg)。桌機1280×720，深色窄畫面790×1031；手機390×844另以真Chromium操作回歸，不將790px截圖標成手機。另有[手機照片控制列](images/horizontal-history-qa/final-mobile-photo-controls.png)：自動Chromium測試圖片與攔截底圖的fixture畫面，已捲到完整44px按鈕並實際tap，非真官方圖磚／正式資料；小閱讀區也可展開閱讀。

時間卡第一次點擊失效的[修正前](images/horizontal-history-qa/before-pointer-selection.jpg)／[修正後](images/horizontal-history-qa/after-pointer-selection.jpg)是H08階段證據；後圖在H10加高前，最新版型以上方圖為準。

## 後續操作回饋

| 項目 | 最新驗收結果 |
| --- | --- |
| 圖層入口與開關 | 底圖／圖層／建立標註分開；圖層只含標註、地質兩頁籤，不放事件；開關用table，長圖例不擋其它checkbox，沒有樣式slider。 |
| 四類篩選與兩種歷程 | 瀏覽維持All＋四類扁平按鈕。事件歷程閱讀6筆事件且上方只有事件；調查歷程上方只有現調／模擬／研判，三類切換內容正確；跨歷程須退出。關閉Reader／返回導覽留在同專案，保留分類、日期與相機。空調查分類也保留歷程。[事件](images/pdf-browser-qa/final-event-history.jpg)／[調查](images/pdf-browser-qa/final-investigation-history.jpg) |
| 唯讀履歷 | 瀏覽的橫向履歷卡片不定位、不開Reader；歷程內日期／標題可跳轉並高光。名稱勾選框使用左欄table，文字尺寸整理為一致層級；入口在右側資訊區，調查依現調→模擬→研判連續閱讀，詳細內容逐筆維持同一地圖／資訊框架。 |
| 導覽／新增模式 | 預設導覽，右側提供事件／調查歷程；新增模式顯示CRUD與建立標註、不顯示歷程入口。新增時點地圖紀錄只高光，表單／繪圖／儲存中鎖模式，取消後可切。只有「所有專案」離開專案。 |
| 專案及頁首 | 新增模式下匯出、編輯、刪除直接顯示；取消前端事件類型，保留資料分類。標題統一「GeoPORT 調查報告記事」，移除冗餘header／麵包屑。 |
| 地區專案 | 地圖在左，台灣初始取景加大，返回／重新同步保留相機；「點擊地圖建立專案」不擋指北針。[首頁](images/pdf-browser-qa/final-overview.jpg) |
| 手機及鍵盤 | 390×844版面在視窗內；亮暗可讀，地圖／Reader可展開與回復。調查分類Home／方向鍵保留焦點，退出聚焦原分類；描述18px／字重500，手機17px。 |

完整單元、Node／Worker回歸、建置及CI以[交付紀錄](DELIVERY.md)為準；來源限制見[功能驗收](feedback-verification.md)。獨立公開網站的實際發布狀態見[雲端服務與Release驗證](cloud-release.md)；未搬移原站資料，TIFF不是完成項目。
