/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

// Discoverability (owner, 8 Dec 2026): an icon's name is only its label, and
// search must find it by any common name or term a person might type. Each
// query is a natural word for a real thing with several names, with the icon
// it should find. Results are read in the picker's own order (category groups,
// best match first), built as the Sine runtime builds them.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

import { ZEN_BUILT_IN_ICONS } from "../../src/zen/common/emojis/ZenBuiltInIcons.mjs";
import { IONICON_ICONS } from "../../src/zen/common/emojis/ZenIoniconsIcons.mjs";
import { LUCIDE_ICONS } from "../../src/zen/common/emojis/ZenLucideIcons.mjs";
import { createIconRecord } from "../../src/zen/common/emojis/ZenIconRegistry.mjs";
import { createPickerModel } from "../../src/zen-icons-sine/picker-model.mjs";

export const DISCOVERABILITY_QUERIES = [
  ["bin", "zen:trash"], ["rubbish", "lucide:trash"], ["garbage", "lucide:trash-2"],
  ["waste", "zen:trash"], ["aeroplane", "zen:airplane"], ["aircraft", "lucide:plane"],
  ["flight", "zen:airplane"], ["jet", "lucide:plane"], ["spanner", "zen:build"],
  ["couch", "lucide:sofa"], ["settee", "lucide:sofa"], ["mobile", "lucide:smartphone"],
  ["cell phone", "lucide:smartphone"], ["cellphone", "lucide:smartphone"], ["cell", "lucide:smartphone"],
  ["telephone", "zen:call"], ["handset", "zen:call"], ["telly", "lucide:tv"],
  ["television", "lucide:tv"], ["lorry", "lucide:truck"], ["cab", "lucide:car-taxi-front"],
  ["motorbike", "lucide:motorbike"], ["bicycle", "lucide:bike"], ["underground", "zen:train"],
  ["metro", "zen:train"], ["boat", "lucide:ship"], ["suitcase", "lucide:luggage"],
  ["world", "lucide:earth"], ["planet", "zen:planet"], ["bolt", "lucide:bolt"],
  ["nut", "lucide:bolt"], ["screw", "lucide:bolt"], ["fastener", "lucide:bolt"],
  ["hardware", "lucide:bolt"], ["thunderbolt", "zen:lightning"], ["torch", "lucide:flashlight"],
  ["biscuit", "lucide:cookie"], ["sweets", "lucide:candy"], ["puppy", "lucide:dog"],
  ["kitten", "lucide:cat"], ["bunny", "lucide:rabbit"], ["insect", "zen:bug"],
  ["email", "zen:mail"], ["envelope", "lucide:mail"], ["speech bubble", "zen:chat"],
  ["conversation", "zen:chat"], ["notification", "zen:bell"], ["tick", "zen:checkbox"],
  ["checkmark", "lucide:check"], ["magnifying glass", "lucide:search"], ["find", "lucide:search"],
  ["preferences", "lucide:settings"], ["gear", "lucide:settings"], ["directory", "zen:folder"],
  ["document", "zen:page"], ["picture", "zen:image"], ["photograph", "lucide:image"],
  ["movie", "zen:video"], ["cinema", "lucide:film"], ["home", "lucide:house"],
  ["love", "zen:heart"], ["favourite", "zen:heart"], ["favorite", "zen:star-1"],
  ["colour", "zen:palette"], ["color", "zen:palette"], ["padlock", "zen:lock-closed"],
  ["dollar", "zen:logo-usd"], ["cash", "zen:coins"], ["present", "zen:present"],
  ["celebration", "zen:tada"], ["prize", "lucide:trophy"], ["spectacles", "lucide:glasses"],
  ["parcel", "lucide:package"], ["wifi", "lucide:wifi"], ["wireless", "lucide:wifi"],
  ["headset", "lucide:headphones"], ["mic", "lucide:mic"], ["restroom", "lucide:toilet"],
  ["bathtub", "lucide:bath"], ["date", "zen:calendar"], ["agenda", "zen:calendar"],
  ["statistics", "zen:stats-chart"], ["graduation", "zen:school"], ["espresso", "zen:cafe"],
  ["burger", "zen:fast-food"], ["silverware", "zen:cutlery"], ["medication", "lucide:pill"],
  ["clinic", "lucide:hospital"], ["idea", "zen:globe-1"], ["jigsaw", "zen:extension-puzzle"],
  ["extension", "zen:extension-puzzle"], ["duplicate", "zen:squares"], ["chain", "lucide:link"],
  ["attachment", "lucide:paperclip"], ["database", "zen:server"], ["shell", "zen:terminal"],
  ["seashell", "lucide:shell"], ["song", "zen:music"], ["snowy", "lucide:snowflake"],
  ["sunny", "zen:sun"], ["approve", "zen:thumbs-up"], ["invoice", "zen:receipt"],
  ["plaster", "zen:bandage"], ["band aid", "zen:bandage"], ["notebook", "lucide:notebook"],
  ["post-it", "lucide:sticky-note"], ["computer mouse", "lucide:mouse"], ["ipad", "lucide:tablet"],
];

