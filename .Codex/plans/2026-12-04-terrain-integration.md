# 真3D地形接入主工作區

依據：docs/specs/2026-12-03-feedback.md R13、2026-12-04-workspace-ux.md U04/U05。架構里程碑 b4614c8 已完成；Root當時暫交App.vue、TerrainView/terrain.js及專屬CSS與terrain-integration驗收所有權，完成後App已歸還Root。其他檔案不回退、不修改workspace/records樣式。

- [x] 讀App、TerrainView、既有terrain單元/瀏覽器harness與UX規格。
- [x] 擴主App integration先RED：預設2D、WebGL不支援fallback、真DEM、底圖、visibleEvents/classification/focus、displayFeatures/hidden、WMS3D停用、手機、退出與切專案dispose。
- [x] 最小App lazy/key接線；Leaflet保留尺寸，退出恢復；必要Terrain生命週期修正有對應RED。
- [x] 独立8794/5194 Chromium GREEN（不啟停其他server）、Terrain單元與harness回歸。
- [x] 截圖人眼檢查、更新紀錄並歸還App給Root，接受交叉review後複驗。

2D與3D相機同步使用既有Leaflet/MapLibre，DEM仍為已查證AWS Mapzen Terrarium來源，不增加框架或key；3D只閱讀，不把外部WMS假裝成地形圖。資料依Root visibleEvents、showAnnotations與displayFeatures。

## RED→GREEN及實測
- 先跑原App terrain-integration：3D region不存在，確認RED後才接App。
- 新增主畫面真WebGL/DEM、分類與日期、focus/關聯/hidden、2D WMS禁用/恢復、雙底圖、390px、Reader等半幅resize、退出後實際標點、直接換專案與回總覽dispose。
- 捕捉MapLibre快速換底圖「There is no tile manager with ID imagery」RED；保留兩底圖source cache只換layer，ready檢查active source後GREEN。
- 原popover擋fallback按鈕RED→MapLayers watch terrainMode關選單GREEN。
- 人眼檢查mobile截圖發現copyright遮羅盤，DOM hit-test false RED→Terrain專屬CSS留左控制欄GREEN。
- 獨立integration 3/3、純terrain/map-context 9項GREEN、unit/CSS5項GREEN；顯式live驗證高程686.2547533583441m、imagery與DEM均loaded、pitch55、exaggeration1。
- 使用原playwright.config的標準Node 5175/8788重跑terrain-integration/map-simplicity 4/4 GREEN（22.2s），不據此宣稱整套已通過。
- ImageComparison/Reader唯讀交叉review及其3項browser GREEN，未見P0/P1/P2。
- Vite正式build到/tmp/atlas-terrain-build成功；MapLibre維持lazy chunk。App已歸還Root，不再修改。

## 共享座標測試等待條件收斂

- 原terrain.spec以全圖rendered feature數量判斷兩筆共用座標已就緒，六次重現四次通過／兩次失敗；診斷時全圖已有survey與simulation，但共用點實際僅有survey。
- 僅修測試：等待共用點的queryRenderedFeatures確實包含兩個不同id，再真canvas點擊，明確驗兩個獨立閱讀選項並選取simulation；無sleep、無retry、未改production。相同六次全部通過，標準Worker環境另單例通過。

## PDF第8頁獨立劈理結案（2026-12-04）

- [x] 先以真Leaflet／Vue harness確認缺獨立checkbox的RED，再加入獨立D303圖層；保留不連續面WMS原名。
- [x] 與後端核對固定地質雲Discontinuity端點、真Point及Direct/Angle契約；Node／Worker共用受限API，不把D203或Discontinuity50當劈理50K資料。
- [x] 官方比例尺未提供、方向語義未證實，均明示；符號只顯原Angle，提示保留Direct/Angle，不推定走向或傾向。空白不代表無劈理。
- [x] 覆蓋來源／筆數／透明度／empty／error／retry、2D可開與3D停用；pan/zoom、快速開關、遲到回應、忽略abort的transport、deadline重試與destroy清理皆有測試。
- [x] 真官方自然視窗540筆D303實際出marker，再移大曼空資料且0marker；自然視窗半形Note括號差異由後端先RED後NFKC修正。瀏覽器5/5（含live）、既有地圖回歸8 pass／1 live skip、後端11/11；獨立代理另4/4非live通過，交叉review無未解P0/P1/P2。
- [x] Root在隔離本機8859／5199實際操作確認15筆，點Angle44顯Direct110／Angle44原值並截圖；未改Root QA資料或端口。來源與限制完整記錄於docs/geology-source.md。

本輪獨立圖層與文件已完成；production、tests及本文件接續freeze，沒有新增TIFF上傳或正射比較功能。

## 最終分類符號（2026-12-06收尾，取代獨立圖例）

