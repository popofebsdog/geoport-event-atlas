import test from "node:test";
import assert from "node:assert/strict";
import { splitStoredMedia, isStillPhoto } from "../shared/photo-media.js";

test("stored media separates GIF from JPEG/PNG/WebP and leaves missing MIME unclassified", () => {
  const result = splitStoredMedia({ photos: ["png", "gif", "jpeg", "webp", "unknown"], photo_media: [
    { id: "png", mime: "image/png" }, { id: "gif", mime: "image/gif" }, { id: "jpeg", mime: "image/jpeg" }, { id: "webp", mime: "image/webp" },
    { id: "not-owned", mime: "image/png" },
  ] });
  assert.deepEqual(result.photos.map(item => item.id), ["png", "jpeg", "webp"]);
  assert.deepEqual(result.animations.map(item => item.id), ["gif"]);
  assert.deepEqual(result.unknown.map(item => item.id), ["unknown"]);
  assert.equal(isStillPhoto({ mime: "image/gif" }), false);
  assert.equal(isStillPhoto({}), false);
  assert.equal(isStillPhoto({ mime: "image/svg+xml" }), false);
  assert.deepEqual(splitStoredMedia({photos:["legacy"]}).unknown.map(item => item.id), ["legacy"]);
  assert.deepEqual(splitStoredMedia(null), { photos: [], animations: [], unknown: [] });
});
