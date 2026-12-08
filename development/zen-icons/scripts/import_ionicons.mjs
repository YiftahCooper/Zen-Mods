/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Fetches the Ionicons that Zen Icons adds to its "Zen Icons" group (the Arc
// Space icons Zen lacks) from a pinned Ionicons release and writes them, painted
// like Zen's own selectable icons, to src/browser/themes/shared/zen-icons/common/ionicons/.
// The output is committed; run this only to change the set or the release:
//
//   node scripts/import_ionicons.mjs
//
// Zen's own icons are Ionicons drawings with fill="context-fill", so a tab, a
// folder or a Space paints them in its own colour. The filled icons get the
// same root attributes. The one outline icon (cloud-outline) draws its stroke
// with context-fill too, because tab and Space images forward only the fill.

import { mkdir, readdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { IONICON_FILES } from "../src/zen/common/emojis/ZenIoniconsIcons.mjs";

export const IONICONS_RELEASE = "v8.1.1";
const BASE = `https://raw.githubusercontent.com/ionic-team/ionicons/${IONICONS_RELEASE}`;
const OUTPUT = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..", "src", "browser", "themes", "shared", "zen-icons", "common", "ionicons",
);
const ROOT = '<svg xmlns="http://www.w3.org/2000/svg" fill="context-fill" fill-opacity="context-fill-opacity" viewBox="0 0 512 512">';

export function paintLikeZen(svg) {
  const body = svg
    .replace(/^[\s\S]*?<svg\b[^>]*>/, "")
    .replace(/<\/svg>\s*$/, "")
    .replace(
      /style="fill:none;stroke:#000;stroke-linejoin:round;stroke-width:32px"/g,
      'fill="none" stroke="context-fill" stroke-opacity="context-fill-opacity" stroke-linejoin="round" stroke-width="32"',
    )
    // Invisible helper shapes in a few files (bandage, thumbs-up).
    .replace(/style="fill:none"/g, 'fill="none"');
  if (/style=|#000|class=/.test(body)) {
    throw new Error("Unexpected styling in an Ionicons file; check the conversion by hand.");
  }
  return `${ROOT}${body}</svg>\n`;
}

async function fetchText(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.text();
}

if (path.resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  await mkdir(OUTPUT, { recursive: true });
  for (const name of await readdir(OUTPUT)) {
    if (name.endsWith(".svg")) await unlink(path.join(OUTPUT, name));
  }
  for (const file of IONICON_FILES) {
    await writeFile(
      path.join(OUTPUT, file),
      paintLikeZen(await fetchText(`${BASE}/src/svg/${file}`)),
    );
  }
  const license = await fetchText(`${BASE}/LICENSE`);
  await writeFile(
    path.join(OUTPUT, "LICENSE.md"),
    `# Ionicons ${IONICONS_RELEASE}\n\nThese icons come from Ionicons (https://github.com/ionic-team/ionicons,\n` +
      `release ${IONICONS_RELEASE}, src/svg/). scripts/import_ionicons.mjs changed only their paint\n` +
      `(context-fill, like Zen's own icons, which are Ionicons drawings too).\n\n` +
      "```text\n" + license.trim() + "\n```\n",
  );
  console.log(`Wrote ${IONICON_FILES.length} Ionicons (${IONICONS_RELEASE}) to ${OUTPUT}`);
}
