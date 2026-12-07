# 2D 導覽換筆取景

## 行為

- 首次閱讀仍前往真實紀錄位置，預設 zoom 16.5；後續保留使用者的閱讀 zoom。
- 成功閱讀後切到另一筆紀錄，若目標距目前中心不超過一個地圖寬度（目前 zoom 下的 CSS px），先在目前真實中心拉遠 0.75 級（0.3 秒），再前往目標位置及原閱讀倍率（0.85 秒）。共用座標的不同紀錄也適用。
- 第一段倍率受地圖最低 zoom 約束。必須真的到達第一段中心與倍率，才可開始第二段；Reader 只在最終位置誤差不超過 1 CSS px、倍率誤差小於 0.001 後提交。
- 最低倍率限制使拉遠段無效時直接略過；不執行沒有實際倍率變化的裝飾段。
- 遠距離保持 Leaflet 原生單段飛行，時長 0.85–1.4 秒。首次、同一紀錄重選、減少動態效果、3D 隱藏地圖不加額外拉遠段。
- 同一紀錄已在目標位置及倍率時不重飛。不同紀錄不可因共點而略過過渡。
- 兩段共用既有 4 秒定位上限；快速換筆、取消、切專案、拖曳及卸載沿用最新意圖與實例守門，不能在取消後啟動第二段或提交過期內容。
- 兩段中的使用者手動相機操作取消這次過渡；逾時只停止仍屬這次過渡的動畫，不停止使用者接手的新動畫。第一段實際完成若已超過期限，不得再啟動第二段。
- 不改 wheel controller、官方來源、16.5 常數、3D 動畫或 Reader 內容。

## 驗證

真 Leaflet 相機測試只觀察公開 flyTo、moveend 與實際中心／倍率，不捏造完成事件。

- [x] RED：共點及近點的不同紀錄缺少兩段過渡。
- [x] GREEN：共點／近點兩段、第一段不提交 Reader、同 id 不重飛。
- [x] GREEN：事件與調查歷程、手動 zoom 12／16.75、遠程單段。
- [x] GREEN：reduced motion、3D 隱藏 Leaflet 同步保持原行為。
- [x] GREEN：快速換筆、關閉取消、兩階段真 wheel 中斷與 4 秒期限。
- [x] 既有歷程 10 例與獨立 review。

既有實際 App 3D 測試沿用 Root 的最後雙 runtime 整合驗證，不新增 3D 動畫功能。

## 證據

- 第一輪 12 例：7 RED／5 PASS，缺失為共點沒有 flight、近點只有單段及缺少可取消的 context。實作後 12／12 GREEN。
- 舊 history-session 回歸先抓到初次定位的 movestart 相容性；取消監聽限縮至新增 context 過渡後恢復，沒有改動舊測試。
- 追加真 RAF 阻塞 4100ms／3500ms 的 2 RED，分別證實逾時後不應啟動第二段、逾時取消不得留下仍在移動的第二段；截止守門及 public stop 修復後 2／2 GREEN。
- 最終 guide-motion 16 例＋history-session 10 例：26／26 GREEN（1.3 分鐘）。
- annotation_ui 獨立 16／16 GREEN（55.6 秒），相機階段、真到點、取消與 listener cleanup 無未解 P0／P1／P2。
- 完整輸出保存在本機 ignored `.local/guide-motion-{red,green,deadline-red,deadline-green,final-green}.log`；未改 wheel helper、16.5 常數或 API。
