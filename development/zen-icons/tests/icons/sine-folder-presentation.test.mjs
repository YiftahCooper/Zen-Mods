import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  BZF_FOLDER_COLOR_ATTRIBUTE,
  BZF_FOLDER_COLOR_EVENT,
  COLOURED_FOLDER_STROKE,
  applyFolderIconPresentation,
  connectFolderColorBridge,
  createFolderIconPresentation,
  innerIconColorOnFolder,
  isEmojiFolderIconSource,
  isRecolorableFolderIconSource,
  normalizeProjectedFolderColor,
  selectDefaultFolderIcon,
} from "../../src/zen-icons-sine/folder-presentation.mjs";

function makeFolder(projectedColor = null, projectedVariable = null) {
  const attributes = new Map();
  const properties = new Map();
  if (projectedColor !== null) {
    attributes.set(BZF_FOLDER_COLOR_ATTRIBUTE, projectedColor);
  }
  if (projectedVariable !== null) {
    properties.set("--better-zen-folders-custom-color", projectedVariable);
  }
  const folder = {
    style: {
      getPropertyValue(name) {
        return properties.get(name) ?? "";
      },
      setProperty(name, value) {
        properties.set(name, value);
      },
      removeProperty(name) {
        properties.delete(name);
      },
    },
    getAttribute(name) {
      return attributes.get(name) ?? null;
    },
    toggleAttribute(name, enabled) {
      if (enabled) attributes.set(name, "");
      else attributes.delete(name);
    },
    matches(selector) {
      return selector === "zen-folder";
    },
    closest(selector) {
      return selector === "zen-folder" ? folder : null;
    },
  };
  return { folder, attributes, properties };
}

test("normalizes only six-digit Better Zen Folders colours", () => {
  assert.equal(normalizeProjectedFolderColor(" #A1B2C3 "), "#a1b2c3");
  assert.equal(normalizeProjectedFolderColor("#abc"), null);
  assert.equal(normalizeProjectedFolderColor("red"), null);
  assert.equal(normalizeProjectedFolderColor(null), null);
});

test("recolours only known monochrome Zen and Lucide sources", () => {
  assert.equal(
    isRecolorableFolderIconSource(
      "chrome://browser/skin/zen-icons/selectable/folder.svg",
    ),
    true,
  );
  assert.equal(
    isRecolorableFolderIconSource(
      "chrome://sine/content/zen-icons-local/lucide/football.svg",
    ),
    true,
  );
  assert.equal(
    isRecolorableFolderIconSource(
      "file:///profile/chrome/sine-mods/zen-icons-local/lucide/football.svg",
    ),
    true,
  );
  assert.equal(
    isRecolorableFolderIconSource(
      "file:///profile/zen-icon-packs/Sports/ball.png",
    ),
    false,
  );
});

test("fits monochrome icons inside a coloured outline in black", () => {
  assert.deepEqual(
    createFolderIconPresentation({
      showFolderShape: true,
      source: "chrome://sine/content/zen-icons-local/lucide/football.svg",
      projectedColor: "#4f46e5",
    }),
    {
      folderShapeColor: "#4f46e5",
      hasInnerIcon: true,
      enlargeInnerIcon: false,
      innerIconColor: "#000000",
    },
  );
});

test("a dark outlined folder draws its inner icon in white; its colour is kept", () => {
  for (const color of ["#1a1a1a", "#000000", "#1e2a4a", "#5a0000", "#333333"]) {
    assert.deepEqual(
      createFolderIconPresentation({
        showFolderShape: true,
        source: "chrome://sine/content/zen-icons-local/lucide/camera.svg",
        projectedColor: color,
      }),
      { folderShapeColor: color, hasInnerIcon: true, enlargeInnerIcon: false, innerIconColor: "#ffffff" },
      color,
    );
  }
  // Every Better Zen Folders preset, mid colours (black still reaches 3:1) and light ones stay black.
  for (const color of ["#e76565", "#ef8f4b", "#e3bd41", "#51c67c", "#3ebcd2", "#5f95eb", "#9b79ea",
    "#e46da9", "#4f46e5", "#777777", "#f2f2f2", "#ffffff"])
    assert.equal(innerIconColorOnFolder(color), "#000000", color);
  assert.equal(innerIconColorOnFolder("not a colour"), "#000000");
  // Without the outline the icon itself takes the colour, dark or not.
  assert.equal(createFolderIconPresentation({ showFolderShape: false,
    source: "chrome://sine/content/zen-icons-local/lucide/camera.svg", projectedColor: "#1a1a1a" }).innerIconColor, "#1a1a1a");
});

