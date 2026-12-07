# 地區專案總覽滾輪過快

- [x] 接收正式網站實測，保留已發布main78a747a／handoff-2026-12-07作前版基準。
- [x] 建立行為規格與獨立分支，分配產品／測試／依賴檢查與獨立review責任。
- [x] 真trusted wheel重現微輸入放大與一般幅度過大，先取得RED。
- [x] 最小調整總覽選項，保留共用即時相機及專案政策；原測試與新行為GREEN。
- [x] 總覽取景、返回、重新同步與Node／Worker回歸、獨立review收斂。
- [ ] 完整CI綠後合併main，發布並用正式瀏覽器確認幅度。
- [ ] 更新公開移交附件，記錄新commit／CI／部署與檢查碼。

domain_backend owns RegionOverview與map-zoom-input；webgis_expert只讀檢查精確依賴；annotation_ui獨立review／必要反例；Root owns規格、文件、Git／CI、部署及移交。所有人不是單獨工作，不回退他人編輯；仍不做TIFF上傳／顯示。
