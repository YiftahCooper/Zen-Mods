/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Arc's Space icons are Ionicons drawings, and so are Zen's own selectable
// icons. These are the Arc icons Zen does not ship (compared with all 87 of
// Zen 1.25.1b's selectable icons by eye and by measured overlap:
// scripts/icon_compare_sheets.py), plus two the owner asked for although Zen
// has something close: an outline cloud (Zen has only the filled one) and a
// single musical note (Zen's music icon is a double note). Zen already has
// Arc's star, medical, bulb and albums, under the file names star-1, star,
// globe-1 and globe. Its coins icon looks like server but is another drawing.
// They join the "Zen Icons" group and paint like Zen's own icons (context-fill),
// so they take the tab's, folder's or Space's colour. The files are made by
// scripts/import_ionicons.mjs from a pinned Ionicons release (MIT; notice in
// the ionicons folder) and served from the mod's own folder.

import { createIconRecord } from "./ZenIconRegistry.mjs";

const SOURCE_ROOT = "chrome://sine/content/zen-icons-local/ionicons/";

const ICONS = [
  ["server.svg", "Development", {
    aliases: ["database"],
    tags: ["hosting", "backend", "computer", "SQL", "storage", "data"],
  }],
  ["calendar.svg", "Events", {
    aliases: ["date", "schedule", "agenda"],
    tags: ["month", "planner", "day", "appointment"],
  }],
  ["bandage.svg", "Medical", {
    aliases: ["plaster", "band aid", "first aid", "bandaid"],
    tags: ["injury", "health", "care"],
  }],
  ["receipt.svg", "Finance", {
    tags: ["purchase", "expense", "shopping", "payment", "bill", "invoice"],
  }],
  ["thumbs-up.svg", "Symbols", {
    aliases: ["like", "approve"],
    tags: ["yes", "vote", "agree", "upvote", "good"],
  }],
  ["train.svg", "Travel", {
    aliases: ["railway", "rail", "metro", "subway"],
    tags: ["commute", "transit", "station", "locomotive"],
  }],
  ["cloud-outline.svg", "Weather", {
    aliases: ["cloud"],
    tags: ["sky", "online", "storage", "overcast"],
  }],
  ["musical-note.svg", "Entertainment", {
    name: "Music Note",
    tags: ["audio", "listen", "single", "music", "eighth note", "quaver", "song"],
    formerNames: ["Musical Note"],
  }],
];

export const IONICON_FILES = Object.freeze(ICONS.map(([filename]) => filename));

function titleFromFilename(filename) {
  return filename
    .replace(/\.svg$/, "")
    .split("-")
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(" ");
}

export const IONICON_ICONS = Object.freeze(
  ICONS.map(([filename, category, { name, aliases = [], tags = [], formerNames = [] }]) => {
    const id = filename.replace(/\.svg$/, "");
    return createIconRecord({
      id,
      provider: "zen",
      name: name ?? titleFromFilename(filename),
      // A former name stays an alias, so a search by it still finds the icon.
      aliases: [...aliases, ...formerNames],
      formerNames,
      // No "arc" or "ionicons" tag: searches find them by what they show, as
      // Zen's own icons (also Ionicons drawings) are found.
      tags: [category, ...id.split("-"), ...tags],
      categories: [category],
      source: `${SOURCE_ROOT}${filename}`,
      kind: "svg",
    });
  }),
);