test("enlarges and colours monochrome icons without the outline", () => {
  assert.deepEqual(
    createFolderIconPresentation({
      showFolderShape: false,
      source: "chrome://sine/content/zen-icons-local/lucide/football.svg",
      projectedColor: "#4F46E5",
    }),
    {
      folderShapeColor: "#4f46e5",
      hasInnerIcon: true,
      enlargeInnerIcon: true,
      innerIconColor: "#4f46e5",
    },
  );
});

test("preserves custom raster paint while enlarging it", () => {
  assert.deepEqual(
    createFolderIconPresentation({
      showFolderShape: false,
      source: "file:///profile/zen-icon-packs/Sports/football.jpg",
      projectedColor: "#4f46e5",
    }),
    {
      folderShapeColor: "#4f46e5",
      hasInnerIcon: true,
      enlargeInnerIcon: true,
      innerIconColor: null,
    },
  );
});

test("works without Better Zen Folders", () => {
  assert.deepEqual(
    createFolderIconPresentation({
      showFolderShape: false,
      source: "chrome://sine/content/zen-icons-local/lucide/football.svg",
      projectedColor: null,
    }),
    {
      folderShapeColor: null,
      hasInnerIcon: true,
      enlargeInnerIcon: true,
      innerIconColor: null,
    },
  );
});

test("default folders expose no selected inner icon", () => {
  assert.deepEqual(
    createFolderIconPresentation({
      showFolderShape: true,
      source: "",
      projectedColor: "#4f46e5",
    }),
    {
      folderShapeColor: "#4f46e5",
      hasInnerIcon: false,
      enlargeInnerIcon: false,
      innerIconColor: null,
    },
  );
});

test("default folder selection restores outline before clearing icon", () => {
  const calls = [];
  const result = selectDefaultFolderIcon({
    isFolderPicker: true,
    setShowFolderShape: value => calls.push(["shape", value]),
    selectValue: value => {
      calls.push(["select", value]);
      return "selected";
    },
  });
  assert.equal(result, "selected");
  assert.deepEqual(calls, [
    ["shape", true],
    ["select", null],
  ]);
});

test("space default selection leaves folder shape untouched", () => {
  const calls = [];
  selectDefaultFolderIcon({
    isFolderPicker: false,
    setShowFolderShape: value => calls.push(["shape", value]),
    selectValue: value => calls.push(["select", value]),
  });
  assert.deepEqual(calls, [["select", null]]);
});

test("applies and clears presentation state on the real folder boundary", () => {
  const { folder, attributes, properties } = makeFolder("#4F46E5");
  applyFolderIconPresentation({
    folder,
    showFolderShape: false,
    source: "chrome://sine/content/zen-icons-local/lucide/football.svg",
    unavailable: false,
  });
  assert.equal(attributes.has("zen-icons-has-inner-icon"), true);
  assert.equal(attributes.has("zen-icons-enlarge-inner-icon"), true);
  assert.equal(attributes.has("zen-icons-recolor-inner-icon"), true);
  assert.equal(properties.get("--zen-icons-inner-icon-color"), "#4f46e5");
  assert.equal(properties.get("--zen-folder-behind-bgcolor"), "#4f46e5");
  assert.equal(properties.get("--zen-folder-front-bgcolor"), "#4f46e5");
  assert.equal(properties.get("--zen-folder-stroke"), COLOURED_FOLDER_STROKE);

  applyFolderIconPresentation({
    folder,
    showFolderShape: true,
    source: "file:///profile/zen-icon-packs/Sports/football.png",
    unavailable: false,
  });
  assert.equal(attributes.has("zen-icons-has-inner-icon"), true);
  assert.equal(attributes.has("zen-icons-enlarge-inner-icon"), false);
  assert.equal(attributes.has("zen-icons-recolor-inner-icon"), false);
  assert.equal(properties.has("--zen-icons-inner-icon-color"), false);
  assert.equal(properties.get("--zen-folder-behind-bgcolor"), "#4f46e5");
  assert.equal(properties.get("--zen-folder-front-bgcolor"), "#4f46e5");
  assert.equal(properties.get("--zen-folder-stroke"), COLOURED_FOLDER_STROKE);

  attributes.delete(BZF_FOLDER_COLOR_ATTRIBUTE);
  applyFolderIconPresentation({
    folder,
    showFolderShape: true,
    source: "",
    unavailable: false,
  });
  assert.equal(attributes.has("zen-icons-has-inner-icon"), false);
  assert.equal(properties.has("--zen-folder-behind-bgcolor"), false);
  assert.equal(properties.has("--zen-folder-front-bgcolor"), false);
  assert.equal(properties.has("--zen-folder-stroke"), false);
});

