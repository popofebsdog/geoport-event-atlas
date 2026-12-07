# 導覽過渡與退出入口

- [x] 比對參考站公開app.js與content.js：850ms且逐章zoom/bearing不同；本輪保留2D北向與最終手動比例，以近點上下文縮放增強辨識。
- [x] GIS：guide-motion SDD＋12真相機RED→最小locateEvent staged transition→GREEN，保持sameid/reducedmotion/minZoom/hidden3D與4s取消邊界。
- [x] annotation：EventTour固定雙入口，調查返回/關閉/空分類/日期範圍真UI RED→GREEN，不清分類日期視角。
- [x] 獨立交叉review（guide16／entry6）、Node/Worker各49整合及141單元、建置4.21s、前端原生導覽/返回驗收。
- [x] 更新文件／PR #2與移交ZIP；完整遠端CI以PR最新檢查為準，未自動合併或部署。

wheel版本bc826dc已完整收斂：141單元、Node/Worker各52pass/1既有live skip，獨立15pass，真持續wheel23.69%→90.32%，不再改其helper。本輪GIS owns workspace locateEvent+guide-motion tests/spec；annotation owns EventTour+history-navigation tests/entry spec及必要App/Reader無用prop移除；Root owns其它既有tests/docs與整合，勿相互覆蓋。正式站/API/資料不更動，TIFF仍暫緩。
