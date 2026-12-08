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
    aliases: ["database", "storage", "data"],
    tags: ["hosting", "backend", "computer"],
  }],
  ["calendar.svg", "Events", {
    aliases: ["date", "schedule", "agenda"],
    tags: ["month", "planner", "day"],
  }],
  ["bandage.svg", "Medical", {
    aliases: ["plaster", "band aid", "first aid"],
    tags: ["injury", "health", "care"],
  }],
  ["receipt.svg", "Finance", {
    aliases: ["bill", "invoice"],
    tags: ["purchase", "expense", "shopping", "payment"],
  }],
  ["thumbs-up.svg", "Symbols", {
    name: "Thumbs up",
    aliases: ["like", "approve", "good"],
    tags: ["yes", "vote", "agree"],
  }],
  ["train.svg", "Travel", {
    aliases: ["railway", "rail", "metro", "subway"],
    tags: ["commute", "transit", "station"],
  }],
  ["cloud-outline.svg", "Weather", {
    name: "Cloud outline",
    aliases: ["cloud"],
    tags: ["sky", "online", "storage", "line"],
  }],
  ["musical-note.svg", "Entertainment", {
    name: "Musical note",
    aliases: ["note", "music", "song"],
    tags: ["audio", "listen", "single"],
  }],
];

export const IONICON_FILES = Object.freeze(ICONS.map(([filename]) => filename));

function titleFromFilename(filename) {
  const words = filename.replace(/\.svg$/, "").split("-");
  return [words[0][0].toUpperCase() + words[0].slice(1), ...words.slice(1)].join(" ");
}

export const IONICON_ICONS = Object.freeze(
  ICONS.map(([filename, category, { name, aliases = [], tags = [] }]) => {
    const id = filename.replace(/\.svg$/, "");
    return createIconRecord({
      id,
      provider: "zen",
      name: name ?? titleFromFilename(filename),
      aliases,
      // No "arc" or "ionicons" tag: searches find them by what they show, as
      // Zen's own icons (also Ionicons drawings) are found.
      tags: [category, ...id.split("-"), ...tags],
      categories: [category],
      source: `${SOURCE_ROOT}${filename}`,
      kind: "svg",
    });
  }),
);
