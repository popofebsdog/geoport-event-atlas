import { RECORD_KINDS, recordKind } from "../../shared/records.js";

const VISUALS = {
  event: { color: "#b56a08", shape: "circle" },
  survey: { color: "#087f8c", shape: "square" },
  simulation: { color: "#7055a5", shape: "diamond" },
  research: { color: "#2563eb", shape: "triangle" },
};
export function recordVisual(record) {
  const resolved = recordKind(record),
    kind = Object.hasOwn(VISUALS, resolved) ? resolved : "event";
  return { kind, label: RECORD_KINDS[kind], ...VISUALS[kind] };
}
function timestamp(event) {
  if (event.date_precision === "none" || !event.occurred_at) return null;
  const value = /^\d{4}-\d{2}-\d{2}$/.test(event.occurred_at)
    ? `${event.occurred_at}T00:00:00+08:00`
    : event.occurred_at;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}
export function filterEvents(
  events,
  { category = "", from = "", to = "" } = {},
) {
  return events.filter((event) => {
    if (category && (event.category || "other") !== category) return false;
    if (!from && !to) return true;
    const value = timestamp(event);
    if (value === null) return false;
    const date = new Date(value + 8 * 3600000).toISOString().slice(0, 10);
    return (!from || date >= from) && (!to || date <= to);
  });
}
export function chronologicalEvents(events) {
  return [...events].sort(
    (a, b) =>
      (timestamp(a) ?? Infinity) - (timestamp(b) ?? Infinity) ||
      (a.created_at || "").localeCompare(b.created_at || "") ||
      String(a.id).localeCompare(String(b.id)),
  );
}
export function formatEventTime(value, precision) {
  if (precision === "none" || !value) return "無日期";
  if (precision === "date" || /^\d{4}-\d{2}-\d{2}$/.test(value))
    return value.slice(0, 10).replaceAll("-", "/");
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return "無日期";
  return new Date(parsed).toLocaleString("zh-TW", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}
