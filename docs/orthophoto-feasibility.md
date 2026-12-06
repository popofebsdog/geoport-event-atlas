# 大型 GeoTIFF 本機可行性基準（暫停階段紀錄）

日期：2026-12-04。使用者最後已要求**先不做TIFF上傳**；本輪不新增上傳／正射比較production，不上傳雲端、不啟用儲存付費服務，也不發布測試影像。停止指示之前已有一次本機COG產製完成，因此保留測量；後續3857 tile benchmark尚未開始，已取消，不以其他3D測試代替它。

輸入是使用者指定的原GeoPort TIFF，以唯讀方式開啟；所有輸出只在新事件專案忽略目錄`.local/raster-feasibility/`。原檔的大小、mtime_ns及SHA256在前後核對完全不變。

## 輸入與環境

- TIFF：203,615,886 bytes／194.18 MiB；10,143×13,590，137,843,370 pixels，Byte RGBA四band，EPSG:3826，0.1 m/pixel。來源LZW／Predictor2、逐列strip、無overviews，非COG。
- 完整RGBA解碼陣列約551,373,480 bytes／525.83 MiB；本測試沒有呼叫全幅`.read()`。
- macOS14.3.1／arm64；Python3.11.0、rasterio1.4.3、其內含GDAL3.9.3、rio-tiler7.9.2。另有GDAL CLI3.11.4，但**本次轉換用rasterio內含的3.9.3，不混稱CLI版本**。
- 同時只執行1個轉換；GDAL cache限64 MiB、NUM_THREADS=1。原始碼透過GDAL COG CreateCopy分塊寫出，Python未建立全幅像素陣列。讀取檔案hash可能讓OS頁面快取變暖，未清除磁碟快取。

## 量測結果

| 指標 | 實測值／限制 |
| --- | --- |
| 程序wall time | 19.14秒，含Python啟動、import、轉換及檢查，不是純COG函式時間 |
| user／sys CPU | 19.91／0.97秒，來自macOS `/usr/bin/time -l` |
| maximum resident set size | 309,608,448 bytes／295.27 MiB，含Python與載入函式庫，不是GDAL單獨用量 |
| peak memory footprint | 240,110,208 bytes，macOS另一統計，不能和RSS混用 |
| 輸出COG大小 | 465,682,681 bytes／444.11 MiB |
| 結構 | COG、LZW、512×512 blocks、overviews 2/4/8/16/32 |
| CRS／定位／Alpha | EPSG3826與GeoTransform不變，Red/Green/Blue/Alpha四band保留 |
| 無損局部檢查 | 四角與中心共5個64×64窗口，RGBA逐byte與原圖相同；不是整幅逐像素驗證 |
| 原檔完整性 | size／mtime_ns／SHA256皆未變 |
| 3857 256×256 tile時間／記憶體 | **未量測**；依最新停止指示取消後續步驟 |

測試程序完成COG寫出後，最初檢查用`str(ColorInterp.alpha)`判斷enum，得到數字字串而誤報AssertionError、程序exit1。該次量測因此是**部分基準，不能標成整套benchmark通過**。隨後只讀打開產出，改查enum的name與metadata，確認上表COG／CRS／Alpha／5窗口都成立；這段沒有重跑轉換或改原圖。純轉換函式的計時JSON在斷言後未寫出，故不推算更精確數字。

注意：原GeoPort的29,912,613-byte（三band）顯示副本實際使用**YCbCr JPEG quality85**，是有損RGB顯示副本；不能把28.53 MiB當成保留無損RGBA的估計。本次LZW COG未額外啟用predictor，且新增overviews，結果比原檔大；這不代表所有COG都必然變大，也不承諾轉換一定縮小。以本次結果估原檔＋COG約638.29 MiB／期、兩期約1.25 GiB，另加暫存／備份。未測其他壓縮設定，停止後不再追加工作。

## 可重現指令（僅文件，不代表現在要執行）

於新事件專案根目錄，先確認輸出不存在或另取新檔名；原檔永遠只讀。相同已安裝Python環境：

```bash
mkdir -p .local/raster-feasibility
/usr/bin/time -l python3 - <<'PY'
import rasterio
from rasterio.shutil import copy
source = '/path/to/your/georeferenced-orthophoto.tif'
target = '.local/raster-feasibility/preserved-rgba-cog.tif'
with rasterio.Env(GDAL_CACHEMAX=64*1024*1024, GDAL_NUM_THREADS='1'):
    copy(source, target, driver='COG', COMPRESS='LZW', BLOCKSIZE=512,
         RESAMPLING='AVERAGE', BIGTIFF='IF_SAFER', NUM_THREADS='1')
PY
```

實際使用的ignored `benchmark.py`另含hash／metadata與窗口檢查；`conversion.time.txt`保存time及原始斷言訊息，`post-validation.json`記後續唯讀驗證。這些紀錄可供復核，不加入Git或發布影像。若未來恢復tile基準，必須以該COG的實際影像中點轉WGS84後計算3857 XYZ，不能使用先前CORONA的研究視窗冒充正射影像範圍。

## 對部署能證明與不能證明的事

本機證明這張圖可由外部GDAL產生保留定位與Alpha的COG；不能證明免費Worker有相同CPU、記憶體、檔案系統或原生函式庫，也不能證明上傳後即時顯示、網路Range讀取及TiTiler的完整路徑已通。R2瀏覽器直傳的網路可行性、儲存額度與影像運算是不同問題，費率及限制以Root查證的官方資料為準。

若未來恢復，技術上仍建議Cloudflare前端／輕控制面、原檔直傳儲存、獨立GDAL/影像服務、metadata入DB；實際上傳與計算方案尚未選定，這輪保持不實作。
