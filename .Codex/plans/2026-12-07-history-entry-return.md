# 歷程入口返回修正

## 成功條件與步驟

- [x] 確認僅修 EventTour 入口及必要 prop 綁定，保留 workspace／相機／分類／日期。
- [x] 四個真 UI 新案例先 RED：返回、關閉、空研究分類、日期空集合。
- [x] 非 reader 固定雙入口，各依 date-aware hasEvents／hasInvestigations 啟用；移除未用 prop。
- [x] 新舊 history-navigation 9/9 與必要 6/6（11個不同案例）GREEN，Node24 build／diff check 通過。
- [x] domain 獨立六項 6/6 GREEN，唯讀 review 無 P0／P1／P2；已記錄並維持 freeze。

## 注意

不改 GIS locateEvent／guide-motion、wheel controller、原專案或 QA 5199／8859。其他代理同時工作，保留全部既有變更。
