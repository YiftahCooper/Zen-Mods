/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

// Zen Icons 0.4.4, the owner's answers of 8 Dec 2026:
// - icons come before emoji that match a search equally well, in the tab,
//   folder and Space pickers;
// - a search shows each category once, under its own name (no "Other Names"
//   or "Partial Matches" headings);
// - the same icon (same set, pack and id) is never shown twice, browsing or
//   searching. Twins (Zen's Heart and Lucide's Heart) are different icons.

import assert from "node:assert/strict";
import test from "node:test";

import { ZEN_BUILT_IN_ICONS } from "../../src/zen/common/emojis/ZenBuiltInIcons.mjs";
import { LUCIDE_ICONS } from "../../src/zen/common/emojis/ZenLucideIcons.mjs";
import { createIconRecord } from "../../src/zen/common/emojis/ZenIconRegistry.mjs";
import { reconcileNativeIcons } from "../../src/zen-icons-sine/native-reconciler.mjs";
import { createPickerModel } from "../../src/zen-icons-sine/picker-model.mjs";
import { buildLucideCatalog } from "../../scripts/generate_zen_icon_catalog.mjs";
import { DISCOVERABILITY_QUERIES, TWIN_QUERIES, loadPickers } from "./picker-ranks.mjs";

const pickers = await loadPickers();
const all = [...pickers.emoji, ...pickers.icons];
const ids = (model, query) => {
  model.setQuery(query);
  return model.snapshot().groups.flatMap((group) => group.records.map((record) => record.id));
};

const emoji = (id, name, tags, category = "Symbols") =>
  createIconRecord({ id, provider: "emoji", name, aliases: tags, tags, categories: [category], source: "*", kind: "emoji" });
const icon = (provider, id, name, aliases, category = "Symbols") =>
  createIconRecord({ id, provider, name, aliases, tags: [], categories: [category], source: `${id}.svg`, kind: "svg" });

test("an icon comes before an emoji that matches equally well, in every picker", () => {
  const records = [
    emoji("star", "star", ["star"]),
    emoji("glowing", "glowing star", ["star", "glow"]),
    icon("lucide", "star", "Star", []),
    icon("zen", "star", "Star", []),
    icon("custom", "p:star.png", "Star", []),
  ];
  for (const defaultKind of ["tab", "folder", "space"]) {
    const model = createPickerModel(records, { defaultKind });
    // Named "Star" alike: Zen, Lucide, your own picture, then the emoji. The
    // emoji tagged "star" (a weaker match) comes after the one named it.
    assert.deepEqual(ids(model, "star"), [
      "zen:star", "lucide:star", "custom:p:star.png", "emoji:star", "emoji:glowing",
    ], defaultKind);
    // Browsing keeps the usual order: emoji first.
    assert.deepEqual(ids(model, "").slice(0, 2), ["emoji:star", "emoji:glowing"], defaultKind);
  }
  // An emoji that matches better still comes first: named "glow" beats an
  // icon only tagged it.
  const glow = createPickerModel([
    icon("zen", "lamp", "Lamp", ["glow"]),
    emoji("glow", "glow", []),
  ]);
  assert.deepEqual(ids(glow, "glow"), ["emoji:glow", "zen:lamp"]);
});

test("the owner's searches put Zen's icon first in the tab, folder and Space pickers", async () => {
  for (const kind of ["tab", "folder", "space"]) {
    const model = createPickerModel(all, { defaultKind: kind });
    for (const [query, id] of [
      ["love", "zen:heart"], ["heart", "zen:heart"], ["star", "zen:star-1"], ["bin", "zen:trash"],
      ["bug", "zen:bug"], ["cloud", "zen:cloud"], ["key", "zen:key"], ["sun", "zen:sun"],
    ]) {
      assert.equal(ids(model, query)[0], id, `${kind}: ${query}`);
    }
    // plane and droplet: Lucide's icon of that exact name, then Zen's twin.
    assert.deepEqual(ids(model, "plane").slice(0, 2), ["lucide:plane", "zen:airplane"], kind);
    assert.deepEqual(ids(model, "droplet").slice(0, 2), ["lucide:droplet", "zen:water"], kind);
  }
});

test("a search heads each category once, by its own name", () => {
  for (const query of ["love", "star", "heart", "bin", "key"]) {
    pickers.tab.setQuery(query);
    const names = pickers.tab.snapshot().groups.map((group) => group.categoryName);
    assert.equal(new Set(names).size, names.length, query);
    assert.ok(names.every((name) => !name.includes(":")), `${query}: ${names}`);
  }
  // A category whose best match is weak comes after the stronger ones:
  // "love" lists Symbols (Zen's Heart, exact) first and Flags (a part of a
  // word) last.
  pickers.tab.setQuery("love");
  const love = pickers.tab.snapshot().groups;
  assert.equal(love[0].categoryName, "Symbols");
  assert.equal(love.at(-1).tier, "partial");
});

