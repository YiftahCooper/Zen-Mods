/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

// Discoverability (owner, 8 Dec 2026): an icon's name is only its label, and
// search must find it by any common name or term a person might type. The
// queries are in picker-ranks.mjs, with the pickers as the Sine runtime
// builds them.

import assert from "node:assert/strict";
import test from "node:test";

import { DISCOVERABILITY_QUERIES, loadPickers } from "./picker-ranks.mjs";

// "iconsOnly": a picker with the Emojis set unticked; "withEmoji": the
// default tab, Space and folder pickers, where matching emoji come first.
const { icons: ICONS, iconsOnlyResults, withEmojiResults } = await loadPickers();
const results = (model, query) => (model === "iconsOnly" ? iconsOnlyResults : withEmojiResults)(query);
const iconsOnlyPicker = "iconsOnly";
const withEmojiPicker = "withEmoji";

test("at least 60 natural queries, across the Zen and Lucide sets", () => {
  assert.ok(DISCOVERABILITY_QUERIES.length >= 60, String(DISCOVERABILITY_QUERIES.length));
  assert.ok(DISCOVERABILITY_QUERIES.some(([, id]) => id.startsWith("zen:")));
  assert.ok(DISCOVERABILITY_QUERIES.some(([, id]) => id.startsWith("lucide:")));
  const ids = new Set(ICONS.map((record) => record.id));
  for (const [, id] of DISCOVERABILITY_QUERIES) assert.ok(ids.has(id), id);
});

test("each natural query shows its icon among the first 10 of an icons-only picker", () => {
  const misses = [];
  let inFirstFive = 0;
  for (const [query, id] of DISCOVERABILITY_QUERIES) {
    const rank = results(iconsOnlyPicker, query).indexOf(id) + 1;
    if (!rank || rank > 10) misses.push(`${query} -> ${id}: ${rank || "not found"}`);
    if (rank && rank <= 5) inFirstFive++;
  }
  assert.deepEqual(misses, []);
  assert.ok(inFirstFive >= DISCOVERABILITY_QUERIES.length - 5, `${inFirstFive} in the first 5`);
});

test("a picker with emoji (the default) finds each one too, after the emoji that match", () => {
  const misses = DISCOVERABILITY_QUERIES.filter(([query, id]) => !results(withEmojiPicker, query).includes(id));
  assert.deepEqual(misses, []);
});

test("other names don't find unrelated icons first", () => {
  // A synonym phrase counts only whole: "trash can" finds Zen's trash, "can" doesn't.
  assert.ok(results(iconsOnlyPicker, "trash can").includes("zen:trash"));
  assert.ok(!results(iconsOnlyPicker, "can").includes("zen:trash"));
  // A category is no name for what an icon shows: "house" doesn't find Zen's bed.
  assert.ok(!results(iconsOnlyPicker, "house").includes("zen:bed"));
  // "bin" puts the bins before Binary, which only starts with it.
  const bin = results(iconsOnlyPicker, "bin");
  assert.ok(bin.indexOf("lucide:trash") < bin.indexOf("lucide:binary"));
});
