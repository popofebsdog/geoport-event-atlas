# WebGIS／時間軸介面改善補充規格

## 已確認範圍

使用者補充要求AI只在開發階段協助設計與撰寫Vue元件；不新增聊天機器人、LLM API、A2UI或執行期生成介面。沿用Vue3、Vite、Tailwind、Leaflet與Express架構，保留API、權限、資料保存及座標轉換。

繼續完成[PDF R01–R14](2026-12-03-feedback.md)，不是用新設計取代PDF需求。地圖底圖（一般／衛星）、資料圖層（事件／標註／官方地質）、建立標註維持三個入口。事件不可整層隱藏；分類與篩選可限定可見事件。2D預設、3D只供閱讀，繪製仍在2D。

## 實際操作流程與觀察

1. 從地區總覽進專案，選事件／現調／模擬／研判分類。
2. 依類型與臺灣日期篩選；清單、地圖、逐筆導覽共用visibleEvents。
3. 從清單定位或地圖選取紀錄，兩側維持同一focus；閱讀時保留半幅地圖，關閉回原清單。
4. 上一筆／下一筆或自願開啟的捲動導覽帶動位置與關聯標註。鳥瞰回目前分類及篩選的全部紀錄。
5. 輔助底圖、圖層、建立標註按需展開；新增紀錄是主要寫入入口，編輯／刪除／匯出屬次要管理操作。

已讀AGENTS與未提交工作。現有EventTimeline的篩選狀態藏在details內、選取主要靠顏色、每筆三個常駐管理按鈕且部分手機控制僅40px；App專案級管理操作常駐；現有tokens只有亮色。EventReader缺影像比較，App尚未接TerrainView，捲動導覽尚未接線。以上均以實際元件為依據。

## 設計判斷

保持現有白灰／藍色與系統中文字型，以清楚分隔、對齊及4px間距倍數整理密度，使用12/14/16/18/20/24px文字層級，不另換品牌或字型。主內容為可互動地圖與有順序的紀錄，不增加統計卡。選取同時有文字／ARIA與色彩，分類已有形狀差異。次要管理折疊，不藏主要定位與閱讀。圖例、單位、日期精度、來源、錯誤及重試保留。

比較採共同畫布及可鍵盤操作的slider，對齊欄位按需展開；未經地理校正時明示只作視覺比對。捲動導覽預設關閉；開啟後保留使用者捲動位置，不能因聚焦自動捲回或強制切手機分頁。暗色使用語意token而非反轉地圖影像，預設跟隨系統並允許使用者選擇。

## 驗收

| 編號 | 可操作的結果 |
| --- | --- |
| U01 | 篩選摘要持續可見，表明同時作用於清單與地圖、可一鍵清除；空分類與無結果狀態有適當下一步。分類／篩選／focus仍共用真實資料。 |
| U02 | 選取紀錄有可辨識文字及aria-current；閱讀／定位為清楚操作，管理選單可鍵盤展開，刪除仍走原確認與權限；專案次要操作收在同一入口。 |
| U03 | 有亮／暗主題，首次依系統，手動偏好可持久保存；控制、清單、閱讀、圖層與標註可讀，地圖磚及照片原色保留；主題儲存不涉及管理員金鑰。 |
| U04 | 390px與桌機無整頁橫溢，觸控操作至少44px，清單及面板能捲動，篩選／工具／關閉入口可達；visible focus與reduced-motion保留。 |
| U05 | PDF影像比較／捲動導覽／真3D接入主畫面並通過實際互動驗收；失敗來源、缺圖、WebGL不可用可恢復，不留空白或假狀態。 |
| U06 | 實作前保存前圖及對應行為RED，實作後GREEN；亮暗／桌機手機截圖、人眼檢查與子代理交叉review收斂。最後完整單元、雙runtime瀏覽器及build通過，更新交接文件及檔案清單。 |

## 模式研究（作設計參照，不引入服務）

- [ArcGIS時間控制](https://doc.esri.com/en/arcgis-online/latest/get-started/view-time-maps-mv.html)：時間／前後導覽狀態應明示；此案保留手動導覽，不新增自動播放。
- [ArcGIS側邊閱讀](https://doc.esri.com/en/arcgis-storymaps/latest/author-and-share/add-slideshows.html)：地圖與敘事有穩定分區，閱讀可帶動位置。
- [ArcGIS影像滑桿](https://doc.esri.com/en/arcgis-storymaps/latest/author-and-share/add-swipes.html)：兩份媒體共同視野作比較；此案明示照片配準限制。
- [Mapbox時間篩選範例](https://docs.mapbox.com/mapbox-gl-js/example/timeline-animation/)：可見標記與時間控制使用同一個篩選結果。
- [MapLibre真3D地形範例](https://maplibre.org/maplibre-gl-js/docs/examples/3d-terrain/)：地形需要DEM；使用既有TerrainView與無金鑰資料來源，不新增另一套地圖框架。
- [QGIS圖層面板](https://docs.qgis.org/3.40/pdf/en/QGIS-3.40-DesktopUserGuide-en.pdf)：圖層管理與主地圖閱讀分工，保留來源與顯示控制。

## 分工與流程

先保存Express里程碑。Root擁有useAtlasWorkspace、捲動導覽及最後App管理層級整合／records.css；annotation_ui擁有Timeline／Tour／Header、必要tokens／基礎／workspace樣式、主題與UX測試；domain_backend擁有ImageComparison與EventReader；webgis_expert先擁有App的3D接線與相關專屬CSS／驗收，完成後歸還App給Root。所有代理不覆蓋他人改動，交叉review後修正至無未解P0/P1/P2。
