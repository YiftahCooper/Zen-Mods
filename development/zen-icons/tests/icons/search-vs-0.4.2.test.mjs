/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

// Codex review of 0.4.3 (8 Dec 2026): other names (synonyms) must never make
// a search worse than in 0.4.2. For every discoverability query and the
// review's own, the icon each should find comes at least as high in both
// pickers as it did in 0.4.2 (fixtures/ranks-0.4.2.json; picker-ranks.mjs says
// how it was made).

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  DISCOVERABILITY_QUERIES,
  REVIEW_QUERIES,
  loadPickers,
  ranksFor,
} from "./picker-ranks.mjs";

const BEFORE = JSON.parse(
  await readFile(new URL("./fixtures/ranks-0.4.2.json", import.meta.url), "utf8"),
);
const pickers = await loadPickers();
const NOW = ranksFor(pickers, [...DISCOVERABILITY_QUERIES, ...REVIEW_QUERIES]);

// Worse for a reason other than synonyms, one place at most.
const EXCEPTIONS = {
  // Lucide's Baseline is now named for its drawing, Text Colour, so it has
  // the word in its name; Palette comes second.
  colour: "Lucide's Text Colour (renamed from Baseline) now comes first",
  color: "Lucide's Text Colour (renamed from Baseline) now comes first",
};

test("the fixture covers every query", () => {
  assert.equal(Object.keys(NOW).length, 112);
  assert.deepEqual(Object.keys(NOW).sort(), Object.keys(BEFORE).sort());
});

test("no query finds its icon lower than 0.4.2 did, in either picker", () => {
  const worse = [];
  for (const [query, now] of Object.entries(NOW)) {
    const before = BEFORE[query];
    assert.equal(now.id, before.id, query);
    for (const picker of ["folder", "tab"]) {
      if (!before[picker]) continue;
      const slack = query in EXCEPTIONS ? 1 : 0;
      if (!now[picker] || now[picker] > before[picker] + slack) {
        worse.push(`${query} (${picker}): ${before[picker]} -> ${now[picker]}`);
      }
    }
  }
  assert.deepEqual(worse, []);
});

test("the review's queries: celebration, love, cash, sterling, telly", () => {
  assert.equal(NOW.celebration.tab, 1, "Party Popper first, as when it was called Celebration");
  assert.ok(NOW.love.tab <= BEFORE.love.tab, `love: ${NOW.love.tab}`);
  // A category alias (Finance: "money") is no synonym source: "cash" finds
  // money icons, not every Finance icon.
  const cash = pickers.folderResults("cash");
  assert.ok(cash.length < 20, `${cash.length} results`);
  for (const id of ["zen:stats-chart", "lucide:chart-column", "lucide:piggy-bank"]) {
    assert.ok(!cash.includes(id), id);
  }
  // "pound" and "tv" have two meanings: the punch emoji (tagged "pound") and
  // the Tuvalu flag (tagged "tv") don't join the money and television groups.
  assert.equal(pickers.tabResults("sterling")[0], "lucide:pound-sterling");
  assert.ok(!pickers.tabResults("sterling").includes("emoji:u-1f44a"));
  assert.ok(!pickers.tabResults("telly").includes("emoji:u-1f1f9-1f1fb"));
  assert.equal(pickers.tabResults("telly")[0], "lucide:tv");
});

test("synonym-only matches come after every direct match, in their own groups", () => {
  pickers.tab.setQuery("love");
  const groups = pickers.tab.snapshot().groups;
  // (Groups of bare prefix or part-word matches can follow them.)
  const firstSynonym = groups.findIndex((group) => group.synonyms);
  const heart = groups.findIndex((group) => group.records.some((record) => record.id === "zen:heart"));
  assert.ok(firstSynonym > 0 && heart < firstSynonym, `${heart} < ${firstSynonym}`);
  assert.ok(groups.slice(0, firstSynonym).every((group) => !group.synonyms));
  const smileys = groups.filter((group) => group.category === "Smileys & Emotion");
  assert.deepEqual(
    smileys.map((group) => group.categoryName),
    ["Smileys & Emotion", "Smileys & Emotion: Other Names"],
  );
  // A synonym match still comes before a bare prefix: "bin" lists the bins
  // before Binary.
  const bin = pickers.folderResults("bin");
  assert.ok(bin.indexOf("zen:trash") < bin.indexOf("lucide:binary"));
});

test("trash: both Trash icons come before Shredder", () => {
  const trash = pickers.folderResults("trash");
  assert.deepEqual(trash.slice(0, 2), ["zen:trash", "lucide:trash"]);
  assert.ok(trash.indexOf("lucide:shredder") > trash.indexOf("lucide:trash-2"));
});

test("Milestone is named for its drawing and still found by its old name", () => {
  assert.equal(pickers.folderResults("right arrow signpost")[0], "lucide:milestone");
  assert.equal(pickers.folderResults("milestone")[0], "lucide:milestone");
});
