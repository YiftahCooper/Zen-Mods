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
import { MATCH_TIERS } from "../../src/zen/common/emojis/ZenIconRegistry.mjs";
import {
  DISCOVERABILITY_QUERIES,
  REVIEW_QUERIES,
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

// Worse for another reason, one place at most.
const EXCEPTIONS = {
  // Lucide's Baseline is now named for its drawing, Text Colour, so it has
  // the word in its name; Palette comes second.
  colour: "Lucide's Text Colour (renamed from Baseline) now comes first",
  color: "Lucide's Text Colour (renamed from Baseline) now comes first",
  // Award and Trophy match "prize" equally (both tagged it; Award first by
  // name). 0.4.2 listed Trophy third only because the trophy emoji's group
  // pulled it in; a group now holds one kind of match.
  prize: "Award, an equal match, comes before Trophy",
};
// Zen's icon may also come one place lower behind its own restored Lucide
// twin ("copy": Lucide Copy, then Zen's Overlapping Squares).
const TWINS = new Map(ZEN_BUILT_IN_ICONS.map((record) => [record.id, record.lucideTwins ?? []]));
const twinFirst = (now, picker) =>
  (TWINS.get(now.id) ?? []).some((twin) => now[`${picker}First`][0] === `lucide:${twin}`);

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
      const slack = query in EXCEPTIONS || twinFirst(now, picker) ? 1 : 0;
      if (!now[picker] || now[picker] > before[picker] + slack) {
        worse.push(`${query} (${picker}): ${before[picker]} -> ${now[picker]}`);
      }
    }
  }
  assert.deepEqual(worse, []);
});

test("a folder's picker with emoji (the default) searches exactly like a tab's", () => {
  for (const [query] of QUERIES) {
    assert.deepEqual(pickers.folderWithEmojiResults(query), pickers.withEmojiResults(query), query);
  }
});

test("the picker's groups never put a weaker match before a stronger one", () => {
  for (const model of [pickers.tab, pickers.iconsOnly]) {
    for (const [query] of [...QUERIES, ["heart"], ["camera"], ["music"]]) {
      model.setQuery(query);
      const groups = model.snapshot().groups;
      const tiers = groups.map((group) => MATCH_TIERS.indexOf(group.tier));
      assert.ok(tiers.every((tier) => tier >= 0), query);
      assert.deepEqual(tiers, [...tiers].sort((a, b) => a - b), `${query}: ${groups.map((g) => `${g.categoryName}/${g.tier}`)}`);
      // A category's first group is named for it; a later one (always after
      // it) says what it holds: "Objects: Other Names".
      const seen = new Set();
      for (const group of groups) {
        const later = seen.has(group.category);
        seen.add(group.category);
        assert.equal(/: (More Matches|Other Names|Partial Matches)$/.test(group.categoryName), later, `${query}: ${group.categoryName}`);
      }
    }
  }
  // The review's cases: "bin" lists Wastebasket (another name) before Binary
  // File (a prefix); "love" Zen's Heart before the heart emoji found
  // through "heart".
  const bin = pickers.withEmojiResults("bin");
  assert.ok(bin.indexOf("emoji:u-1f5d1-fe0f") < bin.indexOf("lucide:file-digit"), "bin");
  assert.ok(bin.indexOf("zen:trash") < bin.indexOf("lucide:binary"), "bin");
  const love = pickers.withEmojiResults("love");
  assert.ok(love.indexOf("zen:heart") < love.indexOf("emoji:u-1f496"), "love");
});

// 0.4.2 hid 92 Lucide icons as copies of Zen's own; 0.4.3 shows all but code
// and rss. Searching such a Lucide icon's id words ("message circle", "copy")
// must still list Zen's twin among the first 3, as 0.4.2 found it. Six of
// 0.4.2's pairs were not twins, from file names that don't match the drawing.
const NOT_TWINS = {
  "zen:globe-1": "earth", // Light Bulb
  "zen:globe": "globe", // Albums
  "zen:lightning": "bolt", // Hex Nut
  "zen:school": "school", // Graduation Cap; Lucide's is a building
  "zen:weight": "weight", // Dumbbell; Lucide's is a weight
  "zen:people": "group", // Lucide's Group is a grouping symbol
};

test("every restored Lucide twin leaves Zen's own icon among the first 3", () => {
  const pairs = ZEN_BUILT_IN_ICONS.flatMap((record) =>
    (record.lucideTwins ?? []).map((twin) => [record.id, twin]),
  );
  assert.equal(pairs.length, 84);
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
