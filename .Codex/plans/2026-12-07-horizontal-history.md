# 橫向履歷與地圖閱讀修正

- [x] 保留d5b4e19雙CI綠燈基準，讀AGENTS／程式，實際操作參考網站，整理H01–H07規格。
- [x] 橫向時間軌、分段操作、描述字級與手機預算，先RED後GREEN。
- [x] 普通照片幻燈片、觸控／鍵盤／錯圖競態，先RED後GREEN。
- [x] 調查三階段閱讀序列及pending相機完成才讀，先RED後GREEN。
- [x] 圖磚結束後更新、精簡比例尺與真相機動畫，先RED後GREEN。
- [x] 點選不彈地圖視窗，時間軌加強選取高光，先RED後GREEN。
- [x] 三位子代理交叉檢核，修正具體問題至無未解重要finding。
- [x] 主代理原生瀏覽器驗收，保存桌機／手機亮暗與操作截圖。
- [ ] 最新單元、雙後端瀏覽器、建置／內容檢查、GitHub CI及移交文件／ZIP更新。

所有人共用工作樹，保留他人修改。Root負責workspace與scrollguide；annotation_ui負責App/Timeline/Tour/rail及CSS；domain_backend負責Reader/照片；webgis_expert負責map/layers/scale。正式站與資料唯讀，QA與測試DB分離，無TIFF／R2／新付費服務。

12/7 核心證據：Root workspace7＋scroll-settle2 GREEN；UI rail8/四viewport真Reader GREEN；照片/Reader獨立11 GREEN與跨紀錄touch P2關閉；GIS raster23 GREEN/2明示live skip，底圖遠距保留原生途中取圖以避免候選31空白frames；3D pending hidden-map同步真RED已以禁隱藏2D動畫修2target GREEN。H08 popup/高光與Reader連續鍵盤focus最後收斂中，首次全套161pass/4fail/4skip的三個舊selector已定向修，3D真P2已修，仍須最終完整回歸。


H09 最新追加：
- [x] 先建立模式分離／退出保留上下文／未存稿保護失敗測試。
- [x] Root：workspace模式狀態、行為保護與退出；annotation_ui：App／Timeline／模式CSS／MapLayers建立入口。
- [x] domain_backend：既有寫入／Reader測試明確進入適用模式，保持驗證強度。
- [x] webgis_expert：地圖／標註／圖層測試適配模式與獨立唯讀標註檢查。
- [ ] 新模式交叉審查、實際瀏覽器驗收、最新完整回歸與移交。


H10/H11與最後收斂：
- [x] 名稱checkbox真table，時間軌128px／卡片116px、卡片未加寬；相關資訊字級14／16／18，手機保留可見地圖與Reader。
- [x] 依使用者最新決定刪除ScrollGuide及專用settle案例；原story/UX改真被動捲動零相機／零Reader／零寫入斷言。
- [x] 共用CSS在App前匯入，先取得模式／分類／primary外觀完全相同的RED，再恢復正確layer順序。模式及分類可辨、亮暗對比通過。
- [x] 真RED/GREEN關閉未存稿、慢save、pending閱讀切mode、KML parse跨mode、rename重設、projectcoords繼承marker及resize地理中心漂移。
- [x] 最新UI71/71、GIS33/34含1live skip，raster12/13含1live skip；Root directguards2/2。全部後續完整結果另列DELIVERY，不以分批冒充全套。
- [x] 主代理原生瀏覽器guide/edit、table、照片、半可見卡片首次click、三階段調查、真3D閱讀無popup與回2D有效12磚驗證。暫時viewport已reset，截圖全為明示本機QA。
- [ ] 凍結source雙runtime全套、最新CI、README/逐頁表/交付ZIP與private main同步。


遠端47728216642補充：Worker193PASS/3初次Reader phase等待過早/4既有live skip，Node在15分鐘整體預算取消。三個錯誤context pending、隨後PNG正確header，受控真6秒RAF(無fakeevent)復現舊header5s RED、真相機target/zoom誤差0。helper局部先等busyfalse(15s有界)再原header5s；新增reader-phase回歸使全套201。CI整體20min及逐例輸出，非延長單個assert或來源timeout；無產品／API變更，最終雙CI仍待最新run完成。

補充定向GREEN：Node原3＋controlled共4/4 13.7s、Worker4/4 24.2s，獨立GIScontrolled1/1 7.3s；全程真camera到達誤差0/0，產品source完全不改。單元141/141、201case collection config語法通過。
