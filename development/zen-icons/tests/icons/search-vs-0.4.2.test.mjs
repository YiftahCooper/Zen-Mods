/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

// Codex reviews of 0.4.3 (8 Dec 2026): other names (synonyms) and the Lucide
// icons back since 0.4.3 must never make a search worse than in 0.4.2. For
// every discoverability query and the reviews' own, the icon each should find
// comes at least as high as it did in 0.4.2 (fixtures/ranks-0.4.2.json;
// picker-ranks.mjs says how it was made), in a picker with emoji (the default
// for tabs, Spaces and folders) and in one with the Emojis set unticked.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { ZEN_BUILT_IN_ICONS } from "../../src/zen/common/emojis/ZenBuiltInIcons.mjs";
import { MATCH_TIERS, searchIconRecords } from "../../src/zen/common/emojis/ZenIconRegistry.mjs";
import { categoryDisplayName } from "../../src/zen/common/emojis/ZenIconCategories.mjs";
import {
  DISCOVERABILITY_QUERIES,
  REVIEW_QUERIES,
  TWIN_QUERIES,
  loadPickers,
  ranksFor,
} from "./picker-ranks.mjs";

const QUERIES = [...DISCOVERABILITY_QUERIES, ...REVIEW_QUERIES];
const BEFORE = JSON.parse(
  await readFile(new URL("./fixtures/ranks-0.4.2.json", import.meta.url), "utf8"),
);
const pickers = await loadPickers();
const NOW = ranksFor(pickers, QUERIES);
const PICKERS = ["iconsOnly", "withEmoji"];
const TWINS_BEFORE = JSON.parse(
  await readFile(new URL("./fixtures/twins-0.4.2.json", import.meta.url), "utf8"),
);
const TWINS_NOW = ranksFor(pickers, TWIN_QUERIES);

// Worse for another reason, by at most the places given (in the pickers
// given, or both).
const EXCEPTIONS = {
  // Lucide's Baseline is now named for its drawing, Text Colour, so it has
  // the word in its name; Palette comes second.
  colour: [1, "Lucide's Text Colour (renamed from Baseline) now comes first"],
  color: [1, "Lucide's Text Colour (renamed from Baseline) now comes first"],
  // Award and Trophy match "prize" equally (both tagged it; Award first by
  // name). 0.4.2 listed Trophy third only because the trophy emoji's group
  // pulled it in; a group now holds one kind of match.
  prize: [1, "Award, an equal match, comes before Trophy"],
  // 0.4.4: one group per category (owner, 8 Dec 2026). The articulated lorry
  // emoji (tagged "lorry") opens Travel & Places, which now also holds the
  // pickup and delivery truck emoji (found through "truck"), so Lucide's
  // Truck, in the next group, is 4th instead of 2nd.
  // With emoji only: icons only, Truck stays first.
  lorry: [2, "the truck emoji share the lorry emoji's group, ahead of Lucide's Truck", ["withEmoji"]],
};
// Searching a restored Lucide icon's own name lists that icon before its Zen
// twin, which it is named exactly while Zen's has the name as an alias, so
// these 22 Zen icons come exactly one place lower than in 0.4.2, behind their
// twin ("copy": Lucide Copy, then Overlapping Squares). Mostly from 1st to 2nd;
// "droplet" from 3rd to 4th with emoji: the droplet emoji, then Lucide Droplet,
// then the sweat-drops emoji, which matches "droplet" exactly as Water Drop
// does and, as in 0.4.2, comes first on a tie.
const TWIN_SLIPS = [
  "plane", "shopping basket", "briefcase business", "paintbrush", "coffee", "phone",
  "credit card", "utensils", "puzzle", "view", "hamburger", "gamepad", "gamepad 2",
  "grid 3x3", "ice cream bowl", "zap", "navigation", "radiation", "file", "users",
  "copy", "droplet",
];
const TWINS = new Map(ZEN_BUILT_IN_ICONS.map((record) => [record.id, record.lucideTwins ?? []]));
const twinAhead = (query, id, picker) => {
  const results = pickers[`${picker}Results`](query);
  return (TWINS.get(id) ?? []).some((twin) => {
    const at = results.indexOf(`lucide:${twin}`);
    return at >= 0 && at < results.indexOf(id);
  });
};

test("the fixture covers every query", () => {
  assert.equal(Object.keys(NOW).length, 113);
  assert.deepEqual(Object.keys(NOW).sort(), Object.keys(BEFORE).sort());
});

