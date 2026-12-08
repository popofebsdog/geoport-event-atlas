# 本機保存韌性測試

> 歷史範圍：以下「只限本機／未發布」描述當時的開發與驗收。2026-12-08使用者已另行授權推送GitHub及正式站；後續發布以[公開服務與Release驗證附件](../../docs/cloud-release.md)為準，不將本機測試當成正式驗證。

- [x] 確認三項優先範圍與local-only界線，保留未提交工作，建立規格及代理責任。
- [x] 真API＋精靈驗證斷網／逾時重試、連點、混合5項；兩runtime皆重現已commit回應遺失造成重複的RED。
- [x] 最小atomic receipt＋不可變快照及未知結果重試修正，API22項與client13項GREEN。
- [x] Node／Worker各13韌性、3上限、36受影響回歸，172單元／建置及獨立檢核通過。
- [x] 本機實際故障代理＋真正選檔複驗，原QA資料升級全欄／bytes不變，測試服務已停止。
- [x] 新browser spec無sitekey設定先RED，fixture補測試公開key後Node／Worker各13綠，原key必要1項亦綠；不改產品source或削弱fresh-token斷言。
- [x] 整理最終驗證／限制及交付，見docs/media-save-resilience-validation-2026-12-08.md；不push／部署／遠端migration。
