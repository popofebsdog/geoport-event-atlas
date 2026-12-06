# PDF逐頁瀏覽器驗收表

最終驗收：2026-12-06（臺灣時間；檔名保留初次驗收日期）。依《網站問題1203.pdf》12頁核對，並套用聊天室後續決定；PDF是改善意見，功能範圍以使用者決定為準。

人工操作使用真正瀏覽器、Express與獨立本機QA資料庫；寫入僅在「PDF逐頁驗收（獨立本機測試）」等驗收專案。原公開站只有唯讀檢查。地質與DEM另接真實官方／公開來源，測試紀錄只驗操作，不代表正式資料。最新畫面為左地圖、右資訊，手機地圖在前。

| PDF頁 | 問題與實際驗收 | 結果 |
| --- | --- | --- |
| 1 | 封面與案例名稱，沒有功能問題。 | 不適用 |
| 2 | 四類資料分開；現調／模擬／研判可無時間，圖示與關聯標註能辨別；All可合看。 | 已解決 |
| 3 | 四類圖示直接整合上方篩選，保留分類數量；無獨立冗餘legend。[最新桌機](images/pdf-browser-qa/final-desktop-light.jpg) | 已解決 |
| 4 | 2D／3D都有指北針，3D可回正北；預設只固定選取名稱，另可開全部名稱與共點選取。 | 已解決 |
| 5 | 桌機閱讀兩區各半（1280px：614／616px；900px：424／426px）；390×844手機map高258px、Reader底828px，展開／回復可用。[手機暗色](images/pdf-browser-qa/final-mobile-dark.jpg) | 已解決 |
| 6 | HTTP來源可新增／編輯／重開，提供原網站連結、不建立HTTP內嵌iframe；不保證外部網站持續可用。 | 已解決 |
| 7 | 日期、時間皆可選填，只有日期不補時分；實際上傳GIF並分區顯示，照片比較不含GIF或未知媒體；原bytes另由測試確認。[調查與GIF](images/pdf-browser-qa/final-investigation-history.jpg) | 已解決 |
| 8 | 官方地質／斷層／位態／不連續面／獨立D303劈理／等高線，六checkbox固定表格左欄；真WMS曾載入60／60圖磚，真劈理視窗15點；圖例依視窗，來源／比例尺／空資料／錯誤重試仍在。[真劈理](images/pdf-browser-qa/final-official-cleavage.jpg) | 已解決；覆蓋依官方來源 |
| 9 | KML三筆實際匯入、樣式與名稱／關聯可改，重載保留；單筆checkbox可切，跟隨紀錄與共同標註正確，清單不顯示多餘點／線／面型態。[表格開關](images/pdf-browser-qa/final-annotation-table.jpg) | 已解決 |
| 10 | 四分之一級連續縮放與動態比例尺；同500m由115px變137px。修復縮放中清磚／重畫與切專案相機競態，真原生按鈕及滾輪連續六次輸入皆接受；原2／44空白取樣修至0／54。 | 已解決 |
| 11 | 捲動導覽明確啟用才連動；一般照片可作視覺滑桿比較與手動對齊。正射TIFF的兩期／底圖地理滑軌只完成架構，依最新決定不得上傳或顯示，照片不冒充正射比較。[架構](imagery-architecture.md) | 部分完成：正射功能暫緩 |
| 12 | 真DEM＋衛星3D在IAB及實際Chrome均顯示；N指北針可回正北。修復回2D Leaflet類別被覆寫的黑幕，最新返回後12張有效圖磚、3D canvas已移除。[3D](images/pdf-browser-qa/final-real-terrain.jpg)／[回2D](images/pdf-browser-qa/final-return-2d.jpg) | 已解決 |

## 後續操作回饋

| 項目 | 最新驗收結果 |
| --- | --- |
| 圖層入口與開關 | 底圖／圖層／建立標註分開；圖層只含標註、地質兩頁籤，不放事件；開關用table，長圖例不擋其它checkbox，沒有樣式slider。 |
| 四類篩選與兩種歷程 | 瀏覽維持All＋四類扁平按鈕。事件歷程閱讀6筆事件且上方只有事件；調查歷程上方只有現調／模擬／研判，三類切換內容正確；跨歷程須退出。關閉Reader保留分類，返回全部回All。空調查分類也保留歷程。[事件](images/pdf-browser-qa/final-event-history.jpg)／[調查](images/pdf-browser-qa/final-investigation-history.jpg) |
| 唯讀履歷 | 清單卡片不定位、不開Reader；移除定位、閱讀內容與鳥瞰事件入口。詳細閱讀由歷程進入，逐筆維持同一地圖／資訊框架。 |
| 專案及頁首 | 匯出、編輯、刪除直接顯示；取消前端事件類型，保留資料分類。標題統一「GeoPORT 調查報告記事」，移除冗餘header／麵包屑。 |
| 地區專案 | 地圖在左，台灣初始取景加大，返回／重載保留相機；「點擊地圖建立專案」不擋指北針。[首頁](images/pdf-browser-qa/final-overview.jpg) |
| 手機及鍵盤 | 390×844版面在視窗內；亮暗可讀，地圖／Reader可展開與回復。調查分類Home／方向鍵保留焦點，退出聚焦All。 |

完整單元、Node／Worker回歸、建置及CI以[交付紀錄](DELIVERY.md)為準；來源限制見[功能驗收](feedback-verification.md)。未部署新公開網站、未搬移正式資料，TIFF不是完成項目。
