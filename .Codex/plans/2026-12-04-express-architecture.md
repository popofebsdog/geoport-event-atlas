# 先行完成前端／CSS／Express框架整理

- [x] 使用者要求明確，現有Vue/CSS/原生Node與Worker架構已讀取。
- [x] SDD規格docs/specs/2026-12-04-express-architecture.md已建立，保留PDF工作與資料。
- [x] 保存PDF工作checkpoint 12b4ec2，切Express工作分支。
- [x] Express app/Router/HTTP安全與CSS外部分檔先RED。
- [x] 拆shared routes/controllers/services/middleware，核心契約GREEN。
- [x] Express app與Node啟動替換，CSS移出SFC，架構套件GREEN。
- [x] 雙runtime核心測試、實際啟動、建置與CSS桌機手機QA。
- [x] 子代理交叉檢核並修正到無架構未解P0/P1/P2。
- [x] 更新可移交架構／部署文件並保存版本；再接續PDF未完成項目。

分工：Root負責共用路由/控制器/服務/context與整合、文件；domain_backend負責Express/Node adapter與實際HTTP測試；annotation_ui負責所有SFC style抽出與CSS契約/視覺檢查；webgis_expert負責唯讀架構/相容性與安全交叉review。所有人不回退他人改動，不改正式資料。
