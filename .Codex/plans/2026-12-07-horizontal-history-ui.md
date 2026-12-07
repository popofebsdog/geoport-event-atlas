# 12/7 水平歷程介面

- [x] 唯讀盤點與 Root 參考站確認：地圖下水平軌，左地圖右資訊；保留既有五類篩選與 session 隔離。
- [x] 新增 browser RED：水平尺寸／真翻頁與鍵盤、browse 被動、session 明確按鈕、手機 map/Reader bounds 與控制命中。
- [x] 抽出 HistoryRail／移除右側重複卡片／單筆管理收合；App 接 historyEvents/pendingEvent。
- [x] EventTour 緊湊入口與前後筆、限定描述字級；調整手機可用高度。
- [x] 更新 readRecord 與必要舊 selectors；新測試與相關回歸 GREEN，build。
- [x] domain 獨立 UI 交叉檢核：原rail7獨立GREEN、connected無P2；H08增量只讀複核亦無P0/P1/P2。

Root owns workspace/historyEvents/pendingEvent/橫向 scrollGuide；domain owns Reader 與讀取描述；不得覆寫其變更。無 API／資料格式改動。

## 初輪證據

- `.local/history-rail-red.log`：改production前region不存在，5s真正RED。
- `.local/history-rail-first-green.log`：水平尺寸／無bar／實際翻頁／鍵盤／browse被動，1/1 GREEN。
- `.local/history-owned-round1.log`：49例38PASS/11Reader相機提交取消；已回Root own workspace修，不延長assert。
- `.local/history-rail-round2.log`：等實際Reader heading後mobile兩例正確RED（不能以pending dialog可見冒充已完成）；等待Root修正像素取整到達判定後定向複驗。
- session日期Enter焦點RED已交domain，Reader保留rail操作焦點guard已修；避免修改他owned檔。

## 最後定向 GREEN

- `.local/history-rail-green.log`：7/7（4.4s）。四個桌機／390px亮暗case先等實際Reader heading與aria-busy=false，才驗Reader邊界、map>=140、north/zoom/create命中及描述18/17px、500；另驗passive browse、native水平paging/HomeEnd、session日期焦點及跨三調查stage連讀／回頭。
- `.local/history-owned-failed-subset-green.log`：原11個Reader取消case經Root像素到達修正後先6PASS；5個仍失敗全部共用UX凍結時鐘。
- 真browser時鐘對照：setFixedTime的Date.now在80ms後差0ms；setSystemTime差82ms。installed Leaflet Map.js flyTo以Date.now-start推動畫，固定時鐘使新相機完成合約永不能成立。UX fixture改setSystemTime保留日期而讓時間推進，`.local/history-fixed-clock-green.log`最後5/5（7.7s）。未以reducedMotion或timeout掩蓋。
- 先前38已綠＋定向修復11＋新增Data1皆有GREEN證據；最後整套雙runtime由Root統一執行。
- Node24 build GREEN（4.22s），CSS architecture 1/1 GREEN；原大chunk提示仍存在。
- 已視覺檢視`.local/history-rail-results/`的已commit 390px light與1280px dark截圖。手機Reader bottom835<844，地圖與時間軌維持上方，描述可直向閱讀。

## H08 與最後 selector 適配

- Root full suite 的 locations/navigation 兩個舊呈現斷言，依真流程適配：coords改在Reader紀錄資料展開後核對；手機info先驗管理可達，再點map驗rail。保留所有座標、路由／hash／返回、縮放與專案隔離assert；`.local/ui-final-two-green.log` 2/2 GREEN（4.4s）。
- H08新增亮暗選取可辨性測試：`.local/history-rail-highlight-red.log` 真RED邊框1px≠2px；CSS改完整accent2px邊框＋selection底色＋實色目前選取標籤，無動畫。`.local/history-rail-highlight-green.log` 原7＋新1共8/8 GREEN（5.0s）。原左右／HomeEnd、session日期焦點、mobile Reader已commit、三stage連讀皆保留。
- 交叉review domain Reader：photo-slideshow/pending/reader三檔獨立11/11 GREEN（8.9s），無新P0/P1/P2。GIS已修舊gesture context identity，未重複提報。
- 交叉review加強既有3D Reader測試的`.local`副本，只加實際heading＋aria-busy=false即真RED；原case只看到pending而假通過。已交Root/GIS查定位完成，未改其source/test或宣稱3D已完成閱讀。詳`.local/reader-terrain-committed-review.log`與相應error-context。

## 最終交叉檢核收斂

