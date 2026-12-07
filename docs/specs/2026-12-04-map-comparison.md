# 底圖／多期圖資滑軌比較（SDD）

**狀態：設計暫緩，未實作。** 使用者隨後明確澄清圖資為正射TIFF／GeoTIFF，並於Cloudflare可行性評估後要求「先不做上傳tif功能」。不得用CORONA／歷史地形／測試圖替代使用者正射資料。本輪不新增TIFF上傳、影像運算服務、R2或未接真資料的比較入口；下列條件保留供後續接入已發布正射圖磚時驗收。

最新用途是（1）正射影像與底圖／官方圖資對照，（2）兩期正射影像對照。資料需含地理定位、可確認的日期與覆蓋；原始TIFF不當一般照片直接疊圖。免費Worker不承擔TIFF解碼與重投影。可行性見orthophoto-integration.md及orthophoto-feasibility.md（若有完成本機實測）；未實作測試提案保留於docs/deferred/map-comparison，不列入現行通過計數。

使用者提供[GSMMA列表](https://geomap.gsmma.gov.tw/gsb108-1/list_service.cfm)及[Sinica索引](https://gis.rchss.sinica.edu.tw/qgis/archives/4558/)，並指出滑軌主要服務底圖與多期圖資兩期比對。此需求補充PDF R11；主入口在地圖，已完成的照片比較保留於閱讀區輔助。

Sinica文章是2020年整理的地質服務索引，不是統一影像拍攝日期。圖層、年代、CRS、覆蓋及使用條件必須查現行Capabilities／官方中繼資料並實際出圖；見map-comparison-sources.md。不從URL數字猜年代，不將日期未知的衛星標成某一年。

## 設計與驗收

| 編號 | 可驗收結果 |
| --- | --- |
| M01 | 保留底圖／圖層／建立標註三入口。底圖面板有基本／衛星與『圖資比較』入口，可退出。左右選可信catalog不同來源，各標名稱、年代或日期未提供、比例尺與來源。 |
| M02 | 同一Leaflet相機、投影與地理座標，兩側圖磚分pane裁切。pan／zoom／resize／半幅閱讀後分隔線仍在同一螢幕位置，地物不偏移。 |
| M03 | slider支援拖曳及鍵盤Home/End/方向鍵，0/50/100%正確。各側獨立載入、失敗、逾時、重試與超出範圍狀態，不偽裝成功。 |
| M04 | 事件、標註置於兩側圖磚上方，選取／篩選／關聯／導覽共用原資料。明示其他勾選資料圖層是兩側共同疊加，不裁切這些資料。 |
| M05 | 2D比較與3D地形各司其職。開比較回2D並結束選點／繪製；切3D、關比較、離專案會移除圖層／計時器／監聽器，原底圖仍可用。純瀏覽零API寫入。 |
| M06 | 不同年代與不同製圖內容分清楚。不同主題／比例尺只能稱圖資對照，不暗示災前災後或現地變化；左右不固定命名災前／災後。大曼需實際成功圖磚證據。 |
| M07 | 固定且查證的HTTPS服務，不加任意URL代理。TDD先RED後GREEN涵蓋裁切／實際App／手機／亮暗／失敗與退出；子代理交叉review、雙runtime及build通過。 |

Leaflet pane隨pan移動，裁切必須透過containerPointToLayerPoint轉螢幕四角，不能只對移動pane設固定百分比。比較pane在250/251，低於既有資料圖層300與事件／標註；不開兩張可能失同步的地圖。

GIS代理擁有src/config/comparisonSources.js及來源實測文件；domain代理擁有MapComparison.vue／useMapComparison.js、專屬CSS與測試；Root擁有App／MapLayers入口及workspace整合；annotation代理獨立review。原API、權限、資料保存與座標轉換保留。