test("uses Better Zen Folders' canonical colour variable before its compatibility attribute", () => {
  const { folder, properties } = makeFolder("#112233", "#A1B2C3");
  const result = applyFolderIconPresentation({
    folder,
    showFolderShape: false,
    source: "chrome://sine/content/zen-icons-local/lucide/football.svg",
    unavailable: false,
  });

  assert.equal(result.innerIconColor, "#a1b2c3");
  assert.equal(properties.get("--zen-icons-inner-icon-color"), "#a1b2c3");
  assert.equal(result.folderShapeColor, "#a1b2c3");
  assert.equal(properties.get("--zen-folder-behind-bgcolor"), "#a1b2c3");
  assert.equal(properties.get("--zen-folder-front-bgcolor"), "#a1b2c3");
  assert.equal(properties.get("--zen-folder-stroke"), COLOURED_FOLDER_STROKE);
});

test("invalid Better Zen Folders colours never reach native shape paint", () => {
  const { folder, properties } = makeFolder("#abc");
  const result = applyFolderIconPresentation({
    folder,
    showFolderShape: true,
    source: "",
    unavailable: false,
  });

  assert.equal(result.folderShapeColor, null);
  assert.equal(properties.has("--zen-folder-behind-bgcolor"), false);
  assert.equal(properties.has("--zen-folder-front-bgcolor"), false);
  assert.equal(properties.has("--zen-folder-stroke"), false);
});

test("unavailable custom icons never receive presentation overrides", () => {
  const { folder, attributes, properties } = makeFolder("#4f46e5");
  applyFolderIconPresentation({
    folder,
    showFolderShape: false,
    source: "chrome://sine/content/zen-icons-local/lucide/football.svg",
    unavailable: true,
  });
  assert.equal(attributes.has("zen-icons-has-inner-icon"), false);
  assert.equal(attributes.has("zen-icons-enlarge-inner-icon"), false);
  assert.equal(attributes.has("zen-icons-recolor-inner-icon"), false);
  assert.equal(properties.has("--zen-icons-inner-icon-color"), false);
  assert.equal(properties.get("--zen-folder-behind-bgcolor"), "#4f46e5");
  assert.equal(properties.get("--zen-folder-front-bgcolor"), "#4f46e5");
  assert.equal(properties.get("--zen-folder-stroke"), COLOURED_FOLDER_STROKE);
});

test("colour bridge refreshes one folder and disconnects cleanly", () => {
  const listeners = new Map();
  const browserWindow = {
    addEventListener(type, listener) {
      listeners.set(type, listener);
    },
    removeEventListener(type, listener) {
      if (listeners.get(type) === listener) listeners.delete(type);
    },
  };
  const { folder } = makeFolder();
  const refreshed = [];
  const disconnect = connectFolderColorBridge({
    browserWindow,
    refreshFolder: value => refreshed.push(value),
  });

  listeners.get(BZF_FOLDER_COLOR_EVENT)({ target: folder });
  assert.deepEqual(refreshed, [folder]);
  disconnect();
  assert.equal(listeners.has(BZF_FOLDER_COLOR_EVENT), false);
});

