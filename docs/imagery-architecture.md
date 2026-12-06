# 照片、GIF與正射影像架構決定

2026-12-04，依聊天室最新決定：普通照片輔助比較與GIF分離本輪實作；正射TIFF先決定架構，**本輪不可上傳、不可顯示**。以下區分現行能力與未實作契約，不把設計文件當成已啟用服務。

## 資料與介面界線

| 類別 | 判定依據 | 現行呈現 | 比較用途 |
| --- | --- | --- | --- |
| 一般照片 | 後端已驗證並儲存的MIME；JPEG／PNG等支援靜態影像 | 照片區 | 閱讀區共同畫布的視覺輔助比較，沒有地理對位承諾 |
| GIF動畫 | 儲存MIME為image/gif | 獨立GIF動畫區，保留原始動畫bytes | 不入照片比較清單 |
| 未知媒體 | 舊API尚無可靠MIME metadata | 可讀媒體區，不擅自歸類 | 不入比較，避免把GIF或未知內容誤作照片 |
| 正射影像 | 未來獨立影像資產：經驗證的地理參考、CRS、範圍與服務契約，單有.tif副檔名不足以認定 | 本輪停用上傳與顯示 | 未來地圖上正射對底圖／兩期正射滑軌，與普通照片工具分開 |

現行events保留`photos:[id]`與既有照片資料表、ID和原始內容，API追加由儲存MIME產生的唯讀`photo_media:[{id,mime}]`。列表同一查詢帶出metadata，不做每張HEAD請求；客戶端不能藉提交metadata改變檔案類型。沒有為正射影像新增資料庫表或假資產。

## 正射影像採用的邊界

未來採「影像處理在獨立服務，應用API管理資料與權限，瀏覽器使用圖磚」的架構。Cloudflare免費Worker與Express的既有請求路徑都不直接做大型TIFF解碼、重投影、縮圖或GDAL轉檔。

1. 原始TIFF保存在專用檔案儲存，不混入events.photos或一般照片API。原始資料保留來源、大小與雜湊。
2. 獨立非同步處理工作驗證CRS、geotransform、範圍、解析度、nodata及來源日期；缺拍攝日期不得用上傳日期冒充。EPSG:3826等來源可保留原座標，產生對應瀏覽器地圖座標的圖磚。
3. COG是可選的處理後儲存格式，不把任何TIFF都視為COG。瀏覽器顯示契約使用XYZ／WMTS等圖磚；可用預先產磚或獨立TiTiler提供，這兩者是可替換的影像服務，不塞進Node或Worker的事件CRUD。
4. 未來獨立影像目錄只登記可顯示的已完成資產：`id/projectId/kind=orthophoto/status/crs/bbox/footprint/resolution/acquiredAt/source/attribution/tileTemplate`等。這是設計欄位，**沒有宣稱已存在/api/imagery或可用renderer**。
5. 地圖滑軌只能選已就緒、涵蓋目前範圍並且有有效地理參考的資產；比較兩側共用相機、縮放與地理座標，不能用普通照片的手動平移取代地理對位。來源、日期、解析度、缺資料狀態須各自標示。

## 部署與費用範圍

本輪沒有啟用R2、建立影像處理主機、擴大Cloudflare方案或搬移原始TIFF。若未來採物件儲存，會另評估檔案大小、流量、圖磚快取、存取權限及費用，再開通；本輪不以免費額度為假設去開新服務。

Express與Worker共用metadata／驗證邏輯，影像服務可獨立替換。未來影像目錄與圖磚網址仍需依實際公開／私有授權處理；不能做任意URL代理，不能把私有來源憑證放進前端。

相關限制與先前量測見[TIFF可行性](orthophoto-feasibility.md)，正射滑軌設計見[比較規格](specs/2026-12-04-map-comparison.md)。舊提案與RED測試仍留[暫緩目錄](deferred/map-comparison/README.md)，不列入現行已完成能力。
