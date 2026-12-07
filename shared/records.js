export const EVENT_TYPES = {
  survey: "現地調查",
  rainfall: "雨量站／降雨紀錄",
  disaster: "災害事件",
  engineering: "工程處置",
  other: "其他",
};
export const RECORD_KINDS = {
  event: "事件時間軸",
  survey: "現地調查",
  simulation: "模擬與分析",
  research: "研判成果",
};

// All is a display filter, never a persisted record kind.
export const RECORD_VIEWS = { all: "全部", ...RECORD_KINDS };

export function recordKind(record) {
  return (
    record?.record_kind ?? (record?.category === "survey" ? "survey" : "event")
  );
}
