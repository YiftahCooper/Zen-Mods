/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

// Zen Icons 0.4.3: icon names from the December 2026 audit of every icon, the
// restored Lucide icons, and search words (data/lucide-overrides.json).

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { ZEN_BUILT_IN_ICONS } from "../../src/zen/common/emojis/ZenBuiltInIcons.mjs";
import { IONICON_ICONS } from "../../src/zen/common/emojis/ZenIoniconsIcons.mjs";
import { LUCIDE_ICONS } from "../../src/zen/common/emojis/ZenLucideIcons.mjs";
import {
  normalizeSearchText,
  searchIconRecords,
} from "../../src/zen/common/emojis/ZenIconRegistry.mjs";
import {
  lucideDisplayName,
  titleCaseName,
} from "../../scripts/generate_zen_icon_catalog.mjs";

const ZEN_SET = [...ZEN_BUILT_IN_ICONS, ...IONICON_ICONS];
const ALL = [...ZEN_SET, ...LUCIDE_ICONS];
const { icons: OVERRIDES } = JSON.parse(
  await readFile(new URL("../../data/lucide-overrides.json", import.meta.url), "utf8"),
);
const top = (query, count = 1) => searchIconRecords(ALL, query).slice(0, count).map((r) => r.id);

test("the generated Lucide catalogue matches data/lucide-overrides.json", async () => {
  const script = fileURLToPath(new URL("../../scripts/generate_zen_icon_catalog.mjs", import.meta.url));
  const { stdout } = await promisify(execFile)(process.execPath, [script, "--check"]);
  assert.match(stdout, /Lucide catalog is current \(1774 icons\)/);
});

test("every icon name follows the one Title Case rule", () => {
  const wrong = ALL.filter((record) => record.name !== titleCaseName(record.name))
    .map((record) => `${record.id}: ${record.name}`);
  assert.deepEqual(wrong, []);
});

test("no two icons in a set share a name", () => {
  for (const [set, records] of [["Zen Icons", ZEN_SET], ["Lucide", LUCIDE_ICONS]]) {
    const seen = new Map();
    for (const record of records) {
      assert.ok(!seen.has(record.name), `${set}: ${record.id} and ${seen.get(record.name)} are both "${record.name}"`);
      seen.set(record.name, record.id);
    }
  }
});

test("a renamed Lucide icon keeps Lucide's name, and so the words of its id", () => {
  let renamed = 0;
  for (const record of LUCIDE_ICONS) {
    const id = record.id.slice("lucide:".length);
    const lucideName = lucideDisplayName(id);
    if (normalizeSearchText(record.name) === normalizeSearchText(lucideName)) continue;
    renamed++;
    assert.ok(record.aliases.includes(normalizeSearchText(lucideName)), record.id);
    assert.ok(searchIconRecords(ALL, lucideName).includes(record), `${record.id} is found by "${lucideName}"`);
  }
  assert.ok(renamed > 200, `${renamed} renamed`);
  for (const id of Object.keys(OVERRIDES)) {
    assert.ok(LUCIDE_ICONS.some((record) => record.id === `lucide:${id}`), id);
  }
});

test("the old names and Lucide's words still find the icon (coordinator's examples)", () => {
  for (const [query, id] of [
    ["nut", "lucide:nut"],
    ["slice", "lucide:slice"],
    ["repeat 2", "lucide:repeat-2"],
    ["zap", "lucide:zap"],
    ["bolt", "lucide:bolt"],
    ["memory stick", "lucide:memory-stick"],
    ["build tools", "zen:build"],
    ["nuclear", "zen:nuclear"],
    ["statistics chart", "zen:stats-chart"],
    ["musical note", "zen:musical-note"],
  ]) {
    assert.ok(top(query, 3).includes(id), `${query}: ${top(query, 3)}`);
  }
  assert.ok(top("repeat", 4).includes("lucide:repeat-2"));
});

