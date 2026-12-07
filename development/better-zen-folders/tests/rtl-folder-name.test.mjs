import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// 0.3.32 (owner's choice b1): Zen lays a folder label out left to right, so a long
// Hebrew name lost its first words. Checked natively on Zen 1.25.1b: plaintext
// alone let the overflow paint over the icon (it sits in the label's padding), so
// the label must also clip at its content box.
test("folder labels take their direction from their text and clip at the content box", async () => {
  const css = (await readFile(new URL("../chrome.css", import.meta.url), "utf8")).replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, s, b]) => [s.trim(), b]);
  const label = rules.find(([s]) => s === "zen-folder > .tab-group-label-container > .tab-group-label");
  assert.ok(label, "folder label rule");
  for (const [property, value] of [
    ["unicode-bidi", "plaintext"],
    ["text-align", "left"],
    ["overflow", "clip"],
    ["overflow-clip-margin", "content-box"],
    ["text-overflow", "ellipsis ellipsis"],
  ]) {
    assert.match(label[1], new RegExp(`(?:^|;)\\s*${property}:\\s*${value}\\s*!important`), property);
  }
  const rtl = rules.find(([s]) => s === "zen-folder:dir(rtl) > .tab-group-label-container > .tab-group-label");
  assert.match(rtl?.[1] ?? "", /text-align:\s*right\s*!important/);
});
