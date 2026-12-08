const base = (import.meta.env.VITE_API_URL || "http://localhost:8787").replace(
  /\/$/,
  "",
);
export const photoUrl = (id) => `${base}/api/photos/${encodeURIComponent(id)}`;
export const pdfUrl = (id) =>
  `${base}/api/events/${encodeURIComponent(id)}/pdf`;
export async function api(path, options = {}) {
  // A caller may leave its map/project before the request completes. Keep both
  // cancellation and the deadline without requiring newer AbortSignal.any.
  const controller = new AbortController();
  const cancel = () => controller.abort(options.signal.reason);
  const timeout = setTimeout(() => controller.abort(new DOMException("連線逾時", "TimeoutError")), 15000);
  if (options.signal?.aborted) cancel();
  else options.signal?.addEventListener("abort", cancel, { once: true });
  try {
    const response = await fetch(`${base}/api${path}`, {
      ...options,
      signal: controller.signal,
      headers: { "Content-Type": "application/json", ...options.headers },
    });
    const data = await response.json();
    if (!response.ok) {
      const error = new Error(data.error || "連線失敗");
      error.status = response.status;
      throw error;
    }
    return data;
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", cancel);
  }
}
export async function all(path) {
  const items = [];
  let offset = 0;
  do {
    const page = await api(`${path}?offset=${offset}`);
    items.push(...page.items);
    offset = page.next;
  } while (offset !== null);
  return items;
}
