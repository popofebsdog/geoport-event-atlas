import L from "leaflet";

// Keep one current zoom intent. flyTo cancels its previous RAF through Leaflet's
// public API, while native CSS zooms finish before a new intent is applied.
export function createMapZoom(map) {
  let target,
    anchor,
    ownMotion = false,
    applying = false,
    cssZoom = false,
    disposed = false,
    applyFrame = null;
  const container = map.getContainer();
  const wheelEnabled = map.scrollWheelZoom.enabled();
  map.scrollWheelZoom.disable();

  function clearIntent() {
    cancelAnimationFrame(applyFrame);
    applyFrame = null;
    target = undefined;
    anchor = null;
    ownMotion = false;
  }
  function cancel({ stop = true } = {}) {
    const moving = ownMotion;
    clearIntent();
    if (moving && stop && !disposed) map.stop();
  }
  function externalStart() {
    if (!applying) cancel();
  }
  function nativeZoom() {
    cssZoom = true;
  }
  function zoomEnd() {
    if (cssZoom) {
      cssZoom = false;
      if (target !== undefined) {
        cancelAnimationFrame(applyFrame);
        applyFrame = null;
        apply();
      }
    } else if (ownMotion) {
      ownMotion = false;
      if (applyFrame === null) clearIntent();
    }
  }
  function apply() {
    if (disposed || cssZoom || target === undefined || !anchor) return;
    const center = map.unproject(
      map
        .project(anchor.latlng, target)
        .subtract(anchor.point.subtract(map.getSize().divideBy(2))),
      target,
    );
    ownMotion = true;
    applying = true;
    try {
      map.flyTo(center, target, {
        duration: 0.12,
        animate: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      });
    } finally {
      applying = false;
    }
  }
  function change(delta, point, deferred = false) {
    if (disposed || !container.isConnected || !Number.isFinite(delta) || !delta)
      return;
    const next = Math.max(
      map.getMinZoom(),
      Math.min(map.getMaxZoom(), (target ?? map.getZoom()) + delta),
    );
    if (next === target || (target === undefined && next === map.getZoom()))
      return;
    if (!anchor || anchor.point.distanceTo(point) > 1)
      anchor = { point, latlng: map.containerPointToLatLng(point) };
    target = next;
    if (deferred) {
      // Leaflet's existing flight RAF runs first. Retargeting once per frame
      // avoids cancelling it at t=0 for every high-frequency wheel event.
      if (applyFrame === null)
        applyFrame = requestAnimationFrame(() => {
          applyFrame = null;
          apply();
        });
    } else {
      cancelAnimationFrame(applyFrame);
      applyFrame = null;
      apply();
    }
  }
  function zoom(direction, shift = false) {
    const point = map.getSize().divideBy(2);
    change(direction * map.options.zoomDelta * (shift ? 3 : 1), point);
  }
  function wheel(event) {
    const normalized = L.DomEvent.getWheelDelta(event);
    if (!normalized || !Number.isFinite(normalized)) return;
    L.DomEvent.stop(event);
    const amount =
      (4 *
        Math.log(
          2 /
            (1 +
              Math.exp(
                -Math.abs(normalized / (map.options.wheelPxPerZoomLevel * 4)),
              )),
        )) /
      Math.LN2;
    const snap = map.options.zoomSnap;
    change(
      Math.sign(normalized) * (snap ? Math.ceil(amount / snap) * snap : amount),
      map.mouseEventToContainerPoint(event),
      true,
    );
  }
  function unload() {
    destroy(false);
  }
  function destroy(restoreWheel = true) {
    if (disposed) return;
    cancel();
    disposed = true;
    container.removeEventListener("wheel", wheel);
    map.off("movestart viewreset dragstart", externalStart);
    map.off("zoomanim", nativeZoom);
    map.off("zoomend", zoomEnd);
    map.off("unload", unload);
    if (restoreWheel && wheelEnabled) map.scrollWheelZoom.enable();
  }
  container.addEventListener("wheel", wheel, { passive: false });
  map.on("movestart viewreset dragstart", externalStart);
  map.on("zoomanim", nativeZoom);
  map.on("zoomend", zoomEnd);
  map.on("unload", unload);
  return { zoom, cancel, destroy };
}
