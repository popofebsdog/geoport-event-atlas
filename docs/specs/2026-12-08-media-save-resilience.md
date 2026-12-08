# 本機媒體保存異常與數量上限

> 歷史範圍：以下「只限本機／未發布」描述當時的開發與驗收。2026-12-08使用者已另行授權推送GitHub及正式站；後續發布以[公開服務與Release驗證附件](../cloud-release.md)為準，不將本機測試當成正式驗證。

## 目標與界線

使用者同意優先驗證三項：斷網／逾時重試、連點保存、照片與GIF合計五項上限。以現有三步精靈、可信媒體驗證及Node／Worker API為準；先重現，已有正確行為只增加必要驗證，真缺陷先RED再最小修正。不擴增TIF、草稿跨重新整理保存、離線佇列、付費服務或自動部署。

只用獨立本機資料庫／API／測試專案。保留目前所有未提交變更、原開發與既有QA資料。禁止push、遠端merge、部署及遠端migration；不更動使用者電腦全域網路或瀏覽器安全設定。

## 驗收

1. **請求未到伺服器即失敗**：精靈停在匯入步驟，照片／GIF來源與補述、主文、時間／位置都保留，可再次保存，最終只有一筆紀錄。
2. **伺服器已保存但回應遺失／晚到**：依原15000ms期限報錯，不把晚到成功當成已完成；草稿不丟。原內容重試須取得原紀錄，不能新增第二筆或重存原照片；不以標題／時間巧合相同當成同一次提交。若要補保存識別，先記錄確切重現及最小Node／Worker共用契約。
3. **快速連點／Enter**：保存中所有會破壞草稿的操作維持鎖定，同一次操作只產生一個寫入；以真資料列與HTTP次數驗證，不只看按鈕disabled。
4. **混合上限**：照片與GIF合計最多5項。超量選取要明確提示，原附件及補述不變、不部分加入後留下不明結果；保存仍可成功。既有5項紀錄編輯再加第6項同規則；移除尚未保存的選取後可補足至5項。後端直接收到6項也拒絕且不得部分寫入。
5. 改動不能削弱原日期／座標／授權／Turnstile、照片簽章／MIME／大小、GIF原始bytes、資料隔離、補述省略／明確清除、標註及讀圖流程。

## 執行與責任

- `tests/browser/media-resilience.spec.js`：annotation_ui，真精靈、媒體、草稿及保存HTTP／資料列，隔離8891／5221。
- `tests/browser/media-limits.spec.js`：webgis_expert，混合上限、既有附件及API原子拒絕，隔離8892／5222。
- `tests/submission-retry.test.js`：domain_backend，先精準重現回應遺失後重複提交，評估資料及並行契約；產品修正先與Root協調。
- Root：規格、整合、依發現指派修正、最終本機實際畫面與驗證紀錄；既有QA8866／5206及開發5199不拿來跑故障注入測試。

沿用Vue原元件及CSS、現有Express／Fetch dispatcher／service分層與Node24測試風格。測試採真API儲存後延遲／丟棄回應，不能用假成功冒充commit；不放寬15000ms，不刪除失敗斷言或新增skip。錯誤只在測試範圍注入，不建立產品執行期故障開關。

## 指令

單元：`npx --yes --package=node@24 -c 'npm test'`。瀏覽器使用各自`.local/`隔離設定：`npx --yes --package=node@24 -c 'npx playwright test --config .local/media-resilience.config.mjs tests/browser/media-resilience.spec.js'`；實際設定檔名稱與Node／Worker結果寫入最後驗證紀錄。前端建置：`npx --yes --package=node@24 -c 'npm run build'`。

## 規模控制

若三項都通過，不為測試改產品。若失敗，僅修實際造成資料遺失／重複／超量的根因，先補驗證再實作；保存識別不變更既有事件ID與權限，不把新技術細節放進正常使用流程。

## 已重現缺陷與最小保存契約

Node與Worker真瀏覽器都重現：POST已commit，但回應持留至15000ms客戶端逾時；草稿完整，重試卻得到第二筆事件及重複照片。API的PUT同樣會在同一筆事件重試時重新產生附件ID。先有browser及Node／Worker共用API RED，才實作以下防護。

- 新client事件POST／PUT帶可選的`submission_id`（UUID）。既有不提供此欄位的client維持舊契約，不因升級拒絕。
- 在本機新增提交收據表：UUID、method／target、穩定的payload指紋、事件ID、原成功狀態與回應。收據不含原始照片bytes，不公開於events列表；事件／照片及收據在同一原子DB batch提交。
- 同識別、同target／method及同payload重試回原結果，不重做寫入或產生新照片ID；同識別異內容或target回409；並行同識別只能一筆。刪除事件後保留消耗記錄，舊重試回410／409，不可復活已刪紀錄。保留舊收據，後續編輯不得讓原重試再次執行。
- 指紋排除一次性`token`、`submission_id`及被忽略的客戶端MIME metadata；保留省略／null／空字串差異及附件順序，不使用每次隨機產生的新photo ID當fingerprint。HTTP JSON屬性順序不影響比較。
- 每次重播仍驗Origin與管理權限。只有已成功收據才免重複消耗Turnstile；首次實際寫入仍照原驗證，UUID本身不是權限。新收據表只在本機套用，不操作遠端migration。
- 新帶識別碼的POST／PUT（含重播）要求可信Origin與管理權限；舊無識別碼PUT保留原政策。首次POST維持Challenge，PUT不新增原本沒有的Challenge要求。
- 前端每次邏輯保存保留不可變快照與識別。網路失敗／逾時／無法確認回應時保留該快照，不換識別新增；重試僅使用原內容與當次驗證token。得到明確未寫入的輸入／權限錯誤時可重新修改再送。
- 保存結果不明時，欄位暫時鎖定但可返回查看；管理驗證與「重試保存」可操作。保留原錯誤提示，另說明「保存結果尚未確認，內容已保留，請重試確認；關閉不會撤銷可能已完成的保存」，不顯示識別碼或資料庫細節。確認成功後結束本次保存，再編輯就是新一次操作。
- 取消仍可退出（保存中維持原鎖定），明確放棄本次未確認草稿；不承諾取消會撤銷已commit內容。跨重新整理的草稿／離線持久佇列不在本次範圍；不對不同新表單的相同標題全域去重。

domain_backend負責migration、shared API／驗證／events service與receipt tests；annotation_ui負責workspace、RecordEditor、API錯誤狀態與browser tests；Root／webgis獨立檢查權限、原子性及重試鎖定邊界。修改既有檔案需保留上一輪媒體／補述修正。
