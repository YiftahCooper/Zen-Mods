/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

import assert from "node:assert/strict";
import test from "node:test";

import { readFile } from "node:fs/promises";

import { ZEN_BUILT_IN_ICONS } from "../../src/zen/common/emojis/ZenBuiltInIcons.mjs";
import { LUCIDE_ICONS } from "../../src/zen/common/emojis/ZenLucideIcons.mjs";
import {
  buildLucideCatalog,
  categoryForLucideIcon,
  lucideDisplayName,
  titleCaseName,
  transformLucideSvg,
} from "../../scripts/generate_zen_icon_catalog.mjs";

const zenPhone = {
  id: "zen:call",
  name: "Phone Call",
  aliases: ["phone"],
  lucideEquivalentIds: ["phone"],
};
const sourceFor = (id) => `lucide/${id}.svg`;

test("a Lucide icon is hidden only when a Zen record lists it", () => {
  const records = buildLucideCatalog({
    tags: {
      phone: ["telephone", "call"],
      dog: ["animal", "pet"],
    },
    zenIcons: [zenPhone],
    sourceFor,
  });

  assert.deepEqual(
    records.map((record) => record.id),
    ["lucide:dog"],
  );
  assert.deepEqual(records[0].categories, ["Animals"]);
});

test("a Lucide icon named like a Zen icon is shown: it is the line-style version", () => {
  const records = buildLucideCatalog({
    tags: { phone: ["telephone"] },
    zenIcons: [{ ...zenPhone, lucideEquivalentIds: [] }],
    sourceFor,
  });
  assert.deepEqual(records.map((record) => [record.id, record.name]), [
    ["lucide:phone", "Phone"],
  ]);
});

test("only Lucide's code and rss stay hidden; the other 90 are back", async () => {
  const tags = JSON.parse(
    await readFile(
      new URL("../../node_modules/lucide-static/tags.json", import.meta.url),
      "utf8",
    ),
  );
  const hidden = Object.keys(tags)
    .filter((id) => !LUCIDE_ICONS.some((record) => record.id === `lucide:${id}`))
    .sort();
  assert.deepEqual(hidden, ["code", "rss"]);
  assert.equal(LUCIDE_ICONS.length, Object.keys(tags).length - 2);
  assert.deepEqual(
    ZEN_BUILT_IN_ICONS.filter((record) => record.lucideEquivalentIds?.length)
      .map((record) => [record.id, record.lucideEquivalentIds]),
    [["zen:code", ["code"]], ["zen:logo-rss", ["rss"]]],
  );
  for (const id of ["heart", "star", "globe", "earth", "bolt", "zap", "music", "brush"]) {
    assert.ok(LUCIDE_ICONS.some((record) => record.id === `lucide:${id}`), id);
  }
});

test("generated Zen and Lucide providers contain no canonical duplicates", () => {
  const lucideIds = new Set(LUCIDE_ICONS.map((record) => record.id));
  for (const zenIcon of ZEN_BUILT_IN_ICONS) {
    for (const equivalent of zenIcon.lucideEquivalentIds ?? []) {
      assert.ok(
        !lucideIds.has(`lucide:${equivalent}`),
        `${zenIcon.id} remains canonical over lucide:${equivalent}`,
      );
    }
  }
  const combinedIds = [
    ...ZEN_BUILT_IN_ICONS.map((record) => record.id),
    ...LUCIDE_ICONS.map((record) => record.id),
  ];
  assert.equal(new Set(combinedIds).size, combinedIds.length);
});

test("overrides rename an icon, change its search words and keep the old name as an alias", () => {
  const [record] = buildLucideCatalog({
    tags: { "repeat-2": ["arrows", "loop", "retweet"] },
    zenIcons: [],
    sourceFor,
    overrides: {
      "repeat-2": { name: "Repost Arrows", addTags: ["reshare"], removeTags: ["loop"] },
    },
  });
  assert.equal(record.name, "Repost Arrows");
  assert.deepEqual(record.aliases, ["repeat 2"]);
  assert.deepEqual(record.tags, ["arrows", "retweet", "reshare"]);
  assert.equal(record.id, "lucide:repeat-2");
});

test("a change of capitals only is not kept as an alias", () => {
  const [record] = buildLucideCatalog({
    tags: { cpu: ["processor"] },
    zenIcons: [],
    sourceFor,
    overrides: { cpu: { name: "CPU" } },
  });
  assert.equal(record.name, "CPU");
  assert.deepEqual(record.aliases, []);
});

test("overrides are checked: unknown icons, stale words, Title Case and repeated names", () => {
  const build = (tags, overrides) =>
    buildLucideCatalog({ tags, zenIcons: [], sourceFor, overrides });
  assert.throws(() => build({ dog: [] }, { cat: { name: "Cat" } }), /unknown icons: cat/);
  assert.throws(() => build({ dog: [] }, { dog: { removeTags: ["pet"] } }), /no Lucide search word "pet"/);
  assert.throws(() => build({ dog: [] }, { dog: { name: "Dog With Bone" } }), /not in Title Case/);
  assert.throws(
    () => build({ dog: [], "dog-2": [] }, { "dog-2": { name: "Dog" } }),
    /"Dog" is also the name of dog/,
  );
  // Removing a word matches it however Lucide spells it.
  assert.deepEqual(
    build({ "file-scan": ["qr-code", "scan"] }, { "file-scan": { removeTags: ["qr code"] } })[0].tags,
    ["scan"],
  );
});

test("one Title Case rule: small words lower case unless first or last, acronyms kept", () => {
  assert.equal(titleCaseName("Book With Bookmark"), "Book with Bookmark");
  assert.equal(titleCaseName("circle with inner slash"), "Circle with Inner Slash");
  assert.equal(titleCaseName("log in"), "Log In");
  assert.equal(titleCaseName("Picture-In-Picture"), "Picture-in-Picture");
  assert.equal(titleCaseName("the CCTV of the Wi-Fi"), "The CCTV of the Wi-Fi");
  assert.equal(lucideDisplayName("arrow-down-to-line"), "Arrow Down to Line");
  assert.equal(lucideDisplayName("table-of-contents"), "Table of Contents");
  assert.equal(lucideDisplayName("zoom-in"), "Zoom In");
});

test("rejects one Lucide identifier claimed by multiple Zen records", () => {
  assert.throws(
    () =>
      buildLucideCatalog({
        tags: { phone: ["telephone"] },
        zenIcons: [zenPhone, { ...zenPhone, id: "zen:second-phone" }],
        sourceFor,
      }),
    /claimed by multiple Zen icons.*phone/i,
  );
});

test("maps useful Lucide concepts into stable semantic categories", () => {
  assert.equal(categoryForLucideIcon("dog", ["animal", "pet"]), "Animals");
  assert.equal(categoryForLucideIcon("flag", ["country", "nation"]), "Flags");
  assert.equal(
    categoryForLucideIcon("cloud-rain", ["weather", "rain"]),
    "Weather",
  );
  assert.equal(categoryForLucideIcon("braces", ["code"]), "Development");
  assert.equal(categoryForLucideIcon("unclassified", []), "Other");
});

test("converts Lucide color hooks for Firefox privileged UI", () => {
  const source = '<svg stroke="currentColor" fill="currentColor"></svg>';
  const transformed = transformLucideSvg(source);
  assert.ok(
    transformed.startsWith(
      "<!--\n   - This Source Code Form is subject to the terms of the Mozilla Public",
    ),
  );
  assert.ok(
    transformed.endsWith(
      '<svg stroke="context-stroke" fill="context-fill"></svg>',
    ),
  );
});
