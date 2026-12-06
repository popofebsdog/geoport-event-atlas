# 歷史圖資服務查證紀錄（不是使用者正射TIFF）

查核：2026-12-04。使用者後續已澄清主體是自有正射TIFF並選新事件地圖上傳；本紀錄只保留已完成研究，**不產製歷史圖資預設catalog、不以CORONA或地形版次代替其影像**。原始能力回應、頁面、少量測試tiles與像素證據在`.local/map-comparison-sources/`，未下載附件或全套圖資。

## 官方來源與定位

- [GSMMA介接頁](https://geomap.gsmma.gov.tw/gsb108-1/list_service.cfm)提供WMS地質主題圖。既有1:50,000地層／構造服務的CRS4326與GetMap實測見`docs/geology-source.md`；它沒有足以充當多期正射攝影日期的metadata。
- [Sinica文章4558](https://gis.rchss.sinica.edu.tw/qgis/archives/4558/)發表於2020-11-26，是地質服務索引；文章日期不是圖資攝影年。部分所列歷史網址／HTTP第三方服務不能直接視為當前可用HTTPS。
- [中央研究院臺灣百年歷史地圖WMTS](https://gis.sinica.edu.tw/tileserver/)及[Capabilities](https://gis.sinica.edu.tw/tileserver/wmts?SERVICE=WMTS&REQUEST=GetCapabilities)此次HTTP200，86層。以下年份取自官方Title，不從source ID猜年。官方ResourceURL是`https://gis.sinica.edu.tw/tileserver/file-exists.php?img=<id>-<png|jpg>-{z}-{x}-{y}`。

所有列出的Sinica層都連到GoogleMapsCompatible／EPSG3857，tile256、標準XYZ x/y，非TMS反轉y；Capabilities共用matrix0–21不等於各層都有完整影像。來源標示使用「中央研究院人社中心GIS專題中心」。

## 已測大曼既有驗證窗的候選

中心121.41,24.675，z14/x13717/y7032；單tile均256×256，檢查實際像素而非只看HTTP狀態。

| Source ID／官方Title | 年代及性質 | 粗略WGS84外框west,south,east,north | 中心tile實測 |
| --- | --- | --- | --- |
| Taiwan_Corona_1966／1966-Corona衛星影像 | 官方標1966；沒有逐景拍攝日或配準精度；未列比例尺 | 119.2531638,23.2255413,122.3217775,25.4716521 | PNG96784bytes、167色、65536非透明像素 |
| Taiwan_Corona_1969／1969-Corona衛星影像 | 官方標1969；同上 | 120.2556117,23.595197,122.2372394,25.4723892 | PNG121574bytes、164色、65409非透明像素 |
| TM25K_1989／1989-臺灣經建1版地形圖-1:25,000 | 製圖版次年份，非攝影日期 | 117.84953432,21.65607265,123.85924109,25.64233621 | JPEG23600bytes、10051色、非空 |
| TM25K_2003／2003-臺灣經建4版地形圖-1:25,000 | 製圖版次年份，非攝影日期 | 同上 | JPEG25245bytes、11611色、非空 |

CORONA兩年另測z14的3×3相鄰tiles；都回影像，須保留局部缺圖可能。**1966在同中心z16回全透明tile**，1969 z16有圖；不能因Capabilities列到21就開無限制native zoom。官方各[1966預覽](https://gis.sinica.edu.tw/showwmts/index.php?s=tileserver&l=Taiwan_Corona_1966)、[1969預覽](https://gis.sinica.edu.tw/showwmts/index.php?s=tileserver&l=Taiwan_Corona_1969)metadata列maxzoom16；地形[1989預覽](https://gis.sinica.edu.tw/showwmts/index.php?s=tileserver&l=TM25K_1989)、[2003預覽](https://gis.sinica.edu.tw/showwmts/index.php?s=tileserver&l=TM25K_2003)列19，但也不保證每個範圍皆有圖。

另測AM25K_1944B（1944-美軍航照圖-1:25,000）：雖公告bbox包含大曼，中心tile HTTP200 PNG798bytes卻**全透明**，不能當可用期別。JM50K_1916／1924、TM50K_1990／2003及JMGeo_1930s中心有圖，屬歷史地形／地質主題，沒有因此變成現地正射攝影資料。

如另作研究用途，CORONA可稱「1966／1969歷史衛星影像對照」，仍不可直接量測地形變化；經建圖只能稱「歷史地形圖版次對照」。不同製圖編輯、投影／校正精度與符號差異不能冒稱災害或地形變動。

## 使用條件與限制

四個官方圖層預覽頁均標示中央研究院版權且商用需取得允許，**不是已確認可任意商用的CC圖資**。保留原始來源／使用說明連結，不能只把QGIS文章「免費資源」分類當成授權。這也是本研究不把其自動加為使用者正射圖資替代品的原因之一。

Python預設CA store曾驗證失敗；改用正常憑證驗證的Node24 fetch成功，未關閉TLS驗證。web工具無法讀GSMMA／WMTS時的結果不能推論服務不存在。來源、HTTP、hash及像素證據分別為probes-node.json、sinica-layers.json、tile-results.json、tile-pixels.json、coverage-probes.json與preview-*.html。
