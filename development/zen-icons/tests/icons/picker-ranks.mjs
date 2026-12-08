/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

// The pickers as the Sine runtime builds them, for search-ranking tests. By
// default the tab, Space and folder pickers all show emoji (a folder's emoji
// becomes an image), and an emoji's tags are also its aliases, as in
// runtime.sys.mjs: "withEmoji". "iconsOnly" is the same picker with the Emojis
// set unticked in Filter (which can be saved as a default), or opened by a
// caller that asks for SVG icons only. The picker kind (tab, Space, folder)
// changes only its default choice, not the search; the folder model is kept
// to check that. Results are read in the picker's own order: category groups,
// best match first.
//
// It also records the positions as a file, to compare releases:
//   git archive 3cda58e development/zen-icons/src | tar -x -C <empty folder>
//   node tests/icons/picker-ranks.mjs <empty folder>/development/zen-icons/src \
//     > tests/icons/fixtures/ranks-0.4.2.json
// made tests/icons/fixtures/ranks-0.4.2.json from Zen Icons 0.4.2, and the same
// with --twins (the restored Lucide twins below) made fixtures/twins-0.4.2.json.

import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import vm from "node:vm";

// Discoverability (owner, 8 Dec 2026): an icon's name is only its label, and
// search must find it by any common name or term a person might type. Each
// query is a natural word for a real thing with several names, with the icon
// it should find.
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

// Queries from the Codex reviews of 0.4.3 (8 Dec 2026), with the icon each
// should find. "telly" and "cash" are in the list above too.
export const REVIEW_QUERIES = [
  ["celebration", "zen:tada"], ["love", "zen:heart"], ["cash", "zen:coins"],
  ["sterling", "lucide:pound-sterling"], ["telly", "lucide:tv"], ["trash", "lucide:trash"],
  ["right arrow signpost", "lucide:milestone"], ["milestone", "lucide:milestone"],
  // Second review: Lucide Copy, back since 0.4.3, buried Zen's own.
  ["copy", "zen:squares"],
];

// The 82 Lucide icons back since 0.4.3 that draw the same thing as a Zen icon
// (the Zen record's lucideTwins), searched by the Lucide name, with the Zen
// icon each should still find. Written out because 0.4.2 has no lucideTwins.
export const TWIN_QUERIES = [
  ["plane", "zen:airplane"], ["shopping basket", "zen:basket"], ["bed", "zen:bed"],
  ["bell", "zen:bell"], ["bookmark", "zen:bookmark"], ["book", "zen:book"],
  ["briefcase", "zen:briefcase"], ["briefcase business", "zen:briefcase"],
  ["brush", "zen:brush"], ["paintbrush", "zen:brush"], ["bug", "zen:bug"],
  ["wrench", "zen:build"], ["coffee", "zen:cafe"], ["phone", "zen:call"],
  ["phone call", "zen:call"], ["credit card", "zen:card"],
  ["message circle", "zen:chat"], ["square check", "zen:checkbox"],
  ["circle", "zen:circle"], ["cloud", "zen:cloud"], ["coins", "zen:coins"],
  ["utensils", "zen:cutlery"], ["egg", "zen:egg"], ["puzzle", "zen:extension-puzzle"],
  ["eye", "zen:eye"], ["view", "zen:eye"], ["hamburger", "zen:fast-food"],
  ["fish", "zen:fish"], ["flag", "zen:flag"], ["flame", "zen:flame"],
  ["flask conical", "zen:flask"], ["folder", "zen:folder"],
  ["gamepad", "zen:game-controller"], ["gamepad 2", "zen:game-controller"],
  ["grid 2x2", "zen:grid-2x2"], ["grid 3x3", "zen:grid-3x3"], ["heart", "zen:heart"],
  ["ice cream bowl", "zen:ice-cream"], ["image", "zen:image"], ["inbox", "zen:inbox"],
  ["key", "zen:key"], ["layers", "zen:layers"], ["leaf", "zen:leaf"],
  ["zap", "zen:lightning"], ["map pin", "zen:location"], ["lock", "zen:lock-closed"],
  ["circle dollar sign", "zen:logo-usd"], ["mail", "zen:mail"], ["map", "zen:map"],
  ["megaphone", "zen:megaphone"], ["moon", "zen:moon"], ["music", "zen:music"],
  ["music 2", "zen:music"], ["navigation", "zen:navigate"], ["radiation", "zen:nuclear"],
  ["file", "zen:page"], ["palette", "zen:palette"], ["paw print", "zen:paw"],
  ["users", "zen:people"], ["pizza", "zen:pizza"], ["gift", "zen:present"],
  ["rocket", "zen:rocket"], ["shapes", "zen:shapes"], ["shirt", "zen:shirt"],
  ["skull", "zen:skull"], ["copy", "zen:squares"], ["square", "zen:square"],
  ["star", "zen:star-1"], ["chart no axes column increasing", "zen:stats-chart"],
  ["sun", "zen:sun"], ["party popper", "zen:tada"], ["terminal", "zen:terminal"],
  ["ticket", "zen:ticket"], ["clock", "zen:time"], ["trash", "zen:trash"],
  ["trash 2", "zen:trash"], ["triangle", "zen:triangle"], ["video", "zen:video"],
  ["volume 2", "zen:volume-high"], ["wallet", "zen:wallet"],
  ["triangle alert", "zen:warning"], ["droplet", "zen:water"],
];

