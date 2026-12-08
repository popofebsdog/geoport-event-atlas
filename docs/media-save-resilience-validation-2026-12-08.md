# 本機媒體保存異常驗證

> 歷史範圍：以下「只限本機／未發布」描述當時的開發與驗收。2026-12-08使用者已另行授權推送GitHub及正式站；後續發布以[公開服務與Release驗證附件](cloud-release.md)為準，不將本機測試當成正式驗證。

本批沿`codex/local-media-flows`保留既有修改，只在本機測試及修正。沒有commit、push、遠端merge、部署或遠端migration；正式站仍是先前公開版本。規格見[保存異常與數量上限](specs/2026-12-08-media-save-resilience.md)。

## 發現與修正

| 測試點 | 原結果 | 本機修正後 |
| --- | --- | --- |
| 請求未送到伺服器即斷線 | 草稿保留，重試一筆 | 通過；保留相同提交內容 |
| 已保存但回應遺失／超過15000ms | 重試新增第二筆，附件也重複 | 同一次提交只回原保存結果，不新增或重做附件 |
| PUT追加附件已保存但回應遺失 | 重試重新產生照片ID | 原事件及附件ID／bytes保持 |
| 快速連點、Enter、再點保存 | 正常單一寫入 | 維持單一寫入，保存中操作鎖定 |
| 照片＋GIF共5項再加第6項 | 正確拒絕 | 原五項與補述保持，仍可保存 |

新增`0008_submission_receipts.sql`與事件專用保存收據：事件、照片與收據同一DB batch，唯一識別防並行重複；重播仍驗管理權限與可信Origin，原一次性驗證不被用成資料去重依據。同識別異內容回409；刪除後保留已消耗識別，不能重試復活資料；舊PUT重播不覆寫後來的新修改。舊無識別client維持相容。

前端保存結果不明時保留原快照、附件與識別，提供「重試保存」，可返回查看但暫不改內容；金鑰與驗證可更新。首次明確輸入／權限拒絕可修正；已未知後再遇403、409或408等不能盲目換識別新增。原15000ms期限及原錯誤字串維持；關閉提示明確說明不會撤銷可能已完成保存。此保護限同一開啟表單，不新增跨重新整理草稿或離線佇列。

## 自動化與獨立檢核

| 驗證 | 結果／證據 |
| --- | --- |
| API先RED再GREEN | 新22項，Node HTTP／Worker Fetch各含並行、原子rollback、指紋、授權／Origin、一次性驗證、刪除與舊重播；`.local/submission-receipts-expanded-red.log`、`submission-receipts-green.log` |
| 最終完整單元 | 172／172通過，`.local/media-resilience-final-unit.log` |
| 韌性真瀏覽器 | Node／Worker各13項通過，真API先commit再丟回應，含15000ms邊界與fresh驗證；`.local/media-resilience-{node,worker}-final-green.log` |
| 混合附件上限 | Node／Worker各3項通過；新建／編輯超量、拒絕不部分加入、移除再補足及API六項原子拒絕；`.local/media-limits-{node,worker}-final.log` |
| 受影響舊回歸 | Node／Worker各36項通過；`.local/media-resilience-regression-{node,worker}.log` |
| 獨立API | 原31項＋額外4項通過：一次性驗證、並行異內容rollback、舊PUT不覆寫、刪除整專案後不復活；`.local/submission-independent-{owner-tests,extra}.log` |
| 獨立UI | Node／Worker各3項：未知後錯誤金鑰、取消界線、408／返回原錯誤提示；`.local/submission-ui-independent{,-worker}.log`、`submission-ui-delta-{node,worker}.log` |
| 最終建置 | 通過3.95秒；既有大chunk提示仍在，`.local/media-resilience-final-build.log` |
| 通用測試設定可攜性 | 未設定sitekey時原fixture先RED；修正測試後Node／Worker各13項全綠，原有key必要1項也通過；`.local/media-resilience-no-key-{node,worker}-green.log`、`media-resilience-original-key-green.log` |

