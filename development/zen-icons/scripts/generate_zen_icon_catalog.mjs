/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { constants as fsConstants } from "node:fs";
import {
  access,
  mkdir,
  readFile,
  readdir,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { ZEN_BUILT_IN_ICONS } from "../src/zen/common/emojis/ZenBuiltInIcons.mjs";
import {
  createIconRecord,
  normalizeSearchText,
} from "../src/zen/common/emojis/ZenIconRegistry.mjs";

const PROJECT_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const LUCIDE_PACKAGE_ROOT = path.join(
  PROJECT_ROOT,
  "node_modules",
  "lucide-static",
);
const OUTPUT_ASSET_DIRECTORY = path.join(
  PROJECT_ROOT,
  "src",
  "browser",
  "themes",
  "shared",
  "zen-icons",
  "common",
  "lucide",
);
const OVERRIDES = path.join(PROJECT_ROOT, "data", "lucide-overrides.json");
const LUCIDE_LICENSE = path.join(LUCIDE_PACKAGE_ROOT, "LICENSE");
const OUTPUT_LICENSE = path.join(OUTPUT_ASSET_DIRECTORY, "LICENSE.md");
const LEGACY_OUTPUT_LICENSE = path.join(OUTPUT_ASSET_DIRECTORY, "LICENSE");
const OUTPUT_CATALOG = path.join(
  PROJECT_ROOT,
  "src",
  "zen",
  "common",
  "emojis",
  "ZenLucideIcons.mjs",
);
const OUTPUT_JAR_INCLUDE = path.join(
  PROJECT_ROOT,
  "src",
  "browser",
  "themes",
  "shared",
  "zen-icons",
  "lucide.inc.mn",
);

const CATEGORY_RULES = [
  ["Accessibility", ["accessibility", "wheelchair", "disability", "braille"]],
  [
    "Animals",
    [
      "animal",
      "bird",
      "cat",
      "dog",
      "fish",
      "paw",
      "rabbit",
      "snail",
      "turtle",
      "worm",
    ],
  ],
  ["Flags", ["flag", "country", "nation"]],
  [
    "Sports",
    [
      "sport",
      "fitness",
      "exercise",
      "dumbbell",
      "medal",
      "trophy",
      "volleyball",
    ],
  ],
  [
    "Weather",
    ["weather", "cloud", "rain", "snow", "storm", "sun", "wind", "umbrella"],
  ],
  [
    "Food & Drink",
    [
      "food",
      "drink",
      "beverage",
      "coffee",
      "restaurant",
      "utensil",
      "fruit",
      "vegetable",
    ],
  ],
  [
    "Travel",
    [
      "travel",
      "hotel",
      "luggage",
      "passport",
      "map",
      "location",
      "navigation",
      "compass",
    ],
  ],
  [
    "Transportation",
    ["transport", "vehicle", "car", "bus", "train", "plane", "ship", "bike"],
  ],
  [
    "Finance",
    [
      "finance",
      "money",
      "currency",
      "bank",
      "payment",
      "wallet",
      "credit card",
      "chart",
    ],
  ],
  [
    "Medical",
    ["medical", "health", "hospital", "medicine", "stethoscope", "pill"],
  ],
  [
    "Science",
    ["science", "laboratory", "chemistry", "atom", "microscope", "telescope"],
  ],
  [
    "Development",
    [
      "development",
      "developer",
      "programming",
      "code",
      "terminal",
      "bug",
      "database",
      "git",
    ],
  ],
  [
    "Communication",
    ["communication", "message", "chat", "phone", "mail", "email", "megaphone"],
  ],
  [
    "Media",
    ["multimedia", "audio", "video", "music", "movie", "play", "volume"],
  ],
  ["Photography", ["photography", "camera", "photo", "image", "aperture"]],
  ["Design", ["design", "paint", "palette", "brush", "pen", "pencil", "color"]],
  ["Files", ["file", "folder", "archive", "document", "clipboard", "save", "trash"]],
  ["Security", ["security", "lock", "key", "password", "shield", "privacy"]],
  ["Shopping", ["shopping", "store", "cart", "basket", "package", "barcode"]],
  ["People", ["people", "person", "user", "users", "contact", "baby"]],
  ["Home", ["home", "house", "furniture", "bed", "bath", "lamp"]],
  ["Buildings", ["building", "factory", "warehouse", "school", "church"]],
  [
    "Nature",
    ["nature", "tree", "leaf", "flower", "plant", "mountain", "water"],
  ],
  [
    "Connectivity",
    ["connectivity", "wifi", "bluetooth", "network", "antenna", "radio"],
  ],
  [
    "Devices",
    ["device", "computer", "laptop", "monitor", "smartphone", "printer"],
  ],
  ["Notifications", ["notification", "alert", "bell", "alarm", "warning"]],
  ["Time", ["time", "clock", "calendar", "timer", "history", "watch"]],
  ["Layout", ["layout", "grid", "panel", "columns", "rows", "sidebar"]],
  ["Text", ["text", "font", "typography", "formatting", "letter"]],
  ["Math", ["math", "calculator", "sigma", "percent", "divide", "equal"]],
  ["Tools", ["tool", "hammer", "wrench", "screwdriver", "settings", "cog"]],
  ["Shapes", ["shape", "circle", "square", "triangle", "diamond", "hexagon"]],
  ["Events", ["event", "party", "celebration", "gift", "ticket", "confetti"]],
];

function wordsFor(id, tags) {
  return new Set(
    [id, ...(tags ?? [])]
      .flatMap((value) => normalizeSearchText(value).split(" "))
      .filter(Boolean),
  );
}

export function categoryForLucideIcon(id, tags) {
  const normalizedHaystack = normalizeSearchText(
    [id, ...(tags ?? [])].join(" "),
  );
  const words = wordsFor(id, tags);
  for (const [category, needles] of CATEGORY_RULES) {
    if (
      needles.some((needle) => {
        const normalizedNeedle = normalizeSearchText(needle);
        return normalizedNeedle.includes(" ")
          ? normalizedHaystack.includes(normalizedNeedle)
          : words.has(normalizedNeedle);
      })
    ) {
      return category;
    }
  }
  return "Other";
}

export function transformLucideSvg(source) {
  const header = `<!--
   - This Source Code Form is subject to the terms of the Mozilla Public
   - License, v. 2.0. If a copy of the MPL was not distributed with this
   - file, You can obtain one at http://mozilla.org/MPL/2.0/.
   -->`;
  return `${header}\n${source
    .replaceAll('stroke="currentColor"', 'stroke="context-stroke"')
    .replaceAll('fill="currentColor"', 'fill="context-fill"')}`;
}

// Every icon name, in every set, follows one Title Case rule: each word
// capitalised, except a/an/the/and/or/of/in/on/to/from/with/for/at/by when
// neither first nor last ("Book with Bookmark", "Log In"). The rest of a word
// is kept, so acronyms stay in capitals (CCTV, Wi-Fi, AirPlay). Parts of a
// hyphenated word follow the same rule ("Picture-in-Picture").
const SMALL_WORDS = new Set(
  "a an the and or of in on to from with for at by".split(" "),
);

export function titleCaseName(name) {
  const words = String(name).split(" ");
  return words
    .map((word, wordIndex) => {
      const parts = word.split("-");
      return parts
        .map((part, partIndex) => {
          const first = wordIndex === 0 && partIndex === 0;
          const last =
            wordIndex === words.length - 1 && partIndex === parts.length - 1;
          if (SMALL_WORDS.has(part.toLowerCase()) && !first && !last) {
            return part.toLowerCase();
          }
          return part ? part[0].toUpperCase() + part.slice(1) : part;
        })
        .join("-");
    })
    .join(" ");
}

// Lucide's own name for an icon, from its id: "arrow-down-to-line" is
// "Arrow Down to Line".
export function lucideDisplayName(id) {
  return titleCaseName(
    id
      .split("-")
      .map((word) => word[0].toUpperCase() + word.slice(1))
      .join(" "),
  );
}

// A Lucide icon is left out only when a Zen record lists it in
// lucideEquivalentIds (code and rss: the owner's choice, 8 Dec 2026). Every
// other Lucide icon is shown, also when Zen has a filled icon of the same
// thing: the Lucide one is its line-style version.
//
// overrides (data/lucide-overrides.json) give an icon a clearer name, add
// aliases (other names it should be found by first) and add or remove search
// words. A renamed icon keeps Lucide's name as an alias,
// so a search by the old name, or by the words of its Lucide id, still finds
// it: typed in full ("zap", "memory stick") it comes near the top.
export function buildLucideCatalog({
  tags,
  zenIcons,
  sourceFor,
  overrides = {},
}) {
  const claims = new Map();
  for (const zenIcon of zenIcons) {
    for (const lucideId of zenIcon.lucideEquivalentIds ?? []) {
      if (claims.has(lucideId)) {
        throw new Error(
          `Lucide identifier claimed by multiple Zen icons: ${lucideId}`,
        );
      }
      claims.set(lucideId, zenIcon.id);
    }
  }
  // A Lucide twin draws the same thing as a Zen icon, so it is listed in that
  // icon's category: Lucide's Heart beside Zen's Heart under Symbols. Search
  // groups results by category, so a twin in another category (often the
  // catch-all Other) would carry that category's weaker matches ahead of
  // Zen's icon (0.4.4).
  const twinCategories = new Map();
  for (const zenIcon of zenIcons) {
    for (const twin of zenIcon.lucideTwins ?? []) {
      if (zenIcon.categories?.[0]) twinCategories.set(twin, zenIcon.categories[0]);
    }
  }
  const unknown = Object.keys(overrides).filter((id) => !(id in tags));
  if (unknown.length) {
    throw new Error(`Lucide overrides for unknown icons: ${unknown.join(", ")}`);
  }

  const output = [];
  const problems = [];
  const names = new Map();
  for (const id of Object.keys(tags).sort()) {
    if (claims.has(id)) {
      continue;
    }
    const override = overrides[id] ?? {};
    const lucideName = lucideDisplayName(id);
    const name = override.name ?? lucideName;
    if (name !== titleCaseName(name)) {
      problems.push(`${id}: "${name}" is not in Title Case`);
    }
    const lucideTags = tags[id] ?? [];
    const present = new Set(lucideTags.map(normalizeSearchText));
    const removed = new Set(
      (override.removeTags ?? []).map(normalizeSearchText),
    );
    for (const tag of removed) {
      if (!present.has(tag)) {
        problems.push(`${id}: no Lucide search word "${tag}" to remove`);
      }
    }
    const renamed = normalizeSearchText(name) !== normalizeSearchText(lucideName);
    const iconTags = [
      ...lucideTags.filter((tag) => !removed.has(normalizeSearchText(tag))),
      ...(override.addTags ?? []),
    ];
    if (names.has(name)) {
      problems.push(`${id}: "${name}" is also the name of ${names.get(name)}`);
    }
    names.set(name, id);
    output.push(
      createIconRecord({
        id,
        provider: "lucide",
        name,
        aliases: [...(renamed ? [lucideName] : []), ...(override.addAliases ?? [])],
        // Lucide's own name, which 0.4.2 showed: a search for it ranks the
        // icon as if it still had that name.
        formerNames: renamed ? [lucideName] : [],
        tags: iconTags,
        // A twin's Zen icon's category; otherwise from Lucide's own words, so
        // renaming an icon doesn't move it.
        categories: [twinCategories.get(id) ?? categoryForLucideIcon(id, lucideTags)],
        source: sourceFor(id),
        kind: "svg",
        order: output.length,
      }),
    );
  }
  if (problems.length) {
    throw new Error(`Lucide catalog problems:\n${problems.join("\n")}`);
  }
  return output;
}

function serializeCatalog(records) {
  return `/* This Source Code Form is subject to the terms of the Mozilla Public\n * License, v. 2.0. If a copy of the MPL was not distributed with this\n * file, You can obtain one at http://mozilla.org/MPL/2.0/. */\n\n// Generated by scripts/generate_zen_icon_catalog.mjs from lucide-static 1.33.0\n// and data/lucide-overrides.json. Do not edit by hand.\nexport const LUCIDE_ICONS = Object.freeze(${JSON.stringify(records, null, 2)});\n`;
}

function serializeJarInclude(records) {
  const lines = records.map((record) => {
    const filename = `${record.id.slice("lucide:".length)}.svg`;
    return `*  skin/classic/browser/zen-icons/lucide/${filename}  (../shared/zen-icons/common/lucide/${filename})`;
  });
  return `# Generated by scripts/generate_zen_icon_catalog.mjs. Do not edit.\n${lines.join("\n")}\n`;
}

async function exists(filePath) {
  try {
    await access(filePath, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function loadCatalog() {
  const tags = JSON.parse(
    await readFile(path.join(LUCIDE_PACKAGE_ROOT, "tags.json"), "utf8"),
  );
  const { icons: overrides } = JSON.parse(await readFile(OVERRIDES, "utf8"));
  return buildLucideCatalog({
    tags,
    zenIcons: ZEN_BUILT_IN_ICONS,
    sourceFor: (id) => `chrome://browser/skin/zen-icons/lucide/${id}.svg`,
    overrides,
  });
}

async function verifySourceAssets(records) {
  for (const record of records) {
    const id = record.id.slice("lucide:".length);
    const sourcePath = path.join(LUCIDE_PACKAGE_ROOT, "icons", `${id}.svg`);
    if (!(await exists(sourcePath))) {
      throw new Error(`Missing Lucide source SVG: ${id}`);
    }
  }
}

async function generatedFilesMatch(records, catalogText, jarText) {
  if (
    !(await exists(OUTPUT_CATALOG)) ||
    !(await exists(OUTPUT_JAR_INCLUDE)) ||
    !(await exists(OUTPUT_LICENSE))
  ) {
    return false;
  }
  if (
    (await readFile(OUTPUT_CATALOG, "utf8")) !== catalogText ||
    (await readFile(OUTPUT_JAR_INCLUDE, "utf8")) !== jarText ||
    (await readFile(OUTPUT_LICENSE, "utf8")) !==
      (await readFile(LUCIDE_LICENSE, "utf8"))
  ) {
    return false;
  }
  const expected = new Set(
    records.map((record) => `${record.id.slice("lucide:".length)}.svg`),
  );
  const actual = new Set(
    (await readdir(OUTPUT_ASSET_DIRECTORY)).filter((name) =>
      name.endsWith(".svg"),
    ),
  );
  if (
    expected.size !== actual.size ||
    ![...expected].every((name) => actual.has(name))
  ) {
    return false;
  }
  for (const filename of expected) {
    const expectedSvg = transformLucideSvg(
      await readFile(path.join(LUCIDE_PACKAGE_ROOT, "icons", filename), "utf8"),
    );
    if (
      (await readFile(path.join(OUTPUT_ASSET_DIRECTORY, filename), "utf8")) !==
      expectedSvg
    ) {
      return false;
    }
  }
  return true;
}

async function writeGeneratedFiles(records, catalogText, jarText) {
  await mkdir(OUTPUT_ASSET_DIRECTORY, { recursive: true });
  const expected = new Set(
    records.map((record) => `${record.id.slice("lucide:".length)}.svg`),
  );
  for (const filename of await readdir(OUTPUT_ASSET_DIRECTORY)) {
    if (filename.endsWith(".svg") && !expected.has(filename)) {
      await unlink(path.join(OUTPUT_ASSET_DIRECTORY, filename));
    }
  }
  for (const filename of expected) {
    await writeFile(
      path.join(OUTPUT_ASSET_DIRECTORY, filename),
      transformLucideSvg(
        await readFile(
          path.join(LUCIDE_PACKAGE_ROOT, "icons", filename),
          "utf8",
        ),
      ),
      "utf8",
    );
  }
  await writeFile(OUTPUT_CATALOG, catalogText, "utf8");
  await writeFile(OUTPUT_JAR_INCLUDE, jarText, "utf8");
  await writeFile(OUTPUT_LICENSE, await readFile(LUCIDE_LICENSE, "utf8"));
  if (await exists(LEGACY_OUTPUT_LICENSE)) {
    await unlink(LEGACY_OUTPUT_LICENSE);
  }
}

async function main() {
  const records = await loadCatalog();
  await verifySourceAssets(records);
  const catalogText = serializeCatalog(records);
  const jarText = serializeJarInclude(records);
  if (process.argv.includes("--check")) {
    if (!(await generatedFilesMatch(records, catalogText, jarText))) {
      throw new Error("Generated Lucide catalog or assets are stale");
    }
    console.log(`Lucide catalog is current (${records.length} icons).`);
    return;
  }
  await writeGeneratedFiles(records, catalogText, jarText);
  console.log(`Generated ${records.length} Lucide icons.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
