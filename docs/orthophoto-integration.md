# 正射 GeoTIFF 接入調查與部署邊界

查核：2026-12-04。原GeoPort系統全程唯讀，未讀取.env、登入憑證或實際簽名網址，未修改／移動任何原檔。使用者原先選擇替新事件地圖新增TIFF上傳與比較，隨後明確要求本輪先不做TIFF上傳；不共用原系統資料、帳號或權限。以下介面僅作技術參考，不是新事件地圖已接通的能力，不以歷史圖資冒充使用者正射影像。

## 指定實際 TIFF 的量化

以 `gdalinfo -json` 讀取原檔 headers；檔案位於原專案 `data/projects/taiwan7_49.8k/`，檔名由使用者指定。完整受限證據存新事件專案 `.local/orthophoto-evidence/local-metadata.json`，僅含 metadata，沒有複製影像。

| 項目 | 實測 |
| --- | --- |
| 原檔大小 | 203,615,886 bytes／194.18 MiB |
| 尺寸 | 10,143 × 13,590，137,843,370 pixels |
| 波段 | Byte Red／Green／Blue／Alpha（RGBA） |
| 原始CRS | EPSG:3826，TWD97／TM2 121 |
| 像元 | 0.1 × 0.1 m；GeoTransform north-up |
| 結構 | GTiff、LZW、逐列strip，無overviews，非COG |
| WGS84粗包絡 | west121.401235、south24.6678875、east121.4112967、north24.6801844 |
| TIFFTAG_DATETIME | 無；檔名中的20241107不等於已驗證拍攝日期 |
| RGBA全幅解碼量 | 551,373,480 bytes／525.83 MiB，尚不含其他工作記憶體 |

原系統 `backend/uploads/data/basemaps/` 有兩個29,912,613-byte（28.53 MiB）三band COG，尺寸／涵蓋範圍相同，**SHA256完全相同，是重複顯示副本，不能當兩期資料**。`backend/uploads/data/gis/` 此次沒有TIFF。後續查明這兩個小副本為YCbCr JPEG quality85（三band有損），不能用其比例估無損RGBA的大小。停止前的一次無損RGBA本機COG產製實際444.11 MiB，詳細部分基準及限制見`docs/orthophoto-feasibility.md`；後續工作已依使用者指示暫停。新轉換應保留Alpha／NoData語意，不能因例子顯示副本是RGB就逕自丟棄第四band。

## 原 GeoPort 現有能力（程式碼依據）

### 入口與保存

- `frontend/src/components/uploads/BaseMapUploadModal.vue` 已有正射影像上傳表單，透過 `dataFileAPI.upload` POST `/api/data/upload`。multipart欄位為 `file`、`project_id`、`data_name`、`data_date`、`data_type=basemap`、`enable_cog`。
- `backend/src/controllers/dataController.js` 驗證GTiff含CRS與GeoTransform；預設用 `gdal_translate -of COG -co COMPRESS=LZW -co BLOCKSIZE=512 -co RESAMPLING=AVERAGE` 建顯示副本，保存原檔與原hash。COG可關閉。上傳政策上限1 GiB（`config/uploadPolicy.js`）。
- 預設本機儲存根是 `backend/uploads/` 與專案 `data/`，可由 storage adapter設定；傳統底圖保存於 `uploads/data/basemaps/`。`DataFile`保存 storagePath／fileSize／hash／metadata，沒有把 TIFF bytes 塞入 PostgreSQL。
- 另有較新的 POST `/api/gis/:projectId/import`（`files` multipart）：單檔／整批raster上限512 MiB，使用GDAL驗證、轉COG，保存到 `uploads/data/gis/<uuid>/display_cog.tif` 並保留 originals。僅editor/admin可寫；raster處理並行2、等待上限8。它與傳統底圖上傳是兩個入口，不能混淆上限。

### Metadata與日期

- GET `/api/data/project/:projectId/basemaps`回 `success/data[]`，含 id/name/originalName/fileType/fileSize/storagePath/uploadDate/metadata。
- `data_date`是使用者填寫；前端也會依檔名YYYYMMDD預填日期。它不是系統從TIFF攝影metadata證實的拍攝日，`uploadDate`亦不可當拍攝日。
- DataFile模型雖有 coordinateSystem／srid／spatialExtent，現有raster upload並未可靠填入這些欄位；不能僅看schema就聲稱每筆都有CRS／coverage。
- 真正的CRS／尺寸／bands應從GDAL或TiTiler info讀取。bounds使用TiTiler `/cog/bounds`或`/cog/info.geojson`所得WGS84範圍；原圖EPSG3826不妨礙輸出3857 XYZ。新事件地圖需把來源CRS與顯示投影分開標示。

