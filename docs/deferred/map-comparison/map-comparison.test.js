import test from "node:test";
import assert from "node:assert/strict";

// The assertions describe the renderer contract before implementation exists.
const comparison = await import("../src/lib/mapComparison.js").catch(
  () => ({}),
);
function clips(size, divider, transform) {
  assert.equal(
    typeof comparison.comparisonClipPaths,
    "function",
    "comparison clipping has a pure screen-to-layer coordinate helper",
  );
  return comparison.comparisonClipPaths(size, divider, transform);
}
const identity = ([x, y]) => ({ x, y });

test("map comparison splits a shared viewport exactly at zero, half and full width", () => {
  assert.deepEqual(clips({ x: 800, y: 400 }, 50, identity), {
    left: "polygon(0px 0px, 400px 0px, 400px 400px, 0px 400px)",
    right: "polygon(400px 0px, 800px 0px, 800px 400px, 400px 400px)",
  });
  assert.equal(
    clips({ x: 800, y: 400 }, 0, identity).left,
    "polygon(0px 0px, 0px 0px, 0px 400px, 0px 400px)",
  );
  assert.equal(
    clips({ x: 800, y: 400 }, 100, identity).right,
    "polygon(800px 0px, 800px 0px, 800px 400px, 800px 400px)",
  );
});

test("map comparison converts every screen corner to moving Leaflet layer coordinates", () => {
  const transform = ([x, y]) => ({ x: x + 125, y: y - 40 });
  assert.deepEqual(clips({ x: 800, y: 400 }, 50, transform), {
    left: "polygon(125px -40px, 525px -40px, 525px 360px, 125px 360px)",
    right: "polygon(525px -40px, 925px -40px, 925px 360px, 525px 360px)",
  });
  assert.deepEqual(clips({ x: 400, y: 300 }, 25, transform), {
    left: "polygon(125px -40px, 225px -40px, 225px 260px, 125px 260px)",
    right: "polygon(225px -40px, 525px -40px, 525px 260px, 225px 260px)",
  });
});

test("map comparison clamps a divider without inventing a second camera", () => {
  assert.deepEqual(
    clips({ x: 390, y: 500 }, -20, identity),
    clips({ x: 390, y: 500 }, 0, identity),
  );
  assert.deepEqual(
    clips({ x: 390, y: 500 }, 140, identity),
    clips({ x: 390, y: 500 }, 100, identity),
  );
  assert.deepEqual(
    clips({ x: 390, y: 500 }, NaN, identity),
    clips({ x: 390, y: 500 }, 50, identity),
  );
});

test("the two comparison purposes require real orthophoto sources and never substitute catalog imagery", () => {
  assert.equal(
    typeof comparison.comparisonSourceGroups,
    "function",
    "source eligibility separates project orthophotos from thematic references",
  );
  const reference = { id: "official", name: "官方圖資", kind: "thematic" },
    first = { id: "ortho-one", name: "測試正射第一期", kind: "ortho" },
    second = { id: "ortho-two", name: "測試正射第二期", kind: "ortho" };
  assert.deepEqual(
    comparison.comparisonSourceGroups([reference], "reference"),
    { left: [], right: [reference] },
  );
  assert.deepEqual(
    comparison.comparisonSourceGroups([reference, first, second], "reference"),
    { left: [first, second], right: [reference] },
  );
  assert.deepEqual(
    comparison.comparisonSourceGroups([reference, first, second], "periods"),
    { left: [first, second], right: [first, second] },
  );
});