test("no query finds its icon lower than 0.4.2 did, with or without emoji", () => {
  const worse = [];
  for (const [query, now] of Object.entries(NOW)) {
    const before = BEFORE[query];
    assert.equal(now.id, before.id, query);
    for (const picker of PICKERS) {
      if (!before[picker]) continue;
      const exception = EXCEPTIONS[query];
      const slack = Math.max(
        exception && (!exception[2] || exception[2].includes(picker)) ? exception[0] : 0,
        TWIN_SLIPS.includes(query) && twinAhead(query, now.id, picker) ? 1 : 0,
      );
      if (!now[picker] || now[picker] > before[picker] + slack) {
        worse.push(`${query} (${picker}): ${before[picker]} -> ${now[picker]}`);
      }
    }
  }
  assert.deepEqual(worse, []);
  // What the lorry exception rests on: the lorry, pickup truck and delivery
  // truck emoji, all in Travel & Places, then Lucide's Truck; icons only,
  // Truck is first.
  assert.deepEqual(pickers.withEmojiResults("lorry").slice(0, 4),
    ["emoji:u-1f69b", "emoji:u-1f6fb", "emoji:u-1f69a", "lucide:truck"]);
  assert.equal(pickers.iconsOnlyResults("lorry")[0], "lucide:truck");
});

test("a folder's picker with emoji (the default) searches exactly like a tab's", () => {
  for (const [query] of QUERIES) {
    assert.deepEqual(pickers.folderWithEmojiResults(query), pickers.withEmojiResults(query), query);
  }
});

test("each category heads one group, by its own name, ordered by its best match", () => {
  for (const model of [pickers.tab, pickers.iconsOnly]) {
    for (const [query] of [...QUERIES, ["heart"], ["camera"], ["music"], ["star"], ["key"]]) {
      model.setQuery(query);
      const snapshot = model.snapshot();
      const groups = snapshot.groups;
      const where = `${query}: ${groups.map((g) => `${g.categoryName}/${g.tier}`)}`;
      // One group per category, headed by the category's own name only.
      const categories = groups.map((group) => group.category);
      assert.equal(new Set(categories).size, categories.length, where);
      for (const group of groups) {
        assert.equal(group.categoryName, categoryDisplayName(group.category, snapshot.availableCategories), where);
        assert.doesNotMatch(group.categoryName, /: (More Matches|Other Names|Partial Matches)$/, where);
      }
      // A group's tier is its best match; groups come best match first, so a
      // category whose best match is weak comes after every stronger one.
      const tiers = groups.map((group) => MATCH_TIERS.indexOf(group.tier));
      assert.ok(tiers.every((tier) => tier >= 0), where);
      assert.deepEqual(tiers, [...tiers].sort((a, b) => a - b), where);
      // Inside a group, results keep the search's own order (exact, other
      // direct, other names, partial).
      const ranked = searchIconRecords(
        model === pickers.tab ? [...pickers.emoji, ...pickers.icons] : pickers.icons,
        query,
      ).map((record) => record.id);
      for (const group of groups) {
        const at = group.records.map((record) => ranked.indexOf(record.id));
        assert.ok(at.every((index) => index >= 0), `${query}/${group.categoryName}`);
        assert.deepEqual(at, [...at].sort((a, b) => a - b), `${query}/${group.categoryName}`);
      }
    }
  }
  // "bin" lists Zen's Trash and both Lucide Trash icons first, in Files;
  // "love" Zen's Heart first, before the emoji tagged "love".
  assert.deepEqual(pickers.withEmojiResults("bin").slice(0, 3), ["zen:trash", "lucide:trash", "lucide:trash-2"]);
  const love = pickers.withEmojiResults("love");
  assert.equal(love[0], "zen:heart", "love");
  assert.ok(love.indexOf("zen:heart") < love.indexOf("emoji:u-1f970"), "love");
});

// 0.4.2 hid 92 Lucide icons as copies of Zen's own; 0.4.3 shows all but code
// and rss. Searching such a Lucide icon's id words ("message circle", "copy")
// must still list Zen's twin among the first 3, as 0.4.2 found it. Eight of
// 0.4.2's pairs are not twins: file names that don't match the drawing, or
// a different drawing of a related thing.
const NOT_TWINS = {
  "zen:globe-1": "earth", // Light Bulb
  "zen:globe": "globe", // Albums
  "zen:lightning": "bolt", // Hex Nut
  "zen:school": "school", // Graduation Cap; Lucide's is a building
  "zen:weight": "weight", // Dumbbell; Lucide's is a weight
  "zen:people": "group", // Lucide's Group is a grouping symbol
  "zen:construct": "construction", // crossed tools; Lucide's is a road barrier
  "zen:planet": "orbit", // ringed planet; Lucide's is an orbit diagram
};