數量有重疊，不加總為獨立案例。未放寬15秒、刪核心斷言或新增skip。子代理交叉檢核未留未解P0／P1／P2。

可攜性修正僅限新spec的本機widget fixture：在兩個Vite模組上設定公開測試sitekey，確認hook實際命中；不替換Challenge元件邏輯、保存流程或API成功結果。每次必須實際顯示並點擊測試widget，重新取得token的斷言仍保留。人機驗證使用受控本機widget／server stub，未操作或宣稱通過正式Cloudflare CAPTCHA；不新增全域測試設定要求，也不讓其它案例需要人工作答。

## 實際本機操作

另開獨立API8893、測試專用代理8894與前端5223，以內建瀏覽器實際選入PNG／GIF、填主文和補述。故障只由`.local/media-fault-proxy.mjs`在此固定本機上游注入，不更動電腦全域網路，也沒有產品故障開關。

1. 未送達時斷線：原圖片來源指紋、補述、標題與位置保留，能返回只讀查看，原錯誤提示保持。
2. 重試已在真API完成commit，另以唯讀GET確認只有一筆、兩附件，再持留回應到client逾時。逾時後仍保原附件與補述。
3. 恢復正常後實際雙擊重試，回原事件與附件ID；各次同識別，目標只有一筆，原bytes與補述一致。
4. 編輯該筆資料達三張照片＋兩個GIF，實際再選第六個GIF被拒；原五個來源指紋與補述完全相同。雙擊保存只有一次PUT，重新整理後五項與文字仍在，原兩個已存附件未改。

第一次預備測試只丟一次socket，內建瀏覽器傳輸層自動重送並成功，因此另使用明確標題／ID／識別核對正式故障案例；不把整個測試資料庫兩筆不同驗收紀錄誤報為重複。正式目標「故障重試唯一紀錄驗收」始終只有一筆。

證據在`.local/media-resilience-manual/`：`requests.jsonl`、`committed-before-response.json`、`recovery-verified.json`、`manual-draft.json`、`limit-draft.json`、`result.json`及`network-failure.jpg`／`timeout-preserved.jpg`／`limit-rejected.jpg`。保存後逐項比對SHA256、來源指紋、MIME及GIF原始111 bytes。測試用三個服務結束後已停止，資料與證據留在忽略的`.local/`。

## 本機預覽與保留資料

正常預覽仍為`http://localhost:5206`、API8866。更新API前製作本機SQLite一致快照，再僅套本機0008；原1個專案、4筆紀錄、7個附件的所有欄位與bytes逐一核對不變，見`.local/media-resilience-manual/qa-upgrade-verified.json`。原預覽停用熱更新，重新整理即可載入最新前端。

主要產品修改為`src/composables/useAtlasWorkspace.js`、`RecordEditor.vue`與CSS、`src/services/api.js`（只補HTTP錯誤狀態，原timeout／abort不變），以及後端`validation.js`、`controllers/events.js`、`services/events.js`、新`services/submissions.js`與0008。新測試為`tests/submission-retry.test.js`、`tests/browser/media-resilience.spec.js`、`tests/browser/media-limits.spec.js`。沒有新套件、雲端資源或TIFF功能。

## 重跑

既有Node24、依賴與本機測試設定齊全後，單元用`npm test`；通用Node瀏覽器可用`ATLAS_API_RUNTIME=node npm run test:e2e -- media-resilience.spec.js media-limits.spec.js`，Worker使用`npm run test:e2e -- media-resilience.spec.js media-limits.spec.js`。須使用測試專用DB／ports，不能指到開發或正式資料。

本次隔離設定另留`.local/media-resilience-node.config.mjs`（8891／5221）、`media-resilience-worker.config.mjs`（8895／5225），以及`media-limits.config.mjs`（8892／5222；`ATLAS_MEDIA_LIMIT_RUNTIME=worker`選Worker）。這些是本機證據環境，不是公開部署設定。
