# 導覽近景與外部網站驗收（2026-12-07）

本輪在獨立新專案修改，使用另外建立的本機QA資料；截圖座標僅為測試位置，不是燕子口事件位置。沒有部署原站、搬移正式資料或新增TIFF功能。

## 導覽取景

最新追加：使用者要求再拉近一些，首次16→16.5（再近約1.41倍）；以下16的截圖與量測保留為上一版驗收紀錄。最新縮放處理見[連續縮放規格](specs/2026-12-07-zoom-response.md)。

實際操作[參考故事網站](https://yanzi-gorge-story.a0979310017.chatgpt.site/)，總覽比例尺300m約60px，進入章節後100m約49px。據實際地面解析度，將兩種歷程首次Leaflet zoom由14.5調到16（臺灣約2.2m/px），線性取景近約2.83倍；不照抄不同地圖引擎的zoom數字。

新一輪事件／調查歷程初次使用16；使用者手動改成12或16.5後，後續跳點保留該比例。退出再進入另一次歷程才重取16。同座標且同縮放不重飛；等待、取消及快速下一筆仍只在真實相機抵達後提交Reader。

原生瀏覽器看到首次近景200m約92px；手動放大後100m約65px，換下一筆保留。新一輪調查歷程恢復首次200m視野。

## 外部網站驗收表

| 情境 | 驗證方式與結果 | 結論 |
| --- | --- | --- |
| 一般HTTPS網頁 | 真實瀏覽器載入example.com的實際多語內文，而非只查iframe網址 | 可嵌入 |
| 使用者提供的故事網站 | 真實iframe顯示內容、下一段切到第2章；展開／縮回閱讀區保留章節；重新同步再選同筆仍在第2章，無誤載入提示 | 可嵌入並操作 |
| HTTP原網站 | 真實來源連線及本機Reader檢查；Reader明示HTTP，提供原網站連結，不放入iframe | 依既有規則外開 |
| 已知限制來源 | NCDR實際回應含SAMEORIGIN及frame-ancestors self；產品提供來源入口 | 依來源限制外開 |
| 未知網站禁止嵌入 | 受控X-Frame-Options DENY／CSP none，真瀏覽器拒絕frame；「網頁無法顯示？」中的原網站入口可用 | 正常保留外開選項；無法保證自動辨識封鎖 |
| 來源回404 | 受控真瀏覽器顯示來源404頁，不捏造資料 | 由來源呈現錯誤，可外開 |
| 來源未回應 | 先RED證明無限載入；改為12秒後中性「來源回應較慢」，可重新載入或開原網站，iframe保留 | 已修正 |
| 慢速後才載入 | 受控真網路回應晚到，實際iframe內容出現後消除提示 | 通過 |
| 重新同步同筆 | 真API更新描述、重新同步及同筆重選；web／手動重載後Drive保持原DOM、版本與完成狀態；等待／慢速狀態保留原期限 | 已修正誤轉圈及多餘重載 |
| 換筆、換頁籤、關閉 | 舊iframe load與舊計時不可影響當前內容，離開時清理 | 通過 |

iframe load只代表瀏覽器結束載入，不等於第三方允許嵌入。跨來源規則無法可靠讀取每個被拒絕frame的內容，因此不將逾時寫成「被封鎖」。sandbox仍只允許scripts及same-origin；未新增表單、彈窗或下載權限。Drive測試使用受控回應，未以私人檔案聲稱驗證所有實際分享權限。

## 測試證據

- SDD：[H12](specs/2026-12-07-horizontal-history.md)、[外部網頁生命週期](specs/2026-12-07-embed-loading.md)。
- TDD：首次近景4項RED→10項history-session GREEN；慢速提示3項RED→GREEN；同筆同步3項RED→GREEN。
- Node：141項單元全通過；history-session 10項通過；Reader、iframe、Drive、PDF、照片與pending必要組18項通過；Vite建置成功。
- Worker：history-session／既有iframe／Reader／terrain-integration／tour 25通過、1項既有live略過；最終iframe／Reader／Drive／PDF／完整照片組15通過，pending另6項通過。不同執行組有重疊，不加總成不重複全套。
- 獨立Reader複驗：原同筆同步失敗反例1項及新iframe案例6項全部通過，無未解P0／P1／P2。
- 獨立GIS複驗：10項history與真App WebGL事件／調查2項通過。首次Leaflet16／MapLibre15；手動MapLibre15.5同步Leaflet16.5，下一筆保留；回2D圖磚有真實物理寬度、中心偏移0px、閱讀內容保留。使用真正引擎和受控DEM／底圖，不將fixture當即時來源可用性證明。
- 本輪為上述相依範圍驗證，沒有將上一輪201案例完整CI冒稱為本次新程式的完整CI。程式與證據已上傳[PR #2](https://github.com/popofebsdog/geoport-event-atlas/pull/2)，遠端完整結果以[檢查頁](https://github.com/popofebsdog/geoport-event-atlas/pull/2/checks)為準。

## 原生操作截圖

![真實故事iframe，同筆同步後保留第2章](images/closer-guide-qa/reference-synced-iframe.jpg)

![手動放大後換下一筆，保留近景並顯示真實HTTPS內文](images/closer-guide-qa/example-live-iframe.jpg)

![HTTP來源提供原網站入口](images/closer-guide-qa/http-original-link.jpg)
