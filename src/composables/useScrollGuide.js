import { ref, watch, onMounted, onBeforeUnmount } from "vue";

export function useScrollGuide({
  events,
  focusedId,
  projectId,
  recordKind,
  paused,
  select,
}) {
  const scrollGuideEnabled = ref(false);
  let frame = 0,
    resumeFrame = 0,
    suppress = false;
  function stopScrollGuide() {
    scrollGuideEnabled.value = false;
    cancelAnimationFrame(frame);
    frame = 0;
  }
  function pauseScrollGuide() {
    suppress = true;
    cancelAnimationFrame(frame);
    cancelAnimationFrame(resumeFrame);
    frame = 0;
    resumeFrame = requestAnimationFrame(() => {
      resumeFrame = requestAnimationFrame(() => {
        suppress = false;
      });
    });
  }
  function toggleScrollGuide() {
    if (scrollGuideEnabled.value) stopScrollGuide();
    else scrollGuideEnabled.value = true;
  }
  function focusVisibleRecord(panel) {
    frame = 0;
    if (
      !scrollGuideEnabled.value ||
      paused.value ||
      suppress ||
      !panel.isConnected ||
      !panel.getClientRects().length
    )
      return;
    const bounds = panel.getBoundingClientRect(),
      target = bounds.top + bounds.height / 2;
    let nearest = null,
      distance = Infinity;
    const rows = new Map(events.value.map((event) => [event.id, event]));
    for (const card of panel.querySelectorAll(".timeline [data-event-id]")) {
      const row = rows.get(card.dataset.eventId),
        rect = card.getBoundingClientRect();
      if (!row || rect.bottom <= bounds.top || rect.top >= bounds.bottom)
        continue;
      const nextDistance = Math.abs((rect.top + rect.bottom) / 2 - target);
      if (nextDistance < distance) {
        nearest = row;
        distance = nextDistance;
      }
    }
    if (nearest && nearest.id !== focusedId.value) select(nearest);
  }
  function onScroll(event) {
    const panel = event.target;
    if (
      !scrollGuideEnabled.value ||
      paused.value ||
      suppress ||
      frame ||
      !panel?.classList?.contains("timeline-panel")
    )
      return;
    frame = requestAnimationFrame(() => focusVisibleRecord(panel));
  }
  watch([projectId, recordKind], stopScrollGuide);
  onMounted(() => document.addEventListener("scroll", onScroll, true));
  onBeforeUnmount(() => {
    document.removeEventListener("scroll", onScroll, true);
    cancelAnimationFrame(frame);
    cancelAnimationFrame(resumeFrame);
  });
  return {
    scrollGuideEnabled,
    toggleScrollGuide,
    stopScrollGuide,
    pauseScrollGuide,
  };
}
