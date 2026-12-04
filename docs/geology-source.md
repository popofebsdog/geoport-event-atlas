# 官方地質、構造與等高線來源

最後查核：2026-12-03（臺灣時間）。僅讀官方網頁、能力回應、PNG、官方公開圖例回應與地質雲 API；未下載附件或原始圖幅。所有圖層均不需 key。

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

## 另查得的官方向量介面與保留限制

[官方 Swagger](https://www.geologycloud.tw/geohome/DataService/swagger/api)公布 Stratum、Attitude；官方地圖客戶端亦呼叫 Discontinuity。唯讀實測：

- `/api/v1/zh-tw/Stratum?bbox=121.2,24.2,121.3,24.4` 回49 Polygon，屬性Code/Name/Time/Note/Abbrev。
- `/api/v1/zh-tw/Discontinuity?bbox=121.3,24.0,121.5,24.2&t=.json` 回438 Point，當次皆Code D303、Note「劈理（葉理）位態」，具Direct/Angle。
- 大曼附近這些向量端點實測無資料，即使同範圍WMS及官方50K圖例有內容，覆蓋或版本不能視為一致。`Discontinuity50` 的50代表五十萬分之一，不能誤作50K。

本版不把這批不完整向量套入50K WMS或用來填補空資料；先呈現已驗證的原名WMS及明確說明。後續若增加獨立劈理資料，須先做範圍、數量、大小、逾時與無資料保護，不能因端點有D303就假定全臺可用。

## 3D限制與來源隔離

外部WMS皆為2D來源；3D視角明示「地質與等高線請切回2D檢視」，並停用其開關，不假裝影像已貼合3D地形。底圖基本／衛星互斥；資料圖層與事件獨立，外部圖層pane不攔截點擊。事件固定顯示，標註仍可逐筆控制。
