// 0.3.37: Folder Name Size and Outline-Free Icon Size in Move Menus accept 10 to
// 24 px and 75% to 200% when typed in the settings window. A size saved earlier
// outside them keeps working until it is changed.
import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

import {
  BetterZenFoldersPreferences,
  NUMERIC_EDIT_LIMITS,
  clampNumericEdit,
  createBrowserPreferenceAdapters,
  parseNumericSetting,
  savedOutsideLimitsNote,
} from "../scripts/better-zen-folders.uc.mjs";
import {makePreferenceFixture} from "./fakes.mjs";

const rows = JSON.parse(await readFile(new URL("../preferences.json", import.meta.url), "utf8"));

test("the limits are 10 to 24 px and 75% to 200%", () => {
  assert.deepEqual({...NUMERIC_EDIT_LIMITS.folderNameSize}, {min: 10, max: 24, unit: " px"});
  assert.deepEqual({...NUMERIC_EDIT_LIMITS.menuIconSizePercent}, {min: 75, max: 200, unit: "%"});
});

test("a typed size is brought inside its limits", () => {
  const cases = {
    folderNameSize: [["14", "14"], ["14.5", "14.5"], [" 16 ", "16"], ["10", "10"], ["24", "24"],
      ["9.9", "10"], ["0", "10"], ["-3", "10"], ["24.01", "24"], ["200", "24"], ["1e3", "24"], [".5", "10"]],
    menuIconSizePercent: [["120", "120"], ["75", "75"], ["200", "200"], ["74.9", "75"], ["50", "75"], ["0", "75"],
      ["250", "200"], ["123.5", "123.5"], ["1.2e2", "120"]],
  };
  for (const [name, list] of Object.entries(cases))
    for (const [typed, saved] of list) assert.equal(clampNumericEdit(name, typed), saved, `${name} ${typed}`);
});

test("text that isn't a number is not clamped: the box refuses it instead", () => {
  for (const typed of ["", "  ", "14px", "abc", "0x10", "NaN", "Infinity", "1e999", null, undefined, {}])
    assert.equal(clampNumericEdit("folderNameSize", typed), null, String(typed));
  // Only the two size boxes have limits.
  assert.equal(clampNumericEdit("urlUnpinGraceSeconds", "5"), null);
});

test("a size saved earlier outside the limits keeps working and is not rewritten", () => {
  const fixture = makePreferenceFixture();
  fixture.set("better-zen-folders.folder-name-size", "30");
  fixture.set("better-zen-folders.menu-icon-size-percent", "250");
  const preferences = new BetterZenFoldersPreferences(createBrowserPreferenceAdapters(fixture.host));
  preferences.start();
  assert.equal(preferences.get("folderNameSize"), "30");
  assert.equal(preferences.get("menuIconSizePercent"), "250");
  assert.equal(fixture.get("better-zen-folders.folder-name-size"), "30");
  assert.equal(fixture.get("better-zen-folders.menu-icon-size-percent"), "250");
  // A change made elsewhere (about:config) to another size outside the limits works too.
  fixture.set("better-zen-folders.folder-name-size", "8");
  fixture.notify("better-zen-folders.folder-name-size");
  assert.equal(preferences.get("folderNameSize"), "8");
  assert.equal(parseNumericSetting("folderNameSize", "8"), 8);
  preferences.destroy();
});

test("the settings window notes a saved size outside the limits, and only then", () => {
  assert.equal(savedOutsideLimitsNote("folderNameSize", "30"),
    "Your saved size, 30 px, is outside 10 to 24 px. It keeps working until you change it.");
  assert.equal(savedOutsideLimitsNote("menuIconSizePercent", "50"),
    "Your saved size, 50%, is outside 75 to 200%. It keeps working until you change it.");
  for (const value of ["10", "14", "24", "bad", ""]) assert.equal(savedOutsideLimitsNote("folderNameSize", value), "");
  for (const value of ["75", "120", "200"]) assert.equal(savedOutsideLimitsNote("menuIconSizePercent", value), "");
});

test("each size setting says its range in its description", () => {
  const label = property => rows.find(row => row.property === property).label;
  assert.match(label("better-zen-folders.folder-name-size"), /\nText size of folder names, from 10 to 24\./);
  assert.match(label("better-zen-folders.menu-icon-size-percent"), /in Move Tab and Move to Folder, from 75 to 200\./);
});
