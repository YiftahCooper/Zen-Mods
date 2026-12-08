import assert from "node:assert/strict";
import test from "node:test";

import { createIconRecord, searchIconRecords } from "../../src/zen/common/emojis/ZenIconRegistry.mjs";
import { reconcileNativeIcons } from "../../src/zen-icons-sine/native-reconciler.mjs";

const KNOWN = createIconRecord({
  id: "book",
  provider: "zen",
  name: "Book",
  tags: ["read"],
  categories: ["Reading"],
  source: "chrome://browser/skin/zen-icons/selectable/book.svg",
  kind: "svg",
});

test("keeps known native values once and appends an unknown native value once", () => {
  const unknown =
    "chrome://browser/skin/zen-icons/selectable/brand-new-camera.svg";
  const result = reconcileNativeIcons(
    [KNOWN],
    [KNOWN.source, unknown, unknown],
  );

  assert.equal(
    result.records.filter((record) => record.source === KNOWN.source).length,
    1,
  );
  assert.equal(
    result.records.filter((record) => record.source === unknown).length,
    1,
  );
  assert.deepEqual(result.unknownValues, [unknown]);

  const appended = result.records.find((record) => record.source === unknown);
  assert.equal(appended.provider, "zen");
  assert.equal(appended.name, "Brand New Camera");
  assert.deepEqual(appended.categories, ["Other"]);
  assert.ok(appended.searchTokens.includes("camera"));
});

test("ignores empty and malformed live values without changing the catalog", () => {
  const result = reconcileNativeIcons([KNOWN], ["", null, "not a resource"]);

  assert.deepEqual(result.records, [KNOWN]);
  assert.deepEqual(result.unknownValues, []);
});

test("an unknown native icon is found by its file name, not by words in its folders (0.4.4)", () => {
  const unknown = "chrome://browser/skin/zen-icons/selectable/new-thing.svg";
  const { records } = reconcileNativeIcons([KNOWN], [unknown]);
  const found = (query) => searchIconRecords(records, query).some((record) => record.source === unknown);
  assert.equal(found("new thing"), true);
  assert.equal(found("thing"), true);
  for (const query of ["browser", "selectable", "svg", "skin", "chrome"]) {
    assert.equal(found(query), false, `"${query}" must not find it`);
  }
});

test("equal custom pictures sort by their raw id, whatever the language's collation (0.4.4)", () => {
  const picture = (path, order) => createIconRecord({
    id: `custom:${path}`, provider: "custom", name: "Star", pack: path.split("/")[0], path,
    source: `file:///${path}`, kind: "image", order,
  });
  const a = picture("Neg-atives/star.png", 0);
  const b = picture("Negatives/star.png", 1);
  const ids = (list) => searchIconRecords(list, "star").map((record) => record.id);
  assert.deepEqual(ids([a, b]), ids([b, a]));
});