test("every restored Lucide twin leaves Zen's own icon among the first 3", () => {
  const pairs = ZEN_BUILT_IN_ICONS.flatMap((record) =>
    (record.lucideTwins ?? []).map((twin) => [record.id, twin]),
  );
  assert.equal(pairs.length, 82);
  assert.deepEqual(
    pairs.map(([id, twin]) => [twin.replace(/-/g, " "), id]),
    TWIN_QUERIES,
    "picker-ranks.mjs lists every twin",
  );
  assert.equal(pairs.length + Object.keys(NOT_TWINS).length, 90);
  for (const [zen, twin] of Object.entries(NOT_TWINS)) {
    assert.ok(!pairs.some(([id, lucide]) => id === zen && lucide === twin), zen);
  }
  const misses = [];
  for (const [zen, twin] of pairs) {
    const query = twin.replace(/-/g, " ");
    const iconsOnly = pickers.iconsOnlyResults(query);
    const icons = pickers.withEmojiResults(query).filter((id) => !id.startsWith("emoji:"));
    for (const [picker, results] of [["icons only", iconsOnly], ["with emoji, among icons", icons]]) {
      const rank = results.indexOf(zen) + 1;
      if (!rank || rank > 3) misses.push(`"${query}" (${picker}): ${zen} ${rank || "not found"}`);
    }
  }
  assert.deepEqual(misses, []);
  assert.deepEqual(pickers.iconsOnlyResults("copy").slice(0, 2), ["lucide:copy", "zen:squares"]);
});

test("every restored twin's Zen icon is as high as in 0.4.2, or one lower behind its twin", () => {
  assert.deepEqual(Object.keys(TWINS_BEFORE).sort(), Object.keys(TWINS_NOW).sort());
  const worse = [];
  const slipped = new Set();
  for (const [query, now] of Object.entries(TWINS_NOW)) {
    const before = TWINS_BEFORE[query];
    assert.equal(now.id, before.id, query);
    for (const picker of PICKERS) {
      if (!now[picker]) worse.push(`${query} (${picker}): ${before[picker]} -> not found`);
      if (!before[picker] || !now[picker] || now[picker] <= before[picker]) continue;
      slipped.add(query);
      const allowed =
        TWIN_SLIPS.includes(query) && now[picker] === before[picker] + 1 && twinAhead(query, now.id, picker);
      if (!allowed) worse.push(`${query} (${picker}): ${before[picker]} -> ${now[picker]}`);
    }
  }
  assert.deepEqual(worse, []);
  // The list above is exact: a twin that no longer slips leaves it.
  assert.deepEqual([...slipped].sort(), [...TWIN_SLIPS].sort());
  // "orbit" and "construction" are not twins: Zen's Planet and Construction
  // are no exact match for them.
  assert.ok(!pickers.withEmojiResults("orbit").slice(0, 3).includes("zen:planet"), "orbit");
  // Zen's Construction is named exactly that, as is the 🚧 emoji, so it
  // comes first (icons first on an equal match, 0.4.4). Lucide's road barrier
  // is no twin of it and stays out of its group.
  assert.equal(pickers.withEmojiResults("construction")[0], "zen:construct", "construction");
  pickers.tab.setQuery("construction");
  const tools = pickers.tab.snapshot().groups.find((group) => group.category === "Tools");
  assert.ok(!tools.records.some((record) => record.id === "lucide:construction"), "construction");
  const barrier = pickers.tab.snapshot().groups.find((group) =>
    group.records.some((record) => record.id === "lucide:construction"));
  const record = pickers.icons.find((icon) => icon.id === "lucide:construction");
  assert.ok(barrier, "Lucide's road barrier is still found by construction");
  assert.equal(barrier.category, record.categories[0], "under its own category");
});

test("the first review's queries: celebration, love, cash, sterling, telly", () => {
  assert.equal(NOW.celebration.withEmoji, 1, "Party Popper first, as when it was called Celebration");
  assert.ok(NOW.love.withEmoji <= BEFORE.love.withEmoji, `love: ${NOW.love.withEmoji}`);
  // A category alias (Finance: "money") is no synonym source: "cash" finds
  // money icons, not every Finance icon.
  const cash = pickers.iconsOnlyResults("cash");
  assert.ok(cash.length < 20, `${cash.length} results`);
  for (const id of ["zen:stats-chart", "lucide:chart-column", "lucide:piggy-bank"]) {
    assert.ok(!cash.includes(id), id);
  }
  // "pound" and "tv" have two meanings: the punch emoji (tagged "pound") and
  // the Tuvalu flag (tagged "tv") don't join the money and television groups.
  assert.equal(pickers.withEmojiResults("sterling")[0], "lucide:pound-sterling");
  assert.ok(!pickers.withEmojiResults("sterling").includes("emoji:u-1f44a"));
  assert.ok(!pickers.withEmojiResults("telly").includes("emoji:u-1f1f9-1f1fb"));
  assert.equal(pickers.withEmojiResults("telly")[0], "lucide:tv");
});

test("trash: both Trash icons come before Shredder", () => {
  const trash = pickers.iconsOnlyResults("trash");
  assert.deepEqual(trash.slice(0, 2), ["zen:trash", "lucide:trash"]);
  assert.ok(trash.indexOf("lucide:shredder") > trash.indexOf("lucide:trash-2"));
});

test("Milestone is named for its drawing and still found by its old name", () => {
  assert.equal(pickers.iconsOnlyResults("right arrow signpost")[0], "lucide:milestone");
  assert.equal(pickers.iconsOnlyResults("milestone")[0], "lucide:milestone");
});
