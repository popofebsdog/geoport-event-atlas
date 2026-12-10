# 修正首頁無作用的3D切換

## 規格與成功條件
- [x] 正式站唯讀重現：首頁勾3D，radio變更但無TerrainView或MapLibre canvas，仍為2D。
- [x] 根因：RegionOverview的MapLayers沒有terrainMode/update綁定，未掛TerrainView。3D不依賴管理金鑰。
- [x] 空專案清單仍能從首頁切到真正DEM 3D，顯示狀態、指北針與返回2D。
- [x] 有專案時在3D及清單都能開啟專案；不誤作事件閱讀。
- [x] 返回保留中心／比例、有效2D圖磚；切換取消pending滾輪與選點，建立專案先回2D。
- [x] 地質／等高線維持2D限制；離開首頁正確清理scene與監聽。
- [x] 先失敗測試再實作，驗證專案原3D流程、全單元與建置；真實瀏覽器驗證本機公開圖資。
- [x] 更新修正與驗收文件；不部署、不改金鑰、不動另一GeoPort聊天的未提交工作。

## 實作順序
1. 增補首頁整合與專案符號測試，記錄RED。
2. RegionOverview懶載共用TerrainView、綁定模式與地圖實例，加入返回與選點處理。
3. TerrainView支援首頁專案點及鍵盤入口，純資料轉換保持有效WGS84與現有專案3D語意。
4. 契約、DEM／基本與衛星、重複2D/3D、WebGL失敗、手機及清理回歸；獨立本機API資料庫及連接埠。
5. Sub agent檢核修正到收斂，整理結果。

## 金鑰調查
使用者確認要查原金鑰失效原因，不要求更換。核對正式前端的API來源後，使用本機原存金鑰呼叫正式站唯驗證端點，HTTP200、ok:true；原存金鑰仍有效。秘密只在記憶體與目標API之間傳遞，未寫入輸出、命令參數或文件。
程式沒有輪換功能；前端key僅記憶體，refresh會清空，Node/Worker/local/production可有不同設定。未取得當時輸入值及錯誤畫面，無法斷言那次失敗的直接原因；不將來源限制／人機驗證／網路錯誤當作金鑰變更證據。

## 檔案與檢查
修改限來源Atlas：RegionOverview.vue、TerrainView.vue、lib/terrain.js、terrain-integration.css與對應tests/docs。
現有Node標準測試、Playwright terrain整合測試、Vite build；自動化與手動瀏覽器使用獨立8899／5240、私有.local測試資料。保留既有Node/Worker API及權限。

## 結果
173單元通過；terrain兩套瀏覽器測試17通過、2選用live case未啟用；Vite建置成功。另以本機5242的真實AWS DEM與Esri影像完成3D載入、放大及返回2D的人工瀏覽器驗收，無console error。檢核者domain_backend、annotation_ui、webgis_expert已回覆；收合清單的中心漂移與canvas點選覆蓋缺口均已修正、複核收斂。詳細證據與限制見docs/overview-terrain-verification-2026-12-10.md。

## 發布授權與後續
使用者後續明確指示「推正式站」，原本的本機階段已結束。發布先走PR的Node／Worker完整CI，再合併main、核對來源樹並僅部署Cloudflare Pages；不重新部署未變更的Worker或修改D1／Secrets。最後以正式瀏覽器驗3D、放大及返回2D，更新公開Release的移交ZIP、來源版本、檢查碼與驗證紀錄。各步最終結果以handoff-2026-12-10的Release附件為準。