test("everyday searches: the filled Zen icon first, then its line-style Lucide version", () => {
  assert.deepEqual(top("heart", 2), ["zen:heart", "lucide:heart"]);
  assert.deepEqual(top("star", 2), ["zen:star-1", "lucide:star"]);
  assert.deepEqual(top("lightning", 1), ["zen:lightning"]);
  assert.ok(top("lightning", 4).includes("lucide:zap"));
  assert.deepEqual(top("globe", 1), ["lucide:globe"]);
  assert.deepEqual(top("earth", 1), ["lucide:earth"]);
  assert.ok(!top("globe", 6).includes("zen:globe"), "Zen's globe file draws albums");
  assert.deepEqual(top("wifi", 1), ["lucide:wifi"]);
  assert.deepEqual(top("wi-fi", 1), ["lucide:wifi"]);
  assert.deepEqual(top("music", 2), ["zen:music", "lucide:music"]);
  assert.deepEqual(top("calendar", 2), ["zen:calendar", "lucide:calendar"]);
  assert.deepEqual(top("code", 1), ["zen:code"]);
  assert.deepEqual(top("rss"), ["zen:logo-rss"]);
});

test("British and American spellings find the same icons", () => {
  for (const [british, american] of [["colour", "color"], ["favourite", "favorite"], ["centre", "center"], ["grey", "gray"]]) {
    assert.deepEqual(top(british, 10), top(american, 10), british);
  }
  assert.deepEqual(top("favourite", 2), ["zen:heart", "zen:star-1"]);
  assert.ok(top("colour", 3).includes("zen:palette"));
});

test("spot checks from each audit slice", () => {
  for (const [query, id] of [
    // Zen and Ionicons
    ["wrench", "zen:build"], ["dumbbell", "zen:weight"], ["graduation cap", "zen:school"],
    ["party popper", "zen:tada"], ["dollar", "zen:logo-usd"], ["aeroplane", "zen:airplane"],
    ["extension", "zen:extension-puzzle"], ["server", "zen:server"],
    // Lucide A-B
    ["hex nut", "lucide:bolt"], ["luggage cart", "lucide:baggage-claim"], ["dictionary", "lucide:book-a"],
    ["power cable", "lucide:cable"], ["airplay", "lucide:airplay"],
    // C-F
    ["backspace", "lucide:delete"], ["no parking", "lucide:circle-parking-off"], ["campfire", "lucide:flame-kindling"],
    ["cpu", "lucide:cpu"], ["dna", "lucide:dna"], ["4 o'clock", "lucide:clock-4"],
    // G-M
    ["ram", "lucide:memory-stick"], ["hop", "lucide:hop"], ["dpad", "lucide:gamepad-directional"],
    ["milestone", "lucide:milestone"],
    // N-S
    ["acorn", "lucide:nut"], ["craft knife", "lucide:slice"], ["spiral shell", "lucide:shell"],
    ["qr code", "lucide:qr-code"], ["eyedropper", "lucide:pipette"], ["repost", "lucide:repeat-2"],
    // S-Z
    ["torus", "lucide:torus"], ["tv", "lucide:tv"], ["usb", "lucide:usb"],
    ["calendar check in corner", "lucide:calendar-check-2"], ["music note with flag", "lucide:music-2"],
  ]) {
    assert.deepEqual(top(query), [id], query);
  }
});

test("every Zen icon renamed since 0.4.2 keeps its 0.4.2 name as a former name, found first", () => {
  const NAMES_IN_0_4_2 = {
    "zen:build": "Build tools", "zen:extension-puzzle": "Extension", "zen:grid-2x2": "2 by 2 grid",
    "zen:grid-3x3": "3 by 3 grid", "zen:logo-usd": "US dollar", "zen:music": "Music",
    "zen:nuclear": "Nuclear", "zen:school": "School", "zen:squares": "Squares",
    "zen:stats-chart": "Statistics chart", "zen:tada": "Celebration", "zen:video": "Video",
    "zen:weight": "Weight", "zen:musical-note": "Musical note",
  };
  for (const record of ZEN_SET) {
    const old = NAMES_IN_0_4_2[record.id];
    if (!old) continue;
    assert.ok(record.formerNames?.includes(normalizeSearchText(old)), record.id);
    assert.equal(top(old)[0], record.id, `"${old}" finds ${record.id} first`);
  }
  assert.equal(ZEN_SET.filter((record) => NAMES_IN_0_4_2[record.id]).length, 14);
});
