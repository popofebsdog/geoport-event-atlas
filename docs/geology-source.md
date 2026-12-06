# 官方地質、構造與等高線來源

WMS與圖例最後查核：2026-12-03；獨立劈理與前端驗收更新：2026-12-04（臺灣時間）。僅讀官方網頁、能力回應、PNG、官方公開圖例回應與地質雲 API；未下載附件或原始圖幅。所有圖層均不需 key。

2026-12-06收尾複核保留上述實測日期；未重打當時已出現不穩定回應的官方地質端點。下列解析、分類及畫面更新策略已與最終程式同步，服務可用性不視為保證。

## GSMMA 五萬分之一 WMS

[官方介接頁](https://geomap.gsmma.gov.tw/gsb108-1/list_service.cfm)與 [GetCapabilities 1.1.1](https://geomap.gsmma.gov.tw/mapguide/mapagent/mapagent.fcgi?SERVICE=WMS&REQUEST=GetCapabilities&VERSION=1.1.1)公告下列圖層。固定服務 `https://geomap.gsmma.gov.tw/mapguide/mapagent/mapagent.fcgi`，WMS `1.1.1`、`SRS=EPSG:4326`、`FORMAT=image/png`、`TRANSPARENT=TRUE`、`STYLES=`。3857 實測回 `InvalidSRS`；Leaflet 主地圖仍維持3857，每個 WMS 單獨指定4326，不能把字串直接當 CRS 物件或改用1.3.0軸序。

下表為512×512實際 GetMap PNG 的驗證，不以 HTTP 200 判斷成功。位態與傾角各自一層，介面成對開關。以西、南、東、北排序 BBOX：

| 顯示項目／圖層 NAME | 驗證 BBOX | PNG bytes／非透明像素 |
| --- | --- | --- |
| 地質圖 `WMS/50K_Geomap_strata` | 120.5,23.7,121.2,24.4 | 217213／227590 |
| 斷層 `WMS/50K_Geomap_fault` | 120.5,23.7,121.2,24.4 | 37640／14895 |
| 地層位態 `WMS/50K_Geomap_attitude` | 121.3,24.55,121.5,24.75 | 26478／9227 |
| 地層傾角 `WMS/50K_Geomap_dip_angle` | 120.5,23.7,121.2,24.4 | 37620／35313 |
| 不連續面位態 `WMS/50K_Geomap_discontinuity_attitude` | 121.3,24.0,121.5,24.2 | 57321／26024 |
| 不連續面傾角 `WMS/50K_Geomap_discontinuity_dip_angle` | 121.2,23.6,121.65,24.2 | 143709／73282 |

成對圖層也另實測256×256：地層位態＋傾角（121.3,24.55,121.5,24.75）回27067 bytes PNG；不連續面位態＋傾角在較大範圍曾30秒逾時，縮為121.3,24.0,121.4,24.1後回26104 bytes PNG。服務速度與範圍相關，不能以逾時推論缺層。

[可重現的斷層 GetMap](https://geomap.gsmma.gov.tw/mapguide/mapagent/mapagent.fcgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=WMS%2F50K_Geomap_fault&STYLES=&SRS=EPSG%3A4326&BBOX=120.5%2C23.7%2C121.2%2C24.4&WIDTH=512&HEIGHT=512&FORMAT=image%2Fpng&TRANSPARENT=TRUE)。其他層沿用必要參數，更換 LAYERS／上述 BBOX 即可。

比例尺是1:50,000，放大不會增加資料精度。公告範圍117,21,123,27不等於每個圖幅皆有資料。官方回應未提供逐層圖資年份，不能推稱即時現況。不連續面包含多種地質構造，本介面保留官方原名，**不冒稱獨立劈理圖層**。較大範圍的構造圖曾逾時，縮小範圍後有圖；介面保留15秒逾時、重試與透明度。Capabilities 的 OnlineResource 在本次重查已為官方 HTTPS（2026-11-20 曾錯列 localhost，故程式仍固定官方來源）。

WMS 沒有 CORS，直接跨來源圖片可顯示；不設定 `crossOrigin: anonymous`，不以 canvas 讀回。沒有標準 `LegendURL`，GetLegendGraphic 實測回559 HTML。`queryable=0`，GetFeatureInfo 實測回 `LayerNotQueryable`，因此不偽造點選地層查詢。

## 目前視窗的官方50K地層圖例

[官方地質雲](https://www.geologycloud.tw/map/zh-tw)的 [公開客戶端](https://www.geologycloud.tw/map/javascripts/map/app.min.js?JL=20220127003)使用下列 GET：

```text
https://geomap.gsmma.gov.tw/gwh/gsb97-1/legend_new/legend_get_pg.cfm
?size=中&SCALE=0050k&minx=289474&miny=2728175&maxx=293513&maxy=2731510
```

min/max 是EPSG:3826公尺。以上範例位於大曼一帶；回傳50K「木山層(1180)／漸新世至中新世」、「巴陵層(1170)／漸新世」，HTML存於 `tests/fixtures/geology-legend-daman.html`。彰化另一視窗回沖積層6020與鹿港層2182，證實隨範圍變動。海域範例100000,2500000,101000,2501000回「本區域尚未建置五萬分一區域地質圖」，fixture `geology-legend-empty.html`。

**SCALE=0050k 仍同時回傳250K表格**；後端只解析「五萬分之一地層圖例說明」後的第一個表格。250K地層不能填補50K空資料。圖例代表視窗內官方單元，未宣稱逐像素／點擊查詢能力。固定色塊網址為：

較大視窗的真官方fixture `geology-legend-wide.html`另涵蓋圖幅間的名稱與年代差異：HTML文字節點中「階地堆積層\n(6060)」的原始換行只當空白，真正的 `<br>` 才切分地層與年代。以 `(name,code,age)` 完整組合去重，50列中只移除1列完全重複，保留49項；例如6060的全新世／更新世與1990的不同年代都保留，不能只依code縮減至33項。前端Vue key使用相同組合。代碼白名單、固定色塊來源、DTD／可執行標籤拒絕、大小與筆數限制均未放寬，相關服務／共享HTTP路由離線測試25項通過。

```text
https://geomap.gsmma.gov.tw/gwh/gsb97-1/legend_new/legend_cache/ALL%E5%9C%B0%E5%B1%A4/{code}.png
```

1180、1170、6020實測均為160×113 PNG，內容相異；色塊與名稱來自官方，不從畫面猜色或自創岩層。圖例圖片以瀏覽器直接載入，失敗時仍保留官方地層名稱與代碼。服務未提供 CORS，使用受限後端路由：

```text
GET /api/geology/legend?west=121.39&south=24.66&east=121.43&north=24.69
→ {items:[{name,code,age,imageUrl}],sourceUrl,scale:"1:50,000"}
```

後端僅接受四個唯一、有限且有序的WGS84座標，先與公告臺灣範圍相交，再投影四個角取包絡；不以單一對角造成投影後範圍漏角。無交集立即回空。固定官方 HTTPS、禁止轉址／任意 URL、總讀取10秒、512KiB、256項，拒絕DTD、可執行標籤與未知格式；只輸出純文字JSON及由代碼生成的固定圖片URL。Node注入既有DNS固定安全transport，Worker使用固定HTTPS來源。前端 moveend 延後300ms更新，世代序號拒絕舊視窗／關閉／銷毀後的回應，空資料與失敗均有明確提示和重試。

## NLSC 透明等高線

[國土測繪中心 WMS 服務說明](https://maps.nlsc.gov.tw/S09SOA/pro/Wms_ajax_main.jsp)、[GetCapabilities](https://wms.nlsc.gov.tw/wms?SERVICE=WMS&REQUEST=GetCapabilities&VERSION=1.1.1)：

- URL `https://wms.nlsc.gov.tw/wms`，版本1.1.1，NAME `MOI_CONTOUR_2`。
- 官方名稱「等高線圖(2010-2015)」，年份2010–2015；能力回應未提供可一概適用的比例尺與等高距，介面不捏造。
- 支援3857、4326、3826、3825；本設定使用3857、透明PNG。EMAP5是含背景的電子地圖，不當作獨立等高線覆蓋圖。
- [實測3857 GetMap](https://wms.nlsc.gov.tw/wms?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=MOI_CONTOUR_2&STYLES=&SRS=EPSG%3A3857&BBOX=13452960.46236711%2C2753408.109364979%2C13469658.385986103%2C2771696.9440911305&WIDTH=512&HEIGHT=512&FORMAT=image%2Fpng&TRANSPARENT=TRUE)回512×512 PNG、163539 bytes、52869非透明像素。相應4326 BBOX120.85,24.0,121.0,24.15亦出圖。

## 官方向量介面與獨立劈理圖層

[官方 Swagger](https://www.geologycloud.tw/geohome/DataService/swagger/api)公布 Stratum、Attitude；官方地圖客戶端亦呼叫 Discontinuity。唯讀實測：

- `/api/v1/zh-tw/Stratum?bbox=121.2,24.2,121.3,24.4` 回49 Polygon，屬性Code/Name/Time/Note/Abbrev。
- [劈理有資料範例](https://www.geologycloud.tw/api/v1/zh-tw/Discontinuity?bbox=121.3,24,121.5,24.2&t=.json)回438 Point，當次皆Code D303、Note「劈理（葉理）位態」，具Direct/Angle。座標依序為WGS84經度、緯度；範例真點為 `[121.304089795246,24.1776492684361]`、Direct110、Angle44。
- 大曼附近這些向量端點實測無資料，即使同範圍WMS及官方50K圖例有內容，覆蓋或版本不能視為一致。`Discontinuity50` 的50代表五十萬分之一，不能誤作50K。

本版已新增獨立「劈理（葉理）位態」開關，使用固定官方端點 `https://www.geologycloud.tw/api/v1/zh-tw/Discontinuity`；既有不連續面WMS仍保留官方原名，不互相替代。前端經共用API讀取當前視窗：

```text
GET /api/geology/cleavage?west=121.3&south=24&east=121.5&north=24.2
→ {type:"FeatureCollection",features,sourceUrl,sourceLabel,scale,coverageNote,directionNote}
```

後端以官方字串Code D303判定分類，仍嚴格檢查Point及有效Direct/Angle，將欄位整理為 `properties:{code,name,direction,angle}`，依座標及角度產生穩定id。Note是非權威描述欄位，不再以NFKC名稱等值作分類條件，也不輸出其原文：較大範圍實測有「劈理之走向及傾斜」、「板理走向及傾斜」、「劈理走向與傾斜」及全／半形括號共5種合法D303描述，不能因文字差異整批拒絕。D203等其他代碼不會混入，壞幾何與數值仍受控拒絕。官方確有Direct360，保留原值，不改寫為0。

此向量來源**未提供可驗證比例尺**，介面明示「官方未提供比例尺」，不沿用50K WMS的比例尺。Direct與Angle保留來源原始角度值，未推定走向、傾向或北向旋轉。點位以「葉44°」等文字符號呈現Angle，hover或鍵盤focus顯示D303、原始Direct與Angle；不採用未經查證的地質方向符號。名稱與提示以DOM文字建立，不插入來源HTML。

每次查詢經、緯跨度各不超過一度，僅接受四個唯一且有序的有限十進位座標；過大視窗提示放大。後端固定HTTPS、禁止任意URL與轉址，總讀取10秒、1MiB、4096筆上限。前端移圖先取消舊請求並隱藏舊視窗筆數，保留已知點位的真實地理位置以避免縮放閃爍，moveend延後300ms重新查詢；新結果依穩定座標／角度id只增刪有差異的點。世代序號與地圖實例檢查拒絕晚回；新successful empty、來源失敗、關閉或銷毀均清除相應marker與tooltip，不把前次資料冒稱當前視窗資料。15秒前端deadline與使用者取消同時保留，並有不依賴 `AbortSignal.any` 的實作及listener清理。

開關、來源、覆蓋說明、目前筆數、透明度、載入／錯誤／重試與空資料提示均可見。大曼範圍回空時明示「目前視窗沒有官方劈理（葉理）位態資料」；**空白不代表當地沒有劈理**，也不以其他圖層填補。不能因其他範圍有D303就假定全臺覆蓋一致。

2026-12-04驗收紀錄：

- 真官方固定小框回438筆；Leaflet自然視窗 `121.2454605102539,23.998171676775844,121.55445098876955,24.20187936928663` 回665筆原資料，其中540筆D303實際畫為marker，另125筆D203排除。該視窗13筆D303的Note為半形括號，曾先測得502紅燈，NFKC修正後綠燈。
- 後續較大範圍 `121,24,122,25` 保存1787筆真官方資料，其中1326筆D303、461筆D203。5種Note描述曾揭露名稱等值策略仍過嚴，已先RED後改由Code分類，完整fixture離線重播保留1326個唯一D303，未輸出Note或吞掉壞資料；服務與兩runtime路由13項通過。此為最終策略，前一項NFKC只記錄中間歷史驗證。
- 獨立本機API8794／前端5194真來源瀏覽器驗證：540個marker後移回大曼，確實清除並顯示空資料；截圖與log保存在ignored `.local/cleavage-live.png`、`.local/cleavage-live-daman-empty.png`、`.local/cleavage-live-green.log`。
- 主代理在隔離本機8859／5199以實際頁面操作，再確認15筆D303，點選Angle44點位顯示Direct110／Angle44原始值，並完成截圖。這是本機真來源驗收，未宣稱已部署至正式站。
- 新增瀏覽器案例5/5通過（含真來源），另與既有map-context合跑8項通過／1項live預設略過；後端服務與Node／Worker共用路由11/11通過。另一代理獨立重跑非live4/4通過；前後端交叉review沒有未解P0/P1/P2。

## 3D限制與來源隔離

外部WMS與獨立劈理皆為2D來源；3D視角明示「地質與等高線請切回2D檢視」，並停用其開關，不假裝已貼合3D地形。底圖基本／衛星互斥；資料圖層與事件獨立，外部WMS pane不攔截點擊，劈理只有點位符號可hover／focus查看原始值。事件固定顯示，標註仍可逐筆控制。
