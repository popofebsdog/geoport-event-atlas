# 導覽近景與外部網站內嵌驗證

- [x] 讀AGENTS／保留工作、檢查初始zoom14.5，真瀏覽器對照參考站。
- [x] 先RED：兩種歷程首次16、真定位才Reader、手動zoom保留及同點不重飛。
- [x] 最小實作單一初始導覽比例常數16（較14.5線性近約2.83倍），其他camera/2D3D/API不改。
- [x] 相關瀏覽器／建置、GIS子代理獨立檢核，原生QA新比例與歷程操作；GIS10項history及2項真App WebGL均通過，回2D中心偏移0px。
- [x] 外部內嵌既有流程測試與HTTPS／HTTP／限制內嵌來源實際驗收，明列來源限制；慢速與同筆同步真缺陷已RED→GREEN、獨立反例及6項複驗通過。
- [x] 更新驗證紀錄及GitHub（PR #2）；本機驗證完成，遠端完整CI另以PR檢查頁為準。

參考網站只作互動取景參考，非可複製的案例資料；首次預設16，此後保留使用者zoom12/16.5等選擇，退出再進新的歷程重取16；同座標且已同zoom不重飛，取消/快速切換只提交最新有效目標。TIFF仍暫緩。Root owns workspace/spec/tests；GIS readonly review；domain owns embed testing，修改需先協調。所有人不是單獨工作，不回退已有修改。原站／正式資料不更動，QA另建獨立本機資料。
