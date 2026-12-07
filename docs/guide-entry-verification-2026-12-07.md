# 導覽過渡與返回入口驗收（2026-12-07）

| 使用者問題 | 修正與原生操作結果 |
| --- | --- |
| 導覽跳點不夠明顯 | 2D不同紀錄的近點／共點先在原真中心拉遠0.75級（0.3秒），再前往真位置與原最終倍率（0.85秒）；遠距單段0.85–1.4秒。同筆重選不重播，手動倍率、reduced-motion與3D同步保留。 |
| 調查歷程返回後只剩調查入口 | 瀏覽區固定保留「事件歷程／調查歷程」，依各自日期篩選結果啟用。返回、關閉及空分類均保留分類／日期／專案／相機，不以重設分類繞過問題。 |
| 換筆時內容先跳、相機仍未到達 | Reader只在最終位置誤差≤1px且倍率誤差<0.001後提交；第一段結束不提交內容。快速換筆、手動滾輪、關閉及4秒逾時均清理後續段落。 |

[參考站app.js](https://yanzi-gorge-story.a0979310017.chatgpt.site/app.js)的focusEvent為850ms，章節另有各自zoom／bearing；本專案保留2D北向與最後使用者倍率，以短暫上下文取景增強換筆辨識，沒有複製該站案例座標或內容。

## 測試證據

- 導覽SDD：[過渡合約](specs/2026-12-07-guide-motion.md)。16項真Leaflet測試及原10項history-session共26/26通過，獨立16/16通過。共點／近點先取得RED；另以真RAF阻塞重現逾時後仍啟第二段、取消後殘留飛行，均RED→GREEN。
- 返回SDD：[雙入口合約](specs/2026-12-07-history-entry-return.md)。新增4項真UI RED→GREEN；新舊history-navigation 9/9通過，必要All／Data三階段閱讀helper先RED再改語意選入口；獨立6/6通過。
- 最終整合：Node與Worker各49/49通過（guide-motion、history-navigation、history-session、reader-pending、tour、reader、all-records）；141單元通過；Vite建置成功4.21s、差異檢查通過。
- 全瀏覽器套件現為243案例，本輪未在本機重跑整套；完整遠端以[PR #2檢查頁](https://github.com/popofebsdog/geoport-event-atlas/pull/2/checks)為準。上一版完整CI未通過項另記於[滾輪驗收](zoom-response-verification-2026-12-07.md)。
- CI總工作預算20→25分鐘：上一版210案例Node整體已用18分53秒，本輪增加到243例並含真兩段動畫與4秒邊界。此為整體工作時間，單次斷言、來源15秒及定位4秒期限保留。

## 原生瀏覽器證據

使用原有獨立本機QA專案（9筆紀錄、測試照片／GIF），未改動其資料。調查返回後仍選中現地調查，雙入口可見；可直接改進事件歷程。事件A→同位置事件B的過程：200m上下文時仍保留A內容與pending提示，回100m才顯示B，日期／高光正確。

![調查返回後雙入口保留](images/guide-entry-qa/returned-investigation.jpg)

![共點換筆的過渡，舊內容保留](images/guide-entry-qa/context-transition.jpg)

![最終到點後才顯示新紀錄](images/guide-entry-qa/guide-arrived.jpg)

本輪沒有修改API、正式資料、3D動畫、帳號權限或TIFF範圍。此處記錄公開前的本機驗收；後續發布狀態見[雲端服務與Release驗證](cloud-release.md)。
