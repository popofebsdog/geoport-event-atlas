# H08 direct map selection and history rail

Root owns workspace camera/pending commit and annotation_ui owns rail appearance.
GIS owns useProjectMap/TerrainView and targeted browser acceptance. Preserve
runCamera, tile/pane/source/coordinates, independent records and 2D group counts.

- Default focused/selected records do not create permanent Leaflet name labels or
  MapLibre popups. Pointer hover still exposes the existing 2D name tooltip.
- Explicit 2D show-all-names checkbox remains available.
- Clicking a shared coordinate chooses its current focused member when present,
  otherwise its first record in the existing visible record order.
- Reader must really commit the same record as the selected rail entry; dialog
  visibility or pending placeholders cannot count as successful reading.
- Other shared members remain reachable through real history-rail controls and
  the existing 3D keyboard record list. Never merge/drop independent 3D features.
- Remove only popup-specific state/code. Keep 3D real DEM, annotations/holes,
  camera sync, north, source recovery and lifecycle behavior.

Steps:
- [x] RED: actual 2D and3D shared-point clicks show no popup, commit Reader/rail,
      then select the other shared record through the rail.
- [x] GREEN: direct selection and default no persistent label/popup.
- [x] Update previous shared-popup acceptance to the new explicit behavior;
      retain hover/show-all, independent feature IDs and keyboard choices.
- [x] Verify real Reader headings after the hidden-Leaflet navigation fix;
      run focused GIS tests and obtain readonly crossreview.

Evidence:
- .local/map-selection-red.log: real2D/3D popup1 vs expected0, bothRED.
- .local/map-selection-green.log:2/2GREEN9.3s; actual committed Reader title,
  aria-busy=false and rail aria-current match; shared second member via rail.
- .local/terrain-reader-committed-red.log: requiring an actual Reader title
  exposes hidden3D Leaflet fly interruption; Root fixes hidden fly animate:false.
- .local/terrain-reader-committed-green.log: true-header App+mobile icon2/2GREEN14.2s.
- .local/map-selection-regression.log:23PASS/2unchanged live skips1.2m, including
  holes/DEM/camera/north/source failure/timeout/retry/disposal and hover/show-all.
- .local/map-selection-tooltip-cleanup.log: old hover tooltip actually mounted
  before animated destroy/remount, then no orphan/permanent tooltip;1PASS1.7s.
- user zoom12 original independent RED now GREEN in
  .local/history-zoom-review-green.log (Root owns initialized reading zoom state).

No change to runCamera, official URLs, geometry, media, authentication or APIs.
