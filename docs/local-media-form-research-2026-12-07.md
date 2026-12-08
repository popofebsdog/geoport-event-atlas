# 紀錄匯入表單設計依據

目標是既有WebGIS紀錄表單，不重做品牌或地圖。使用者最後指定標題、主類型、主敘述、時間／地點、匯入類型與附件補充說明的順序，並移除專案內紀錄表單的所屬專案選單；沿用現有字體、色彩、間距、表單控制與亮暗模式。

參考五個實際元件範例，採用其標籤、分組、說明與不可用狀態的做法，而非套用網站外觀：

- [GOV.UK Select](https://design-system.service.gov.uk/components/select/)：用原生select與明確label，保持鍵盤操作。
- [GOV.UK Textarea](https://design-system.service.gov.uk/components/textarea/)：主要與補充文字各有明確標籤，提示文字與欄位關聯。
- [GOV.UK File upload](https://design-system.service.gov.uk/components/file-upload/)：匯入控制旁說明可用格式與限制。
- [USWDS File input](https://designsystem.digital.gov/components/file-input/)：選檔、格式、錯誤及無障礙狀態保持清楚；不把尚未開放的工作流做成可選檔入口。
- [W3C WAI Grouping Controls](https://www.w3.org/WAI/tutorials/forms/grouping/)：用語意分組區分主要內容、附件與後續紀錄資訊。

實作採單欄閱讀順序；日期／時間與座標沿用現有合理並排，窄畫面直排。沒有新動畫、裝飾卡、假統計或假影像；B以disabled選項與緊湊文字表示。照片舞台不因長說明失去操作空間，補充文字使用既有可讀文字樣式。規格見[本機分流](specs/2026-12-07-local-media-flows.md)。

後續使用者指定下拉為「網址／照片&GIF／TIF照片」，因此網址欄位只在網址模式出現，附件與補充說明在照片／GIF模式出現；TIF選項停用。分流依匯入方式，不再把一般照片與GIF分成兩個下拉選項；閱讀仍分開照片與動畫。

使用者最後要求精靈式分區：基本內容、時間與地點、匯入內容三步，每次只顯示一步、可返回且保留草稿，最後才提交。上述單欄閱讀順序改為每步內的順序，保持原生表單驗證與鍵盤操作；不以動畫或自動跳頁打斷輸入。