// Is any icon shown twice today? Checked over the whole catalogue: no two
// records share an id, each record has one category (a group takes the
// first), and no browse or search lists an id twice.
test("no icon is listed twice, browsing or searching, in either picker", () => {
  const seen = new Set();
  for (const record of all) {
    assert.ok(!seen.has(record.id), record.id);
    seen.add(record.id);
    assert.equal(record.categories.length, 1, record.id);
  }
  pickers.tab.setQuery("");
  const categories = pickers.tab.snapshot().availableCategories;
  const queries = [
    "", ...categories, ...DISCOVERABILITY_QUERIES.map(([query]) => query),
    ...TWIN_QUERIES.map(([query]) => query), "a", "e", "s", "1",
  ];
  for (const model of [pickers.tab, pickers.iconsOnly]) {
    for (const query of queries) {
      const shown = ids(model, query);
      assert.equal(new Set(shown).size, shown.length, `"${query}"`);
    }
  }
  // Twins are different icons: both stay.
  const heart = ids(pickers.tab, "heart");
  assert.ok(heart.includes("zen:heart") && heart.includes("lucide:heart"));
});

test("a record given twice is still shown once", () => {
  const heart = icon("zen", "heart", "Heart", ["love"], "Symbols");
  const again = icon("zen", "heart", "Heart", ["love"], "Other");
  const picture = (pack, category) =>
    createIconRecord({
      id: `custom:${pack}:heart.png`, provider: "custom", name: "Heart", tags: [pack],
      categories: [category], source: `${pack}.png`, kind: "raster", pack, path: "heart.png",
    });
  const model = createPickerModel([
    heart, again, picture("cards", "Games"), picture("cards", "Other"), picture("love", "Other"),
  ]);
  for (const query of ["", "heart", "love", "other", "symbols"]) {
    const shown = ids(model, query);
    assert.equal(new Set(shown).size, shown.length, `"${query}"`);
  }
  // The same picture in two packs is two icons.
  assert.deepEqual(ids(model, "heart").sort(), ["custom:cards:heart.png", "custom:love:heart.png", "zen:heart"]);
});

test("two of Zen's unknown icons with one file name are two icons; one URL given twice is one", () => {
  const first = "chrome://browser/skin/zen-icons/selectable/new-thing.svg";
  const second = "chrome://browser/skin/zen-icons/other/new-thing.svg";
  const { records } = reconcileNativeIcons([], [first, second, first]);
  assert.deepEqual(records.map((record) => record.source), [first, second]);
  assert.equal(new Set(records.map((record) => record.id)).size, 2);
  const model = createPickerModel(records);
  for (const query of ["", "new thing"]) {
    model.setQuery(query);
    const shown = model.snapshot().groups.flatMap((group) => group.records.map((record) => record.source));
    assert.deepEqual(shown.sort(), [second, first].sort(), `"${query}"`);
  }
});

test("equal matches among your own pictures keep one order, however the folders were read", () => {
  const picture = (pack, path, category, order) =>
    createIconRecord({
      id: `custom:${pack}:${path}`, provider: "custom", name: "Star", tags: [pack],
      categories: [category], source: `${pack}/${path}`, kind: "raster", pack, path, order,
    });
  const records = [
    picture("sky", "star.png", "Night", 0),
    picture("cards", "star.png", "Games", 0),
    picture("badges", "gold/star.png", "Awards", 0),
  ];
  const order = (input) => {
    const model = createPickerModel(input);
    model.setQuery("star");
    const snapshot = model.snapshot();
    return [snapshot.groups.map((group) => group.categoryName), ids(model, "star")];
  };
  const forward = order(records);
  assert.deepEqual(order([...records].reverse()), forward);
  assert.deepEqual(forward[1], ["custom:badges:gold/star.png", "custom:cards:star.png", "custom:sky:star.png"]);
});

// A Lucide twin now sits in its Zen icon's category (0.4.4), so Hidden
// Categories follows it there: hiding Other no longer hides Lucide's Heart
// (now under Symbols), and hiding Symbols hides both hearts.
test("Hidden Categories follows the twins into their Zen icon's category", () => {
  const heart = (hidden) => {
    const model = createPickerModel(all, { disabledCategories: hidden });
    return ids(model, "heart").filter((id) => id === "zen:heart" || id === "lucide:heart");
  };
  assert.deepEqual(heart([]), ["zen:heart", "lucide:heart"]);
  assert.deepEqual(heart(["Other"]), ["zen:heart", "lucide:heart"]);
  assert.deepEqual(heart(["Symbols"]), []);
  // Browsing too: Lucide's Heart is listed under Symbols, not Other.
  const model = createPickerModel(all);
  model.setQuery("");
  const where = model.snapshot().groups.find((group) => group.records.some((record) => record.id === "lucide:heart"));
  assert.equal(where.category, "Symbols");
});

test("a Lucide twin is listed in its Zen icon's category", () => {
  const zenIds = new Map(ZEN_BUILT_IN_ICONS.map((record) => [record.id, record]));
  const lucide = new Map(LUCIDE_ICONS.map((record) => [record.id, record]));
  let twins = 0;
  for (const zen of zenIds.values()) {
    for (const twin of zen.lucideTwins ?? []) {
      twins++;
      assert.deepEqual(lucide.get(`lucide:${twin}`).categories, [zen.categories[0]], twin);
    }
  }
  assert.equal(twins, 82);
  // The generator does it: a twin takes the Zen icon's category, any other
  // Lucide icon keeps the one from its own words.
  const records = buildLucideCatalog({
    tags: { heart: ["love"], "heart-crack": ["love", "broken"] },
    zenIcons: [{ id: "zen:heart", name: "Heart", categories: ["Symbols"], lucideTwins: ["heart"] }],
    sourceFor: (id) => `lucide/${id}.svg`,
  });
  assert.deepEqual(records.map((record) => [record.id, record.categories[0]]), [
    ["lucide:heart", "Symbols"], ["lucide:heart-crack", "Other"],
  ]);
});
