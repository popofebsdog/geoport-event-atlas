# 再拉近與2D縮放反應

- [x] 保留既有變更，確認本輪首次閱讀改16.5，手動縮放仍保留。
- [x] 初始近景4項RED→單一constant16.5→10項GREEN；GIS獨立真3D/回2D 2/2GREEN。
- [x] 重現原生2D連續滾輪與按鈕延遲，定位原因，先RED再最小修。原CSS丟輸入與逐event flyTo RAF飢餓皆取得真RED。
- [x] 相依測試、建置、原生瀏覽器驗收及獨立交叉檢核：141單元、Node/Worker各52通過1既有live略過，獨立15通過、GIS真wheel切3D回2D通過。
- [x] 更新最新行為文件與GitHub PR #2、移交檔；後續導覽與入口修正一併交付，完整遠端檢查另以PR為準。

Root owns useAtlasWorkspace / history tests / spec；domain readonly診斷2D，修正另協調；GIS readonly近景複驗。正式資料、API與TIFF範圍不變。

最新checkpoint：真實60筆trustedwheel平均16.65ms，逐event flyTo停手前進度23.69%→每RAF合併90.32%，framegap16.8ms、停手後148.7ms到終點；controlled模型未能使舊policy RED，未採入有效回歸，active保留真wall證據。Unit141全綠；Node history/pending/tour/context/labels/selection27及新舊zoom路由2綠；Worker同29項已通過。Owner domain owns mapZoom/control/projectMap/overview/map-context/map-zoom.spec/input13/spec，Root owns history/workspace16.5/map-zoom-navigation/docs，annotation independent與GIS真3D不寫tracked。新RAF已freeze，獨立複驗15、原生reload測試與build已通過，GitHub待合併本輪後續導覽動畫調整一併更新。