test("chrome CSS preserves selected inner icons through native active-folder state", async () => {
  const css = await readFile(
    new URL("../../sine/zen-icons/chrome.css", import.meta.url),
    "utf8",
  );
  assert.match(
    css,
    /:is\(zen-folder, tab-group\)\[zen-icons-custom-unavailable\]\s*>\s*\.tab-group-label-container\s*>\s*\.tab-group-folder-icon\s+svg\s+\.icon\s*\{[^}]*display:\s*none\s*!important/,
    "a missing picture must hide only this folder's cached inner icon",
  );
  assert.match(
    css,
    /\[zen-icons-has-inner-icon\][^{]*>\s*\.tab-group-label-container\s*>\s*\.tab-group-folder-icon[^{]*svg[^{]*\.icon\s*\{[^}]*opacity:\s*1\s*!important/s,
  );
  assert.match(
    css,
    /\[zen-icons-has-inner-icon\][^{]*>\s*\.tab-group-label-container\s*>\s*\.tab-group-folder-icon[^{]*svg[^{]*\.dots\s*\{[^}]*opacity:\s*0\s*!important/s,
  );
  assert.match(
    css,
    /\[zen-icons-enlarge-inner-icon\][^{]*>\s*\.tab-group-label-container\s*>\s*\.tab-group-folder-icon[^{]*svg[^{]*\.icon\s*\{[^}]*transform-origin:\s*center[^}]*transform:\s*scale\(1\.36\)/s,
  );
  assert.match(
    css,
    /\[zen-icons-recolor-inner-icon\][^{]*>\s*\.tab-group-label-container\s*>\s*\.tab-group-folder-icon[^{]*svg[^{]*\.icon\s+image\s*\{[^}]*fill:\s*var\(--zen-icons-inner-icon-color\)[^}]*stroke:\s*var\(--zen-icons-inner-icon-color\)/s,
  );
  assert.match(
    css,
    /\[zen-icons-hide-folder-shape\][^{]*>\s*\.tab-group-label-container\s*>\s*\.tab-group-folder-icon[^{]*svg[^{]*:is\(\.back, \.front, \.dots\)/s,
  );
});

test("expanded-sidebar folder SVGs retain native x placement and move down one pixel", async () => {
  const css = await readFile(
    new URL("../../sine/zen-icons/chrome.css", import.meta.url),
    "utf8",
  );
  assert.match(
    css,
    /:root\[zen-sidebar-expanded\][^{]*:is\(zen-folder, tab-group\)[^{]*>\s*\.tab-group-label-container\s*>\s*\.tab-group-folder-icon\s*>\s*svg\s*\{[^}]*transform:\s*translate\(-1px,\s*0\)\s*!important/s,
  );
});

const svgDataURL = (markup) =>
  `data:image/svg+xml;base64,${Buffer.from(markup).toString("base64")}`;

test("recognises emoji folder icons drawn as SVG text, and nothing else", () => {
  // This mod's folder emoji, Zen's own picker output, and a plain-text data URL.
  for (const source of [
    svgDataURL(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><text y="27" font-size="27" x="16" text-anchor="middle">\u{1F600}</text></svg>',
    ),
    svgDataURL(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><text y="28" font-size="28" x="0">ð\u009f\u0098\u0080</text></svg>',
    ),
    "data:image/svg+xml;charset=utf-8,%3Csvg%3E%3Ctext%3EA%3C/text%3E%3C/svg%3E",
  ]) {
    assert.equal(isEmojiFolderIconSource(source), true, source);
  }
  for (const source of [
    "",
    null,
    svgDataURL('<svg xmlns="http://www.w3.org/2000/svg"><rect width="4" height="4"/></svg>'),
    "data:image/svg+xml;base64,@@not-base64@@",
    "data:image/png;base64,iVBORw0KGgo=",
    "chrome://sine/content/zen-icons-local/lucide/football.svg",
    "file:///profile/zen-icon-packs/Sports/football.png",
  ]) {
    assert.equal(isEmojiFolderIconSource(source), false, String(source));
  }
});

test("marks emoji folder icons so outline-free folders can enlarge them more", () => {
  const { folder, attributes } = makeFolder();
  const emoji = svgDataURL(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><text y="27" font-size="27">\u{1F600}</text></svg>',
  );
  const result = applyFolderIconPresentation({
    folder,
    showFolderShape: false,
    source: emoji,
    unavailable: false,
  });
  assert.equal(result.emojiInnerIcon, true);
  assert.equal(attributes.has("zen-icons-emoji-inner-icon"), true);
  assert.equal(attributes.has("zen-icons-enlarge-inner-icon"), true);

  applyFolderIconPresentation({
    folder,
    showFolderShape: false,
    source: "chrome://sine/content/zen-icons-local/lucide/football.svg",
    unavailable: false,
  });
  assert.equal(attributes.has("zen-icons-emoji-inner-icon"), false);

  applyFolderIconPresentation({
    folder,
    showFolderShape: false,
    source: emoji,
    unavailable: true,
  });
  assert.equal(attributes.has("zen-icons-emoji-inner-icon"), false);
});

test("chrome CSS enlarges outline-free emoji more than other folder icons", async () => {
  const css = await readFile(
    new URL("../../sine/zen-icons/chrome.css", import.meta.url),
    "utf8",
  );
  assert.match(
    css,
    /\[zen-icons-enlarge-inner-icon\]\[zen-icons-emoji-inner-icon\][^{]*>\s*\.tab-group-label-container\s*>\s*\.tab-group-folder-icon[^{]*svg[^{]*\.icon\s*\{[^}]*transform:\s*scale\(1\.5\)\s*!important/s,
  );
});

test("a coloured folder's outline is black in light mode and Zen's own stroke in dark mode", () => {
  // Zen 1.25.1b zen-folders.css: --zen-folder-stroke: light-dark(<light>, <dark>).
  // The dark half is copied from Zen so the outline matches Zen's own folders.
  assert.equal(
    COLOURED_FOLDER_STROKE,
    "light-dark(#000000, color-mix(in srgb, var(--zen-colors-primary) 15%, #ebebeb))",
  );
});