const context = {};
vm.runInNewContext(
  await readFile(new URL("../../src/zen/common/emojis/ZenEmojisData.min.mjs", import.meta.url), "utf8"),
  context,
);
// As runtime.sys.mjs builds them: an emoji's tags are also its aliases.
const EMOJI = context.ZenEmojisData.map((emoji) =>
  createIconRecord({
    id: `u-${[...emoji.emoji].map((character) => character.codePointAt(0).toString(16)).join("-")}`,
    provider: "emoji",
    name: emoji.name || emoji.tags.at(-1) || emoji.emoji,
    aliases: emoji.tags,
    tags: emoji.tags,
    categories: [emoji.category || "Other"],
    source: emoji.emoji,
    kind: "emoji",
    order: emoji.order,
  }),
);
const ICONS = [...ZEN_BUILT_IN_ICONS, ...IONICON_ICONS, ...LUCIDE_ICONS];
const results = (model, query) => {
  model.setQuery(query);
  return model.snapshot().groups.flatMap((group) => group.records.map((record) => record.id));
};
// The folder picker shows Zen and Lucide icons only; the tab picker adds emoji first.
const folderPicker = createPickerModel([...EMOJI, ...ICONS], { onlyIcons: true });
const tabPicker = createPickerModel([...EMOJI, ...ICONS], { defaultKind: "tab" });

test("at least 60 natural queries, across the Zen and Lucide sets", () => {
  assert.ok(DISCOVERABILITY_QUERIES.length >= 60, String(DISCOVERABILITY_QUERIES.length));
  assert.ok(DISCOVERABILITY_QUERIES.some(([, id]) => id.startsWith("zen:")));
  assert.ok(DISCOVERABILITY_QUERIES.some(([, id]) => id.startsWith("lucide:")));
  const ids = new Set(ICONS.map((record) => record.id));
  for (const [, id] of DISCOVERABILITY_QUERIES) assert.ok(ids.has(id), id);
});

test("each natural query shows its icon among the first 10 of the folder picker", () => {
  const misses = [];
  let inFirstFive = 0;
  for (const [query, id] of DISCOVERABILITY_QUERIES) {
    const rank = results(folderPicker, query).indexOf(id) + 1;
    if (!rank || rank > 10) misses.push(`${query} -> ${id}: ${rank || "not found"}`);
    if (rank && rank <= 5) inFirstFive++;
  }
  assert.deepEqual(misses, []);
  assert.ok(inFirstFive >= DISCOVERABILITY_QUERIES.length - 5, `${inFirstFive} in the first 5`);
});

test("the tab picker finds each one too, after the emoji that match", () => {
  const misses = DISCOVERABILITY_QUERIES.filter(([query, id]) => !results(tabPicker, query).includes(id));
  assert.deepEqual(misses, []);
});

test("other names don't find unrelated icons first", () => {
  // A synonym phrase counts only whole: "trash can" finds Zen's trash, "can" doesn't.
  assert.ok(results(folderPicker, "trash can").includes("zen:trash"));
  assert.ok(!results(folderPicker, "can").includes("zen:trash"));
  // A category is no name for what an icon shows: "house" doesn't find Zen's bed.
  assert.ok(!results(folderPicker, "house").includes("zen:bed"));
  // "bin" puts the bins before Binary, which only starts with it.
  const bin = results(folderPicker, "bin");
  assert.ok(bin.indexOf("lucide:trash") < bin.indexOf("lucide:binary"));
});
