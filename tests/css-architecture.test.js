import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { resolve, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "@vue/compiler-sfc";

const root = fileURLToPath(new URL("../", import.meta.url));
const componentRoot = resolve(root, "src/components");
const styleRoot = resolve(root, "src/styles/components");
const originalScopes = {
  "AnnotationStyleEditor.vue": true,
  "EventTour.vue": true,
  "MapAnnotations.vue": false,
  "PdfPreview.vue": false,
  "TerrainView.vue": true,
};

test("component styles live in external component CSS and preserve Vue scope", async () => {
  const names = (await readdir(componentRoot)).filter((name) =>
    name.endsWith(".vue"),
  );
  const references = new Set();
  for (const name of names) {
    const filename = resolve(componentRoot, name);
    const { descriptor, errors } = parse(await readFile(filename, "utf8"), {
      filename,
    });
    assert.deepEqual(errors, [], name);
    for (const style of descriptor.styles) {
      assert.ok(style.src, `${name} must use an external CSS style src`);
      assert.equal(
        style.content.trim(),
        "",
        `${name} must not retain inline CSS`,
      );
      const css = resolve(dirname(filename), style.src);
      assert.ok(
        relative(styleRoot, css) && !relative(styleRoot, css).startsWith(".."),
        `${name} CSS must belong to src/styles/components`,
      );
      assert.ok(css.endsWith(".css"), `${name} must reference a CSS file`);
      assert.ok(
        (await readFile(css, "utf8")).trim(),
        `${name} CSS must not be empty`,
      );
      assert.ok(
        !references.has(css),
        `${name} must not duplicate a component CSS import`,
      );
      references.add(css);
      if (Object.hasOwn(originalScopes, name))
        assert.equal(
          !!style.scoped,
          originalScopes[name],
          `${name} must preserve its original global/scoped behavior`,
        );
    }
    if (Object.hasOwn(originalScopes, name))
      assert.equal(
        descriptor.styles.length,
        1,
        `${name} must retain its stylesheet`,
      );
  }
});
