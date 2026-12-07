# 返回導覽後保留兩種歷程入口

## 問題

右側 EventTour 以目前資料分類決定主入口，調查歷程返回後保留現地調查／模擬與分析／研判成果分類，因此事件歷程按鈕消失。退出不應藉由清空分類、日期或重設相機來修正。

## 行為合約

- 非閱讀中的 EventTour 固定顯示「事件歷程」「調查歷程」兩個入口，分別發出既有 read／investigate 事件。
- 啟用狀態分別依父層提供的 hasEvents／hasInvestigations；兩者使用保留日期條件的全事件與全調查集合，不以目前分類清單的長度判斷。
- 調查歷程「返回導覽」或關閉 Reader 後，保留原專案、分類、日期與相機；兩入口仍可見且可直接進入事件歷程。
- 調查歷程切到空研究分類後退出，仍保留研究分類，兩入口依各歷程實際資料啟用。日期排除全部資料時，兩入口可見但停用。
- Reader 內上一筆／下一筆及事件／調查 session 隔離不變；移除不再使用的 EventTour recordKind prop 與綁定，不改 workspace、導覽動畫或縮放控制器。

## 驗證

先以真 App 的調查返回／關閉、空研究分類退出與日期空集合四個案例取得 RED，再做最小實作；重跑 history-navigation 舊有分類隔離、手機 viewport 與鍵盤焦點案例。

## 證據

四個新增真 UI 案例均先取得 RED：返回／關閉／空研究／日期空集合缺少事件歷程按鈕（`.local/history-entry-return-red.log`）。修正後 `history-navigation` 新四項與原五項合計 9/9 GREEN（`.local/history-entry-return-green.log`）。

必要 caller 適配亦保留真正 RED：`readRecord` 原先依 `.primary` 挑入口，固定雙入口後調查資料誤進事件歷程，既有 `all-records` 的現地調查閱讀案例失敗（`.local/history-entry-helper-red.log`）。helper 改以時間軸實際 record kind 選擇精確入口名稱，仍經真正按鈕、等待抵達與 Reader 標題／前後筆驗證，不直接操作狀態。

新增四項與既有 All 篩選／Reader、跨三種調查資料連讀必要回歸 6/6 GREEN（`.local/history-entry-regression-green.log`）；共涵蓋 11 個不同案例。Node24 build GREEN（3.52s），`git diff --check` 通過。未更動 workspace／縮放／動畫；domain 另以獨立服務跑相同六項 6/6 GREEN（14.1s），唯讀檢查 Reader 隔離、date-aware 啟用與 helper 精確入口，無未解決 P0／P1／P2；本範圍 source／tests 已 freeze。
