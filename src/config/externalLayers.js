// Verified official services; dates, sample extents and limits: docs/geology-source.md.
const GSMMA = {
  type: "wms",
  url: "https://geomap.gsmma.gov.tw/mapguide/mapagent/mapagent.fcgi",
  sourceLabel: "經濟部地質調查及礦業管理中心（GSMMA）",
  sourceUrl: "https://geomap.gsmma.gov.tw/gsb108-1/list_service.cfm",
  scale: "1:50,000",
  attribution:
    '地質圖資：<a href="https://geomap.gsmma.gov.tw/gsb108-1/list_service.cfm" target="_blank" rel="noopener noreferrer">經濟部地質調查及礦業管理中心</a>',
  opacity: 0.65,
};
const wms = (layers) => ({
  layers,
  version: "1.1.1",
  format: "image/png",
  transparent: true,
  styles: "",
  crs: "EPSG:4326",
});
export const EXTERNAL_LAYERS = [
  {
    id: "geology",
    name: "地質圖",
    type: "wms",
    url: "https://geomap.gsmma.gov.tw/mapguide/mapagent/mapagent.fcgi",
    params: {
      layers: "WMS/50K_Geomap_strata",
      version: "1.1.1",
      format: "image/png",
      transparent: true,
      styles: "",
      crs: "EPSG:4326",
    },
    sourceLabel: "經濟部地質調查及礦業管理中心（GSMMA）",
    sourceUrl: "https://geomap.gsmma.gov.tw/gsb108-1/list_service.cfm",
    scale: "1:50,000",
    attribution:
      '地質圖資：<a href="https://geomap.gsmma.gov.tw/gsb108-1/list_service.cfm" target="_blank" rel="noopener noreferrer">經濟部地質調查及礦業管理中心</a>',
    opacity: 0.65,
  },
  { ...GSMMA, id: "fault", name: "斷層", params: wms("WMS/50K_Geomap_fault") },
  {
    ...GSMMA,
    id: "attitude",
    name: "地層位態與傾角",
    params: wms("WMS/50K_Geomap_attitude,WMS/50K_Geomap_dip_angle"),
  },
  {
    ...GSMMA,
    id: "discontinuity",
    name: "不連續面位態與傾角",
    params: wms(
      "WMS/50K_Geomap_discontinuity_attitude,WMS/50K_Geomap_discontinuity_dip_angle",
    ),
    description: "官方不連續面圖層；並非獨立劈理圖層，僅顯示來源已有資料。",
  },
  {
    id: "cleavage",
    name: "劈理（葉理）位態",
    type: "geojson",
    sourceLabel: "地質雲｜劈理（葉理）位態",
    sourceUrl: "https://www.geologycloud.tw/api/v1/zh-tw/Discontinuity",
    scale: "官方未提供比例尺",
    description: "獨立 D303 劈理資料；空白不代表當地沒有劈理。Direct、Angle 保留官方原始角度值，不推定走向或傾向。放大至一度以內的視窗查詢。",
    opacity: 0.85,
  },
  {
    id: "contours",
    name: "等高線",
    type: "wms",
    url: "https://wms.nlsc.gov.tw/wms",
    params: { ...wms("MOI_CONTOUR_2"), crs: "EPSG:3857" },
    sourceLabel: "內政部國土測繪中心（NLSC）",
    sourceUrl: "https://maps.nlsc.gov.tw/S09SOA/pro/Wms_ajax_main.jsp",
    scale: "等高線圖（2010–2015）",
    dataYears: "2010–2015",
    description: "2010–2015 年等高線圖；實際等高距依原始圖資。",
    attribution:
      '等高線：<a href="https://maps.nlsc.gov.tw/S09SOA/pro/Wms_ajax_main.jsp" target="_blank" rel="noopener noreferrer">內政部國土測繪中心</a>（2010–2015）',
    opacity: 0.65,
  },
];