export async function loadPickers(srcURL = new URL("../../src/", import.meta.url)) {
  const at = (path) => new URL(path, srcURL);
  const { ZEN_BUILT_IN_ICONS } = await import(at("zen/common/emojis/ZenBuiltInIcons.mjs"));
  const { IONICON_ICONS } = await import(at("zen/common/emojis/ZenIoniconsIcons.mjs"));
  const { LUCIDE_ICONS } = await import(at("zen/common/emojis/ZenLucideIcons.mjs"));
  const { createIconRecord } = await import(at("zen/common/emojis/ZenIconRegistry.mjs"));
  const { createPickerModel } = await import(at("zen-icons-sine/picker-model.mjs"));
  const context = {};
  vm.runInNewContext(await readFile(at("zen/common/emojis/ZenEmojisData.min.mjs"), "utf8"), context);
  const emoji = context.ZenEmojisData.map((entry) =>
    createIconRecord({
      id: `u-${[...entry.emoji].map((character) => character.codePointAt(0).toString(16)).join("-")}`,
      provider: "emoji",
      name: entry.name || entry.tags.at(-1) || entry.emoji,
      aliases: entry.tags,
      tags: entry.tags,
      categories: [entry.category || "Other"],
      source: entry.emoji,
      kind: "emoji",
      order: entry.order,
    }),
  );
  const icons = [...ZEN_BUILT_IN_ICONS, ...IONICON_ICONS, ...LUCIDE_ICONS];
  const iconsOnly = createPickerModel([...emoji, ...icons], { onlyIcons: true });
  const tab = createPickerModel([...emoji, ...icons], { defaultKind: "tab" });
  const folder = createPickerModel([...emoji, ...icons], { defaultKind: "folder" });
  const results = (model, query) => {
    model.setQuery(query);
    return model.snapshot().groups.flatMap((group) => group.records.map((record) => record.id));
  };
  return {
    emoji,
    icons,
    iconsOnly,
    tab,
    iconsOnlyResults: (query) => results(iconsOnly, query),
    withEmojiResults: (query) => results(tab, query),
    folderWithEmojiResults: (query) => results(folder, query),
  };
}

// Where each query's icon comes in each picker (1 = first; null = not found),
// with the first three results.
export function ranksFor(pickers, queries) {
  const ranks = {};
  for (const [query, id] of queries) {
    const iconsOnly = pickers.iconsOnlyResults(query);
    const withEmoji = pickers.withEmojiResults(query);
    ranks[query] = {
      id,
      iconsOnly: iconsOnly.indexOf(id) + 1 || null,
      withEmoji: withEmoji.indexOf(id) + 1 || null,
      iconsOnlyFirst: iconsOnly.slice(0, 3),
      withEmojiFirst: withEmoji.slice(0, 3),
    };
  }
  return ranks;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const src = pathToFileURL(`${process.argv[2].replace(/\/$/, "")}/`);
  const queries = process.argv.includes("--twins")
    ? TWIN_QUERIES
    : [...DISCOVERABILITY_QUERIES, ...REVIEW_QUERIES];
  const ranks = ranksFor(await loadPickers(src), queries);
  console.log(JSON.stringify(ranks, null, 1));
}