### TiTiler與XYZ

`backend/titiler_server.py`提供真正 TiTiler `TilerFactory`：

```text
GET /cog/info.geojson?url=<受限的短期授權資產URL>
GET /cog/bounds?url=<同上>
GET /cog/tiles/WebMercatorQuad/{z}/{x}/{y}.png?url=<同上>
```

該`url`不是任意網路網址：只接受固定後端origin、uploads/data之下的TIFF、單一file-bound短期grant；後端驗HMAC、帳號啟用與credential version。TiTiler不持有JWT簽名secret。原前端 `BaseMapService`每約4分鐘更新5分鐘asset grant；不能將其當永久公開XYZ複製到新網站。

原系統另已實作不向瀏覽器暴露原檔路徑／asset grant的範圍限定代理（`projectPublications.js`、`scopedGISPublicationService.js`）：

```text
GET /api/project-publications/disaster/:projectId/gis/layers/:fileId
GET /api/project-publications/disaster/:projectId/gis/layers/:fileId/tiles/{z}/{x}/{y}.png
GET /api/shared-project/gis/layers/:fileId
GET /api/shared-project/gis/layers/:fileId/tiles/{z}/{x}/{y}.png
```

前兩者需GeoPort帳號；後兩者需`X-Share-Token`且綁分享專案／子專案範圍，不能讀任意fileId。圖層DTO回bounds；tile只接受z0–22與有效x/y，拒絕任意query／來源，後端取得受限grant後呼叫內部TiTiler；15秒、PNG最多2 MiB。share可撤銷／到期。這證明可移植「ID限定→內部影像服務」模式，但**本次不搬用其token或資料**。

### 實際運行與權限查核

- 本機3001與8080正在監聽。GET `/api/health` 200；TiTiler `/healthz` 200，版本TiTiler0.24.2、rasterio1.4.3、GDAL3.9.3。
- 不登入讀底圖API得到401；不帶分享授權讀 `/api/shared-project` 得404。未以任何帳號、grant或signed URL試圖讀取私人tile，故不能聲稱已驗證原系統的授權圖磚實際出圖。
- 主要API與靜態uploads均受帳號／受限grant保護；CORS允許來源由設定名單決定，未讀.env所以不宣稱新事件網站已被允許。純 `L.tileLayer` 無法自行加Authorization／X-Share-Token；跨站亦不能依賴原站sameSite=lax cookie。

## 新事件地圖的最小可移交方案

使用者已選獨立新增上傳。最小架構是 **Cloudflare前端／輕量控制面 + Node/Express上傳與metadata + 外部Python/GDAL/TiTiler影像服務 + 檔案volume或物件儲存**，不要把194 MiB原檔放進既有照片JSON或D1/SQLite Blob。

1. 上傳先以現有新事件地圖admin規則驗權；使用專用bounded multipart或直接儲存上傳，不放寬所有API的7,050,000-byte限制。原圖保留，metadata記processing/ready/error，轉換背景化且限制並行與磁碟暫存。
2. GDAL驗證真實GeoTIFF、CRS／GeoTransform、尺寸／bands與資源上限，轉COG及overviews。此137.8MP樣本高於常見64MP限制，必須按實際需求訂定上限，且採分塊處理，不能全幅載入Worker記憶體。
3. 前端只拿穩定影像ID、人工確認的影像日期／來源、名稱、coverage與同投影XYZ；後端固定ID→儲存物件，不接受任意URL／本機路徑。讀取權限依新專案規則另行決定。
4. MapComparison共用Leaflet相機，左右只裁切影像pane，事件／標註不裁切；可圖資↔正射、正射↔正射，超出coverage與失敗明示。兩個重複COG不能當兩個年代。日期未知時明示未知，不從檔名或上傳日捏造。
5. 可移交本機版先用Docker Compose＋volume，前端、Express、Python分服務。正式雲端若採R2等物件儲存，原檔直接上傳儲存端，計算主機讀取／產製COG，Workers只做授權與metadata／簽名或受限路由；不要讓大型上傳穿過原Worker JSON API，也不在Worker執行GDAL。

Cloudflare實際request-body、CPU、記憶體、儲存與請求額度應以Root查證的官方方案限制判定，本文不代填費率或承諾免費足夠。上傳UI及後端實作待部署方案與API契約確認。