依使用者最後指示，四類真符號整合進上方分類按鈕，沒有獨立圖例、收合按鈕或圖例捲動區。Root負責App接線／全部篩選，本子任務不改shared分類。先驗舊tabs缺SVG的RED後新增RecordKindIcon.vue，Root原子移除舊footer再接新component，最後刪除舊MapRecordLegend與其CSS。

- [x] 單icon根為20px SVG、無span wrapper（不受手機hide count span影響），沿timeline.recordVisual共用四類形色；「全部」沒有虛構第五符號或統計。
- [x] 圖形旁保留shared類別文字，SVG為decorative以免重讀。手機沿既有單列分類導覽水平移動，不另佔地圖高度。
- [x] 必要手機Reader北箭頭／比例尺避位移入map-context.css；Reader map row回260，Reader min280未降低。
- [x] record-legend測試3/3 GREEN：真App四tab形色與2D分類、實際MapLibre同類篩選、手機亮暗／Reader north/zoom/drawing hit-test與無footer、Reader不超底。

## 返回2D黑幕、3D指北針與寬範圍診斷

- [x] 真原生衛星／DEM重現dark Reader→3D→2D黑幕：Vue的#map動態class覆寫Leaflet imperative classes，已載tile寬度變0。先RED後把動態class移到Vue自有wrapper，#map完全交Leaflet管理。
- [x] 新3D指北針沿既有NavigationControl，加入明確旋轉N／紅北箭頭及中文label；keyboard／click回正北但保留pitch，無重複zoom控制。先RED後GREEN。
- [x] 原生外部來源5項GREEN，包含Reader展開隱藏／手機tab／多次往返／快速mount即退出及route disposal；檢查真tile寬度、可見範圍與原始Leaflet classes，不只看按鈕存在。
- [x] 對「3D不能顯示」追加寬範圍原生來源診斷：Leaflet bounds23.946–24.921／120.531–122.179，zoom10轉MapLibre9，衛星及基本各57回應、無失敗／非200／scene error，皆ready。Root當時Chrome與IAB同專案亦ready；未能重現便不作無據修正，既有失敗／逾時返回2D保留。12/04實測不冒稱12/06重新打過來源。

## 地圖縮放閃爍與連續輸入（非PDF文件縮放）

- [x] 先trace：2D quarter跨raster層級14.25→14.5，events僅1組／record markers未重建，但zoomAnimation:false hard reset全清tiles。原生ArcGIS44frame有2空白，pending新層時43frame有41空白。不是先假定重複監聽。
- [x] RED驗新層pending仍需保留已畫父tiles；改原生zoom animation後button／wheel及WMS父層保留、native54–55frame零空白。未加任意debounce或停動畫掩飾。
- [x] 新增CSS zoom中destroy立即remount的RED抓到Leaflet250ms fallback讀已刪pane；以public zoomanim／zoomend先釋放workspace／圖層，再於原生transition完成移除舊map，未patch私有method。
- [x] 獨立D303也先RED：原movestart清光真點。保留地理點到新查詢，隱藏舊count，按穩定id調和；empty／error／off／detach仍清。late response guards未放寬。
- [x] 連續6次／120ms真mouse輸入RED：button僅接受2/6、小wheel遺失半數。最終於setup先依設定的zoomDelta準備62.5ms quarter transition，不能等zoomanim中才改（內部proxy／raster reflow可能已啟動第一輪250ms）。使用公共map事件量測，不新增input佇列或debounce；button到精確15.75、小wheel也6/6到精確目標，各12個start/end。本機最終max frame gap約50／47ms，不宣稱等同其他機器性能。
- [x] 明確移除診斷本身的干擾：向proxy註冊標準DOM transitionend會讓Chromium抑制Leaflet的webkitTransitionEnd派送，製造額外250ms等待。此點由domain依Chromium primary及真App public-event實驗確認；active regression不留這個listener、不用DOM bridge或私有method。6次輸入及精確目標斷言未放寬，原失敗log保留。
- [x] domain另重現真A專案zoom中hash導航B，heading／data已換但B camera被Leaflet忽略。先active RED，新增單一latest camera intent，公共zoomFinished套用；workspace fit／locate保留map／project／focus守門，destroy取消pending。新增正常A→B、A→B→C latest及overview取消的真App測試，沒有任意timeout排程camera。
- [x] terrain integration原card入口已改用共用readRecord，保留真tour／Reader流程與實體控制斷言；動畫相關舊同步assert改等待實際zoom／scale／transition狀態，未刪驗收。

2026-12-06最後必要整合：map-zoom與真hash navigation 9/9 GREEN（含原生影像54frame零空白），新分類Icon真App3/3 GREEN。代碼、測試與文件接續freeze，交domain有限獨立複驗及Root fresh雙runtime／建置／CI；不把較早有失敗的完整suite當成最終綠燈。

最終仍不包含已暫緩的TIFF上傳／正射比較。後續整套雙runtime、build／CI與逐頁表由Root收斂；本代理只補必要整合回歸，完成後freeze。
