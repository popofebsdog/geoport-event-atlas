# Event Atlas 架構

這是可獨立啟動與部署的事件地圖網站；接手與交付範圍見 [HANDOFF.md](HANDOFF.md)。

## 執行方式

Vue 3 + Vite + Tailwind CSS提供前端；元件script/template與CSS分開，元件專屬CSS透過Vue SFC的style src引用，原有scoped/global作用域不變。

Node.js以Express 5提供真正的Router、middleware及靜態檔服務。Cloudflare保留Fetch入口；兩者讀同一份路由manifest並呼叫相同控制器、業務服務、驗證及資料庫adapter，不另寫第二套CRUD。Node SQLite與Cloudflare D1仍是可選的獨立部署資料來源；不因更換HTTP框架搬移正式資料。

```mermaid
flowchart LR
    UI[Vue元件] --> FE[前端API Service]
    CSS[元件CSS / tokens] --> UI
    FE --> Express[Express Router / Node]
    FE --> Worker[Worker Fetch入口]
    Routes[共享路由manifest] --> Express
    Routes --> Worker
    Express --> Controllers[共享Controllers]
    Worker --> Controllers
    Controllers --> Middleware[驗證 / 權限 / 輸入規則]
    Controllers --> Services[業務Services]
    Services --> SQLite[SQLite adapter]
    Services --> D1[D1 binding]
```

## 檔案職責

| 目錄／檔案 | 職責 |
| --- | --- |
| src/App.vue | 畫面組合與共用工作區提供者 |
| src/components/ | Vue template/script，元件style引用外部CSS |
| src/composables/ | 專案路由、資料同步、表單、地圖與導覽協調 |
| src/services/api.js | 前端API、媒體URL與分頁讀取 |
| src/styles/ | Tailwind、tokens、基礎／版面／閱讀樣式 |
| src/styles/components/ | 單一元件的外部CSS，scoped語意保留 |
| server/node.js | 設定讀取、HTTP server啟停與DB生命週期 |
| server/express-app.js | 可測試Express app factory、middleware與靜態網站 |
| server/routes/express.js | 用Express Router逐一註冊共享路由 |
| server/routes/api.js | method/path/handler及原始路徑識別碼匹配規則 |
| server/controllers/ | HTTP輸入／回應、呼叫驗證與業務服務 |
| server/services/ | 專案、事件、標註、媒體業務與參數化DB操作 |
| server/middleware/ | 共用context、CORS/OPTIONS、admin/challenge、body及JSON錯誤 |
| server/adapters/ | Express Node request與Web Request/Response串流橋接 |
| server/app.js | 不依賴Express的薄Fetch dispatcher，供Worker使用 |
| server/database.js | SQLite migrations與原子batch，提供與D1相同介面 |
| server/validation.js / shared/ | 跨後端輸入、幾何、GIF與交換格式驗證 |
| server/remote-media.js / public-fetch.js / geology.js | 外部媒體與官方圖例服務、安全transport |
| worker/index.js | Cloudflare發佈入口，不引入Node或Express套件 |
| migrations/ | 既有資料表版本變更，不重建資料 |

## 請求流程

1. Node建立固定PUBLIC_URL context；只沿用原始request的path/query，Host或forwarded header不能改變origin。
2. Express `/api` Router沿共用規則處理Origin/OPTIONS與原始路徑，再進精確API路由；控制器負責admin、JSON、輸入與必要的網站驗證。
3. Service處理持久保存與交易，Controller回Web Response，由Node橋接器以串流回Express response；Worker直接回同一Response。
4. API錯誤統一為安全JSON，未知例外不回傳stack；Node靜態檔僅限建置目錄。Node body硬上限與各共用路由上限分別保持既有413／400語意。

前端指令與API URL不變。Express是Node的實際執行框架；Workers不需要也不會模擬Express。兩種執行方式的HTTP契約由同一套測試驗證。

## 介面規則

桌機左側地圖、右側資訊，上方「全部」與四類篩選整合圖例。預設導覽模式；新增模式才顯示寫入入口。兩種歷程互相獨立，唯讀橫向履歷不因捲動切換地圖紀錄。手機保留主要工具可達性。

地圖右上三個入口：「底圖」選一般／衛星；「圖層」只管理標註／地質資料兩頁籤，以checkbox表格切換；「建立標註」開啟繪製及KML／KMZ工具。事件由上方分類與日期控制，無額外圖層開關。