- Reader連續Enter焦點：domain補先RED再修的enabled prev/next保留焦點；我獨立新case1/1 GREEN（3.0s），`.local/reader-enter-crossreview-green.log`。
- 3D初次閱讀：Root在terrain模式停用隱藏Leaflet飛行動畫後，我原嚴格heading＋aria-busy=false的`.local`副本1/1 GREEN（12.4s），`.local/reader-terrain-committed-green.log`。已視覺確認截圖有實際Reader標題／座標內容、沒有pending、沒有浮動紀錄名字，rail選取仍明確；P2關閉。
- 本代理scope無未解P0/P1/P2，production與tests全部freeze，8801/5201服務停止。最後雙runtime全套由Root執行；不將分批GREEN冒稱最終全套／遠端CI已通過。

## 原生 QA 的半可見日期 pointer 回歸

- Root 原生790×1031 QA發現第一次點B只聚焦不選取，第二次才成功。新測試使用真mouse move/down/up點可見部分（不讓Locator.click先自動scroll），取得RED：mousedown期間scrollLeft由0變168，mouseup click落空。`.local/history-rail-pointer-red.log`。
- 最小修正：focus事件只在`:focus-visible`鍵盤焦點時reveal；方向鍵focusStep仍顯式reveal、currentId watcher仍在點擊後reveal。reveal使用card/track實際rect差換算scrollLeft，不依賴offsetParent。
- `.local/history-rail-pointer-green.log`：原8＋新1共9/9 GREEN（5.0s）；pointerdown保持scrollLeft0、第一次click即提交ReaderB與railB。未改workspace、API、CSS或timeout。
- source/tests再次freeze；domain只讀增量無P0/P1/P2，獨立8796/5196真mouse1/1 GREEN（1.9s），同樣mousedown保持0且第一次mouseup即ReaderB/railB。Root可重載同原生QA步驟。

## H09／右側入口／H10／H11（最新範圍，覆蓋前述舊流程）

- [x] 專案模式先RED：`.local/workspace-modes-red.log` 真實缺少mode group；App／Timeline／MapLayers接Root mode refs，guide保持唯讀與標註render，edit顯示CRUD且rail被動。
- [x] 入口移右先RED：`.local/workspace-modes-right-entry-red.log` 右側EventTour不存在；整塊移至timeline-panel，手機showHistoryEntries先Info，readRecord沿真入口。
- [x] 草稿與focus：Root workspace restoreFocus=false修正，新的模式button鍵盤focus RED→GREEN；原生表單／繪圖保護保留。MapLayers canAnnotate defaulttrue，guide App傳false但annotations仍true。
- [x] H10真table／height RED：`.local/h10-table-height-red.log`、`.local/h10-rail-height-red.log`，真table不存在／rail92<124。20px checkbox兩欄table、rail128/card116、日期／類別／meta14px、title16/600；寬度與每頁3卡schema保留。
- [x] H11使用者取消導覽捲動：Root/domain先取兩個不存在控制RED，Root刪composable，UI/destructure/CSS移除；舊UX轉手動scroll被動、不移map、不讀Reader、零寫入，原filter／empty／keyboard仍驗。
- [x] 真手機north被Zoom遮擋：`.local/h10-mobile-control-red.log` 完整bbox北箭頭bottom254>Zoomtop237；map row336保留Reader>=280。canonical生效後workspace底848>844再真RED，閱讀height按64+80+44+8=196預算修正，不放寬viewport。
- [x] Root原生找出canonical cascade：`.local/workspace-cascade-red.log` 同時重現mode weight500、分類selected背景／border及primary錯色；只將main.js index.css import移至App前，不用逐元件層級補丁。亮暗active／inactive、600、contrast>=4.5、分類與primary真實CSS斷言GREEN。
- [x] App terrain watch依GIS版本化64px中心偏移RED，改原生invalidateSize({animate:false})；GIS模式地圖8cases＋其它33PASS/1live skip獨立收斂。
- [x] 最新owned定向71/71 GREEN（45.7s），`.local/h09-h10-h11-final.log`。包括history/modes/nav/locations/UX，原座標、API持久化、路由、日期、焦點及隔離斷言保留；未執行全套與其他owner搶ports。
- [x] Node24 build GREEN3.54s，CSS架構1/1 GREEN、diffcheck綠，src ScrollGuide/toggle引用0。
- [x] domain只讀最終mode/table/main cascade增量確認：無blocker／P0/P1/P2。Root統一雙runtime最終full。

Helper契約：enterEditMode／goGuide僅真模式按鈕；showHistoryEntries在手機顯示Info入口；readRecord自動guide後沿Reader前後筆；showRecordManagement及openAnnotations明確先edit。未直接觸發Vue私有動作，未修改API／資料格式。

最後已親看71 GREEN輸出的390px light截圖：guide實色accent、分類高光、north完整不被Zoom遮、128px rail與280px Reader皆留viewport。所有owned source/tests凍結；私有5188/8888已停，等待Root完整回歸。
