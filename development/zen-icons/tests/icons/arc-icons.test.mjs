/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

// Zen Icons 0.4.2: the Arc icons Zen lacks (Ionicons) and the Zen files whose
// names don't match their drawings.

import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { ZEN_BUILT_IN_ICONS } from "../../src/zen/common/emojis/ZenBuiltInIcons.mjs";
import {
  IONICON_FILES,
  IONICON_ICONS,
} from "../../src/zen/common/emojis/ZenIoniconsIcons.mjs";
import { searchIconRecords } from "../../src/zen/common/emojis/ZenIconRegistry.mjs";
import { isRecolorableFolderIconSource } from "../../src/zen-icons-sine/folder-presentation.mjs";
import { paintLikeZen } from "../../scripts/import_ionicons.mjs";

const ASSETS = fileURLToPath(
  new URL("../../src/browser/themes/shared/zen-icons/common/ionicons/", import.meta.url),
);
const ADDED = ["server", "calendar", "bandage", "receipt", "thumbs-up", "train",
  "cloud-outline", "musical-note"];

test("the added Arc icons join the Zen Icons group without clashing with Zen's own", () => {
  assert.deepEqual(IONICON_ICONS.map((r) => r.id), ADDED.map((id) => `zen:${id}`));
  const zenIds = new Set(ZEN_BUILT_IN_ICONS.map((r) => r.id));
  for (const record of IONICON_ICONS) {
    assert.equal(record.provider, "zen");
    assert.ok(!zenIds.has(record.id), `${record.id} is not one of Zen's ids`);
    assert.equal(record.source, `chrome://sine/content/zen-icons-local/ionicons/${record.id.slice(4)}.svg`);
    assert.ok(record.categories.length === 1 && record.tags.length > 2, record.id);
    assert.ok(isRecolorableFolderIconSource(record.source), `${record.id} takes the folder colour`);
    // Nothing here hides a Lucide icon: the owner wants both styles shown.
    assert.equal(record.lucideEquivalentIds, undefined);
  }
});

test("Zen already has Arc's bulb, albums, star and medical, so they are not added again", () => {
  for (const id of ["bulb", "albums", "star", "medical"]) {
    assert.ok(!IONICON_FILES.includes(`${id}.svg`), id);
  }
});

test("each shipped file is the Ionicons drawing painted with context-fill, like Zen's", async () => {
  const files = (await readdir(ASSETS)).filter((n) => n.endsWith(".svg")).sort();
  assert.deepEqual(files, [...IONICON_FILES].sort());
  for (const file of files) {
    const svg = await readFile(ASSETS + file, "utf8");
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" fill="context-fill" fill-opacity="context-fill-opacity" viewBox="0 0 512 512">/);
    assert.doesNotMatch(svg, /style=|#000|class=|<script|href=/i, file);
  }
  const outline = await readFile(ASSETS + "cloud-outline.svg", "utf8");
  // Tab and Space images forward only the fill, so the stroke uses it too.
  assert.match(outline, /stroke="context-fill"/);
  const license = await readFile(ASSETS + "LICENSE.md", "utf8");
  assert.match(license, /Copyright \(c\) 2015-present Ionic/);
  assert.match(license, /Permission is hereby granted/);
});

test("the import keeps the path data and only changes the paint", () => {
  const source = '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><path d="M1,2Z" style="fill:none"/><path d="M3,4Z"/></svg>';
  assert.equal(
    paintLikeZen(source),
    '<svg xmlns="http://www.w3.org/2000/svg" fill="context-fill" fill-opacity="context-fill-opacity" viewBox="0 0 512 512"><path d="M1,2Z" fill="none"/><path d="M3,4Z"/></svg>\n',
  );
  assert.throws(() => paintLikeZen('<svg><path style="fill:red"/></svg>'), /Unexpected styling/);
});

test("Zen's misnamed files are named for their drawings and keep their ids", () => {
  const byId = new Map(ZEN_BUILT_IN_ICONS.map((r) => [r.id, r]));
  assert.equal(byId.get("zen:star-1").name, "Star");
  assert.equal(byId.get("zen:star").name, "Asterisk");
  assert.equal(byId.get("zen:globe-1").name, "Light Bulb");
  assert.equal(byId.get("zen:globe").name, "Albums");
  for (const id of ["zen:star", "zen:globe-1", "zen:globe"]) {
    const record = byId.get(id);
    assert.ok(!record.tags.includes("globe") && !record.tags.includes("1"), `${id} has no file-name tags`);
    assert.ok(!record.aliases.includes("world") && !record.aliases.includes("favorite"), id);
  }
  const top = (query) => searchIconRecords([...ZEN_BUILT_IN_ICONS, ...IONICON_ICONS], query)[0]?.id;
  assert.equal(top("star"), "zen:star-1");
  assert.equal(top("asterisk"), "zen:star");
  assert.equal(top("medical"), "zen:star");
  assert.equal(top("light bulb"), "zen:globe-1");
  assert.equal(top("albums"), "zen:globe");
  assert.equal(top("thumbs up"), "zen:thumbs-up");
  assert.equal(top("cloud outline"), "zen:cloud-outline");
});

test("the added icons are found by what they show, not by where they come from", () => {
  for (const record of IONICON_ICONS) {
    for (const word of ["arc", "ionicons"]) {
      assert.ok(!record.tags.includes(word) && !record.aliases.includes(word), `${record.id} has no "${word}" tag`);
    }
  }
  const all = [...ZEN_BUILT_IN_ICONS, ...IONICON_ICONS];
  assert.deepEqual(searchIconRecords(all, "ionicons").map((r) => r.id), [], '"ionicons" finds nothing');
  assert.ok(!searchIconRecords(all, "arc").some((r) => IONICON_ICONS.includes(r)), '"arc" finds none of the added icons');
  for (const [query, id] of [["server", "server"], ["calendar", "calendar"], ["bandage", "bandage"], ["receipt", "receipt"],
    ["thumbs up", "thumbs-up"], ["train", "train"], ["cloud outline", "cloud-outline"], ["musical note", "musical-note"],
    ["music note", "musical-note"]]) {
    assert.ok(searchIconRecords(all, query).slice(0, 3).some((r) => r.id === `zen:${id}`), query);
  }
});