新增／編輯紀錄為三步精靈，最後一步區分網址、照片／GIF與停用TIF。`events.media_description`與主文分開，省略更新保留DB當下值、空字串清除；附件ID、可信MIME與GIF bytes不重編碼。Reader照片幻燈片與GIF分區，補述按純文字呈現，不提供普通照片滑軌入口。

## 保存與重試契約

事件POST／PUT可選`submission_id` UUID；新前端每次邏輯保存建立私有不可變快照，未知結果時沿用相同路徑、內容及識別重試，避免重複紀錄或照片。成功或明確取消後清理；未保存草稿不跨重整保留。

`server/services/submissions.js`計算穩定指紋（排除token／識別及忽略欄位），事件、照片與0008收據同一原子batch提交。相同method／target／內容重播原成功結果；異內容409，刪除後410，不復活資料或覆寫後續編輯。每次仍驗管理權限與可信Origin；首次POST仍驗Turnstile，只有已提交收據可免重複消耗一次性token。收據不含原始照片bytes或驗證token，不由events API公開。舊client無識別仍維持既有契約。

## KML / KMZ

標註 UI 使用 KML 與 KMZ；API 內部維持既有 GeoJSON 幾何，既有資料無須轉檔或重建。KML 2 MB、KMZ 5 MB，ZIP 最多 32 條目、解壓最多 8 MB；單次最多 100 筆、每筆 2000 座標、總 10000 座標，轉換後 API 資料最多 480 KB。先預覽名稱與類型，通過管理員與網站驗證才儲存。

保留名稱、說明、Point、LineString、Polygon 及內環。MultiGeometry 拆成編號圖卡。匯出校正 KML 外框／內環方向，不改寫資料。支援本地Style／StyleMap及平台自訂樣式欄位；匯入時清除外部事件關聯，避免連到其他專案。高程及附件不匯入；NetworkLink、Overlay、Model、Track、Tour 等整份拒絕，不默默遺失圖層，也不下載外部資源。DTD、自訂實體、損壞或不安全的 ZIP 路徑、壓縮炸彈均拒絕。

匯出涵蓋整個專案的有效標註，不受單次匯入筆數限制；超過匯入上限的大檔再匯入時需先分批。專案 JSON 是完整紀錄備份，與地圖標註 KML／KMZ 交換分開。

## 資料與安全

Node SQLite 自動執行尚未套用的 migration，已套用者不重複執行；外鍵與批次交易保留照片、事件、標註關聯。`data/`、`.local/`、環境檔與所有金鑰均排除於 Git。

Node 正式環境不允許 Local Dev 略過網站驗證，HTTP Host 不能改變設定的公開 origin。外部 PDF／媒體經每次 DNS 全結果檢查、IP 固定與 TLS 原站驗證，重新導向逐次驗證。PDF 維持 Range、大小限制及串流；不將私網連線或整份 PDF 緩衝帶到 Node 部署。

以 KML／KMZ 匯入的說明視為純文字，Vue 轉義後顯示，不執行其中的 HTML。原有管理員金鑰不保存到 localStorage，不增加新登入方式。

## 底圖與外部資料圖層

`src/config/externalLayers.js` 是外部服務登錄；`useMapLayers` 管理底圖互斥、外部圖層的開關、串流圖磚載入狀態、錯誤／重試與不透明度。各地圖實例獨立管理自己的 layer，離開時移除 layer 和計時器。可登錄 WMS 或 XYZ URL，不將來源 URL 交給任意後端代理。

第一個來源為官方 1:50,000 臺灣地質圖。WMS 提供 EPSG:4326，由 Leaflet 為目前視窗產生正確的經緯度 BBOX；不把不支援的 EPSG:3857 傳給來源。此影像服務沒有 CORS，僅作顯示，不啟用匿名 crossOrigin 或宣稱可讀取影像像素。詳見 [官方來源與驗證紀錄](geology-source.md)。

底圖使用 radio，基本地圖與衛星影像擇一；資料圖層是可疊加的 checkbox。事件沒有隱藏開關，標註及地質圖預設關閉，地質圖顯示來源、1:50,000 比例尺及不透明度。圖層失敗不隱藏事件，可以重試或關閉。外部資料只在地圖顯示，不儲存到專案、也不加入 KML／KMZ 標註匯出。
