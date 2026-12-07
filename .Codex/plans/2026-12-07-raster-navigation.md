# 2026-12-07 raster navigation / compact true scale

Scope: useMapLayers.js, createBaseLayers/addZoomControls in lib/mapControls.js,
and map browser tests. Root owns workspace/scroll camera completion and Reader.
Keep useProjectMap.runCamera queue, official service URLs/CRS/attribution,
existing map/marker/tile lifecycle, native input semantics and reduced motion.

Acceptance:
- Base imagery retains native updateWhenZooming:true to cover unknown geography
  during far flights. Base pan requests wait until rest (updateWhenIdle:true).
- Official WMS/other raster overlays use updateWhenZooming:false and idle:true,
  requesting only the committed destination level during smooth flyTo/pinch.
  Native button/wheel may prefetch its own final CSS-zoom level.
- Native button/wheel may prefetch that input's final zoom level before CSS zoom
  ends. Do not patch private Leaflet methods or delay its native events.
- Pending overlay tiles leave the actual base imagery and record markers visible.
  Do not claim old imagery can cover geography outside its loaded footprint.
- Six native button/wheel inputs retain their exact previous target and no queue.
- Scale stays truthful and dynamically changes pixel width and m/km units, with
  maxWidth110 (including narrow map panels); no fake constant-distance label.
- Route cancellation, destroy/remount, WMS timeout/retry and D303 remain intact.

Baseline: .local/map-camera-readonly.log, fixture raster, far10.5->15 flyTo.7s:
44move events,160tile requests across z10/11/12/13/14/15; marker retained;
zero blank frames. Desktop scale93..180px. Scroll's animate:false jump is Root scope.

Steps:
- [x] RED: initial source/scale tests expose six raster levels and >110px scale;
      final continuity test rejects the all-false candidate (31 blank frames).
- [x] GREEN: satellite/basic native motion + official WMS destination-only;
      retained tile/marker/continuous camera evidence; compact true-scale test.
- [x] Native base true/true, overlay false/true, scale110; no private patch.
- [x] Verify prior consecutive input, pending tile, destroy/route, D303 regressions.
      .local/raster-continuity-regression.log:12pass/1explicit live skip.
      .local/raster-layers-regression-green.log:11pass/1explicit live skip.
      The initial layers attempt lacked its isolated API; corrected harness rerun
      passed all source tests (no product changes to hide that setup failure).
- [x] Independent readonly review by domain_backend: no P0/P1/P2.
      .local/raster-continuity-green.log:base150/159requests across6levels, WMS12
      requests onlyz15, zero blankframes,43/44camera samples, marker retained.
      Original immediate-fixture baseline160base requests; the final strategy
      deliberately retains necessary base work rather than promising all traffic
      reduction. Repeat counts vary with frame timing (140 on regression run).
      Near/history camera stability is Root workspace scope.
