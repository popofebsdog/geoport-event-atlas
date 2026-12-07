# 連續縮放與更近取景驗收（2026-12-07）

## 本輪要求

導覽首次取景16→16.5，再近約1.41倍；後續保留手動縮放。另修正使用者仍感到卡頓的2D連續縮放。

## 修正前實測

以真正App、5筆獨立本機QA紀錄、固定PNG圖磚排除來源網路，使用真正瀏覽器輸入：

| 操作 | 修正前結果 |
| --- | --- |
| 6次按鈕，間隔120ms | +1.5級，操作有保留 |
| 6次按鈕，間隔40ms | 僅+0.75級，6次只生效3次；CPU 1倍與3倍均可重現 |
| 動畫首幀／frame | 按鈕首幀20–28ms；無長任務，frame gap≤16.8ms |
| 地圖工作量 | 事件marker保留、0次invalidateSize、0個3D canvas |

根因為Leaflet CSS縮放期間直接忽略後續setView；先前將CSS縮為62.5ms後，既有250ms備援回呼還可能提早中斷下一輪CSS動畫。不是以圖磚來源速度或Vue重建解釋本組重現。

修正規格見[連續縮放合約](specs/2026-12-07-zoom-response.md)。以公共API保留動畫，不修改Leaflet私有狀態或派發偽造完成事件。

## 驗證進度

- 首次近景：4項真RED，最小常數修改後history-session 10/10通過。
- 獨立真App 3D：event／survey 2/2通過，首次Leaflet16.5／MapLibre15.5；手動Leaflet16.75保留到下一筆，回2D中心偏移0px、圖磚與閱讀內容保留。
- 輸入控制初版逐event重啟flyTo在高頻wheel出現RAF飢餓；真實60筆trustedwheel對照，停手前進度23.69%→每RAF合併後90.32%，平均16.65ms一筆、最長frame gap16.8ms、停手後148.7ms抵達精確終點。此為本機單次實測，其他硬體需另行量測。
- 141項單元全通過；Node與Worker各52項相依瀏覽器測試通過、各1項既有live來源案例略過。各runtime分兩組：歷程／pending／tour／context／名稱／選取／新舊路由29項，加新輸入13項及既有圖磚縮放10項。
- 獨立複驗：新13項及原min/max邊界反例2項全通過；真滾輪實收60筆/999.9ms、停手前90.21%、最長frame16.8ms、停手後148.7ms到精確終點。兩個邊界反向丟步、滑鼠焦點與公開pan造成舊飛行拉回問題，均先RED後修復。
- GIS獨立實際App：原3項3D整合通過；加入每幀合併後，另以真滾輪飛行中切3D→回2D，30幀/500ms中心偏移0px、無拉回、下一次+正確0.25。
- Vite建置通過（4.21s）、差異檢查通過，沒有新增依賴或修改API。
- 持續滾輪active回歸使用真時鐘與trusted input，斷言跟手比例、精確終點與停手後完成；輸入cadence只記錄，測試強度會受平台時序影響。可控時鐘模型無法使舊策略失敗，未採作有效回歸保護。

## 行為與限制

專案與總覽共用單一目標的縮放控制；滑鼠滾輪每幀最多重定向一次，兩者wheelPxPerZoomLevel皆60，原zoomSnap各自保留。原控制項、鍵盤、Shift、範圍、減少動態效果及標註繪圖保持。圖磚與marker不重建，官方WMS僅載目的地級；公開API定位、拖曳、切模式及卸載會取消舊輸入與排程。

游標錨點驗收為終點誤差≤1px；flyTo曲線中途曾量到6.4px偏移，未宣稱每幀嚴格固定。初次閱讀16.5、後續保留手動縮放。

## 原生瀏覽器

重新載入最終程式後，專案地圖連續滾輪及反向從300m取景到50m；進事件歷程取近景100m，內容與時間軌選取正常。總覽同樣操作從50km取景到3km。兩者使用真實衛星來源，測試資料為獨立本機QA。

![專案連續滾輪後](images/zoom-response-qa/continuous-wheel.jpg)

![首次閱讀16.5近景](images/zoom-response-qa/guide-16-5.jpg)

![總覽連續滾輪後](images/zoom-response-qa/overview-wheel.jpg)

本輪沿用獨立新專案與本機QA資料；未變更正式網站或資料來源，TIFF範圍維持暫緩。

## 遠端檢查範圍

上一版2ee71c8的完整CI（[47739409743](https://github.com/popofebsdog/geoport-event-atlas/actions/runs/47739409743)）Worker成功；Node有兩項未通過：慢速標註PUT的畫面出現連線逾時，以及3D指北針案例未在繪製預算內完成。未取得遠端trace，不將這些等待失敗擅自解釋為特定CPU原因。本輪新程式的完整遠端結果以[PR #2檢查頁](https://github.com/popofebsdog/geoport-event-atlas/pull/2/checks)為準；不將上一版或本機局部驗證冒稱最新全套CI成功。
