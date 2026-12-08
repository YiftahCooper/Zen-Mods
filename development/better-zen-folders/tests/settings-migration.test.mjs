// 0.3.35 merged several settings into one control each. These tests check that the
// migration keeps every user's choice, decides only from the old settings (Sine
// writes a dropdown's default as a user value when it builds the settings page, so
// the new setting having a value proves nothing), reads each old setting exactly as
// 0.3.33 did, never changes the old settings, retries a group whose write failed,
// and never writes a value twice. Changes made in 0.3.33 after a downgrade don't
// carry over (a known limit); nothing is lost either way.
import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

import {
  BetterZenFoldersPreferences,
  SETTINGS_MIGRATED_PREF,
  SETTINGS_VERSION,
  SETTINGS_VERSION_PREF,
  createBrowserPreferenceAdapters,
  folderColorSwatches,
  migrateLegacySettings,
} from "../scripts/better-zen-folders.uc.mjs";
import {makePreferenceFixture} from "./fakes.mjs";

const P = name => `better-zen-folders.${name}`;
const rows = JSON.parse(await readFile(new URL("../preferences.json", import.meta.url), "utf8"));

// What Sine's settings page does to this mod's preferences when it builds the rows
// (Sine src/core/preferences.sys.mjs, applyCheckbox / applyString / applyDropdown):
// a missing dropdown or text value is written as its default; a missing checkbox
// whose default is on is written as true.
function sineBuildsSettingsPage(fixture) {
  const prefs = fixture.host.Services.prefs;
  for (const row of rows) {
    if (!row.property) continue;
    const exists = prefs.getPrefType(row.property) !== 0;
    if (row.type === "checkbox" && row.defaultValue && !exists) prefs.setBoolPref(row.property, true);
    if ((row.type === "dropdown" || row.type === "string") && !exists) {
      if (typeof row.defaultValue === "number") prefs.setIntPref(row.property, row.defaultValue);
      else prefs.setStringPref(row.property, row.defaultValue);
    }
  }
}

function started(fixture) {
  const preferences = new BetterZenFoldersPreferences(createBrowserPreferenceAdapters(fixture.host));
  preferences.start();
  return preferences;
}

function migrate(legacy, {sineFirst = false} = {}) {
  const fixture = makePreferenceFixture();
  for (const [name, value] of Object.entries(legacy)) fixture.set(P(name), value);
  if (sineFirst) sineBuildsSettingsPage(fixture);
  const result = migrateLegacySettings(fixture.host.Services.prefs);
  return {fixture, result, preferences: started(fixture)};
}

test("a new profile gets no merged values written, only the migration record", () => {
  const {fixture, result, preferences} = migrate({});
  assert.deepEqual(result.migrated, []);
  assert.deepEqual(fixture.writes.map(w => w.property), [SETTINGS_MIGRATED_PREF, SETTINGS_VERSION_PREF]);
  assert.equal(fixture.get(SETTINGS_VERSION_PREF), SETTINGS_VERSION);
  assert.equal(preferences.get("sticky"), "all");
  assert.equal(preferences.get("middleClickFolder"), "ask");
  assert.equal(preferences.get("renameOnDoubleClick"), "300");
  assert.equal(preferences.get("folderUrlPins"), "chosen");
  assert.equal(preferences.get("dragTiming"), "normal");
});

const CASES = [
  // [legacy prefs, merged name, merged value, derived checks]
  [{"sticky-tabs-enabled": true, "sticky-folders-enabled": true}, "sticky", "all", {stickyTabsEnabled: true, stickyFoldersEnabled: true}],
  [{"sticky-tabs-enabled": true, "sticky-folders-enabled": false}, "sticky", "tabs", {stickyTabsEnabled: true, stickyFoldersEnabled: false}],
  [{"sticky-tabs-enabled": false}, "sticky", "folders", {stickyTabsEnabled: false, stickyFoldersEnabled: true}],
  [{"sticky-tabs-enabled": false, "sticky-folders-enabled": false}, "sticky", "off", {stickyTabsEnabled: false, stickyFoldersEnabled: false}],
  [{"middle-click-delete": true, "middle-click-delete-confirm": true}, "middleClickFolder", "ask", {middleClickDelete: true, middleClickDeleteConfirm: true}],
  [{"middle-click-delete-confirm": false}, "middleClickFolder", "delete", {middleClickDelete: true, middleClickDeleteConfirm: false}],
  [{"middle-click-delete": false, "middle-click-delete-confirm": true}, "middleClickFolder", "off", {middleClickDelete: false}],
  [{"middle-click-delete": false, "middle-click-delete-confirm": false}, "middleClickFolder", "off", {middleClickDelete: false}],
  [{"double-click-rename": false, "folder-title-click-delay-ms": 450}, "renameOnDoubleClick", "off", {doubleClickRename: false}],
  [{"double-click-rename": true, "folder-title-click-delay-ms": 300}, "renameOnDoubleClick", "300", {doubleClickRename: true, folderTitleClickDelayMs: 300}],
  [{"folder-title-click-delay-ms": 450}, "renameOnDoubleClick", "450", {doubleClickRename: true, folderTitleClickDelayMs: 450}],
  [{"folder-title-click-delay-ms": 0}, "renameOnDoubleClick", "0", {doubleClickRename: true, folderTitleClickDelayMs: 0}],
  [{"folder-url-pins-enabled": true, "pin-new-folder-tab-urls": false}, "folderUrlPins", "chosen", {folderUrlPinsEnabled: true, pinNewFolderTabUrls: false}],
  [{"pin-new-folder-tab-urls": true}, "folderUrlPins", "new", {folderUrlPinsEnabled: true, pinNewFolderTabUrls: true}],
  [{"folder-url-pins-enabled": false}, "folderUrlPins", "off", {folderUrlPinsEnabled: false, pinNewFolderTabUrls: false}],
  [{"folder-url-pins-enabled": false, "pin-new-folder-tab-urls": true}, "folderUrlPins", "off", {folderUrlPinsEnabled: false}],
  [{"drag-hover-delay-ms": 500, "drag-destination-delay-ms": 300, "drag-recollapse-delay-ms": 500}, "dragTiming", "normal",
    {dragHoverDelayMs: 500, dragDestinationDelayMs: 300, dragRecollapseDelayMs: 500}],
  [{"drag-hover-delay-ms": 1000, "drag-destination-delay-ms": 600, "drag-recollapse-delay-ms": 1000}, "dragTiming", "long",
    {dragHoverDelayMs: 1000, dragDestinationDelayMs: 600, dragRecollapseDelayMs: 1000}],
  [{"drag-hover-delay-ms": 250, "drag-destination-delay-ms": 150, "drag-recollapse-delay-ms": 250}, "dragTiming", "short",
    {dragHoverDelayMs: 250, dragDestinationDelayMs: 150, dragRecollapseDelayMs: 250}],
  [{"drag-hover-delay-ms": 800}, "dragTiming", "custom", {dragHoverDelayMs: 800, dragDestinationDelayMs: 300, dragRecollapseDelayMs: 500}],
  [{"drag-destination-delay-ms": 0}, "dragTiming", "custom", {dragHoverDelayMs: 500, dragDestinationDelayMs: 0, dragRecollapseDelayMs: 500}],
];

for (const sineFirst of [false, true]) {
  for (const [legacy, name, value, derived] of CASES) {
    test(`${JSON.stringify(legacy)} becomes ${name} = ${value}${sineFirst ? ", with Sine's settings page built first" : ""}`, () => {
      const {preferences} = migrate(legacy, {sineFirst});
      assert.equal(preferences.get(name), value);
      for (const [key, expected] of Object.entries(derived)) assert.equal(preferences.get(key), expected, key);
    });
  }
}

test("Sine's settings page built before the migration cannot turn a user's old choice into the new default", () => {
  // The worst case: every merged dropdown already holds Sine's default on the user branch.
  const {fixture, preferences} = migrate({
    "sticky-folders-enabled": false, "middle-click-delete": false, "double-click-rename": false,
    "pin-new-folder-tab-urls": true, "drag-hover-delay-ms": 1000, "drag-destination-delay-ms": 600,
    "drag-recollapse-delay-ms": 1000,
  }, {sineFirst: true});
  assert.equal(fixture.writes.find(w => w.property === P("sticky"))?.value, "all", "Sine wrote its default first");
  assert.equal(preferences.get("sticky"), "tabs");
  assert.equal(preferences.get("middleClickFolder"), "off");
  assert.equal(preferences.get("renameOnDoubleClick"), "off");
  assert.equal(preferences.get("folderUrlPins"), "new");
  assert.equal(preferences.get("dragTiming"), "long");
});

test("a choice made afterwards is kept while the old settings stay as they were", () => {
  const {fixture, preferences} = migrate({"sticky-tabs-enabled": false});
  assert.equal(preferences.get("sticky"), "folders");
  fixture.set(P("sticky"), "all");
  assert.deepEqual(migrateLegacySettings(fixture.host.Services.prefs), {migrated: [], failed: [], skipped: true});
  assert.equal(fixture.get(P("sticky")), "all");
});

test("the old settings are never written, so an older version finds them unchanged", () => {
  const legacy = {"sticky-tabs-enabled": false, "middle-click-delete-confirm": false, "double-click-rename": true,
    "folder-title-click-delay-ms": 450, "pin-new-folder-tab-urls": true, "drag-hover-delay-ms": 800,
    "custom-palette-enabled": true, "palette-1": "#123456", "palette-2": "#ef8f4b"};
  const {fixture} = migrate(legacy, {sineFirst: true});
  for (const [name, value] of Object.entries(legacy)) assert.equal(fixture.get(P(name)), value, name);
  const touched = [...fixture.writes.map(w => w.property), ...fixture.clears];
  for (const name of Object.keys(legacy)) assert.ok(!touched.includes(P(name)), name);
});

test("after a downgrade, 0.3.33 keeps its settings; changes made there don't carry over, and nothing is lost", () => {
  const {fixture} = migrate({"custom-palette-enabled": true, "palette-1": "#123456", "palette-2": "#222222",
    "sticky-tabs-enabled": false});
  const prefs = fixture.host.Services.prefs;
  fixture.set(P("preset-colour-2"), "#444444");
  // In 0.3.33: edit one swatch and a checkbox; then upgrade again.
  fixture.set(P("palette-1"), "#333333");
  fixture.set(P("sticky-folders-enabled"), false);
  const result = migrateLegacySettings(prefs);
  assert.deepEqual(result, {migrated: [], failed: [], skipped: true});
  assert.equal(fixture.get(P("preset-colour-1")), "#123456");
  assert.equal(fixture.get(P("preset-colour-2")), "#444444");
  assert.equal(fixture.get(P("sticky")), "folders");
  assert.equal(fixture.get(P("palette-1")), "#333333");
});

test("each swatch is carried over only from its own old value", () => {
  const {fixture, result} = migrate({"custom-palette-enabled": true, "palette-1": "#123456", "palette-2": "#ef8f4b"});
  assert.deepEqual(result.migrated.filter(([name]) => name.startsWith("preset-colour-")), [["preset-colour-1", "#123456"]]);
  assert.equal(fixture.get(P("preset-colour-2")), undefined);
  assert.ok(!fixture.clears.some(name => name.includes("preset-colour-")));
});

test("a failed write leaves that group to be retried, and the migration unfinished", () => {
  const fixture = makePreferenceFixture();
  fixture.set(P("sticky-tabs-enabled"), false);
  fixture.set(P("middle-click-delete"), false);
  const prefs = fixture.host.Services.prefs;
  const setStringPref = prefs.setStringPref;
  prefs.setStringPref = (name, value) => {
    if (name === P("sticky")) throw new Error("locked");
    return setStringPref(name, value);
  };
  const first = migrateLegacySettings(prefs);
  assert.deepEqual(first.failed, ["sticky"]);
  assert.equal(fixture.get(P("middle-click-folder")), "off");
  assert.equal(fixture.get(SETTINGS_VERSION_PREF), undefined);
  assert.ok(!JSON.parse(fixture.get(SETTINGS_MIGRATED_PREF)).includes("sticky"));
  assert.ok(JSON.parse(fixture.get(SETTINGS_MIGRATED_PREF)).includes("middle-click-folder"));
  prefs.setStringPref = setStringPref;
  // A choice made meanwhile in a group that was written is never replaced.
  fixture.set(P("middle-click-folder"), "ask");
  const second = migrateLegacySettings(prefs);
  assert.deepEqual(second.failed, []);
  assert.deepEqual(second.migrated, [["sticky", "folders"]]);
  assert.equal(fixture.get(P("middle-click-folder")), "ask");
  assert.equal(fixture.get(SETTINGS_VERSION_PREF), SETTINGS_VERSION);
});

test("a colour write that fails leaves that swatch to be retried", () => {
  const fixture = makePreferenceFixture();
  fixture.set(P("custom-palette-enabled"), true);
  fixture.set(P("palette-3"), "#010203");
  const prefs = fixture.host.Services.prefs;
  const setStringPref = prefs.setStringPref;
  prefs.setStringPref = (name, value) => {
    if (name === P("preset-colour-3")) throw new Error("locked");
    return setStringPref(name, value);
  };
  assert.deepEqual(migrateLegacySettings(prefs).failed, ["preset-colour-3"]);
  prefs.setStringPref = setStringPref;
  assert.deepEqual(migrateLegacySettings(prefs).migrated, [["preset-colour-3", "#010203"]]);
  assert.equal(fixture.get(SETTINGS_VERSION_PREF), SETTINGS_VERSION);
});

test("when the list of finished groups can't be saved, the next start keeps a choice made since", () => {
  const fixture = makePreferenceFixture();
  fixture.set(P("sticky-tabs-enabled"), false);
  fixture.set(P("middle-click-delete"), false);
  const prefs = fixture.host.Services.prefs;
  const setStringPref = prefs.setStringPref;
  prefs.setStringPref = (name, value) => {
    if (name === SETTINGS_MIGRATED_PREF) throw new Error("locked");
    return setStringPref(name, value);
  };
  const first = migrateLegacySettings(prefs);
  assert.deepEqual(first.failed, ["settings-migrated"]);
  assert.equal(fixture.get(P("sticky")), "folders");
  assert.equal(fixture.get(SETTINGS_VERSION_PREF), undefined);
  prefs.setStringPref = setStringPref;
  fixture.set(P("sticky"), "off");
  const second = migrateLegacySettings(prefs);
  assert.deepEqual(second, {migrated: [], failed: [], skipped: false});
  assert.equal(fixture.get(P("sticky")), "off");
  assert.equal(fixture.get(P("middle-click-folder")), "off");
  assert.equal(fixture.get(SETTINGS_VERSION_PREF), SETTINGS_VERSION);
});

test("a setting that can't be saved and a list that can't be saved: the next start still carries the setting over", () => {
  const fixture = makePreferenceFixture();
  fixture.set(P("sticky-tabs-enabled"), false);
  const prefs = fixture.host.Services.prefs;
  const setStringPref = prefs.setStringPref;
  prefs.setStringPref = (name, value) => {
    if (name === P("sticky") || name === SETTINGS_MIGRATED_PREF) throw new Error("locked");
    return setStringPref(name, value);
  };
  const first = migrateLegacySettings(prefs);
  assert.deepEqual(first.failed, ["sticky", "settings-migrated"]);
  assert.equal(fixture.get(SETTINGS_MIGRATED_PREF), undefined);
  prefs.setStringPref = setStringPref;
  const second = migrateLegacySettings(prefs);
  assert.deepEqual(second.migrated, [["sticky", "folders"]]);
  assert.deepEqual(second.failed, []);
  assert.ok(JSON.parse(fixture.get(SETTINGS_MIGRATED_PREF)).includes("sticky"));
  assert.equal(fixture.get(SETTINGS_VERSION_PREF), SETTINGS_VERSION);
});

test("Codex's double failure: the setting fails, and any later write of the list fails too", () => {
  // Before the fix the list was saved first (with Sticky on it) and the write taking
  // Sticky back off failed, so the next start skipped Sticky for good.
  const fixture = makePreferenceFixture();
  fixture.set(P("sticky-tabs-enabled"), false);
  const prefs = fixture.host.Services.prefs;
  const setStringPref = prefs.setStringPref;
  let listWrites = 0;
  prefs.setStringPref = (name, value) => {
    if (name === P("sticky")) throw new Error("locked");
    if (name === SETTINGS_MIGRATED_PREF && ++listWrites > 1) throw new Error("locked");
    return setStringPref(name, value);
  };
  const first = migrateLegacySettings(prefs);
  assert.deepEqual(first.failed, ["sticky"]);
  assert.ok(!JSON.parse(fixture.get(SETTINGS_MIGRATED_PREF)).includes("sticky"));
  prefs.setStringPref = setStringPref;
  const second = migrateLegacySettings(prefs);
  assert.deepEqual(second.migrated, [["sticky", "folders"]]);
  assert.equal(fixture.get(P("sticky")), "folders");
  assert.equal(fixture.get(SETTINGS_VERSION_PREF), SETTINGS_VERSION);
});

test("a migration never replaces a new setting that already holds a choice of its own", () => {
  const {fixture} = migrate({"sticky-tabs-enabled": false, "custom-palette-enabled": true, "palette-1": "#123456"},
    {sineFirst: true});
  // Sine's default ("all") was replaced; now simulate a profile whose new settings were
  // chosen before the old ones were read (for example a lost list).
  assert.equal(fixture.get(P("sticky")), "folders");
  const other = makePreferenceFixture();
  other.set(P("sticky-tabs-enabled"), false);
  other.set(P("sticky"), "off");
  other.set(P("custom-palette-enabled"), true);
  other.set(P("palette-1"), "#123456");
  other.set(P("preset-colour-1"), "#654321");
  const result = migrateLegacySettings(other.host.Services.prefs);
  assert.deepEqual(result.migrated, []);
  assert.equal(other.get(P("sticky")), "off");
  assert.equal(other.get(P("preset-colour-1")), "#654321");
  assert.equal(other.get(SETTINGS_VERSION_PREF), SETTINGS_VERSION);
});

test("a version marker that couldn't be saved is saved at a later start, without touching any setting", () => {
  const fixture = makePreferenceFixture();
  fixture.set(P("sticky-tabs-enabled"), false);
  const prefs = fixture.host.Services.prefs;
  const setIntPref = prefs.setIntPref;
  prefs.setIntPref = () => { throw new Error("locked"); };
  assert.deepEqual(migrateLegacySettings(prefs).failed, ["settings-version"]);
  assert.equal(fixture.get(P("sticky")), "folders");
  fixture.set(P("sticky"), "all");
  prefs.setIntPref = setIntPref;
  const writes = fixture.writes.length;
  assert.deepEqual(migrateLegacySettings(prefs), {migrated: [], failed: [], skipped: true});
  assert.equal(fixture.get(SETTINGS_VERSION_PREF), SETTINGS_VERSION);
  assert.deepEqual(fixture.writes.slice(writes).map(w => w.property), [SETTINGS_VERSION_PREF]);
  assert.equal(fixture.get(P("sticky")), "all");
});

test("old settings of the wrong type fall back to their defaults", () => {
  const {preferences} = migrate({"sticky-tabs-enabled": "no", "middle-click-delete": 0, "folder-title-click-delay-ms": "soon",
    "drag-hover-delay-ms": -4});
  assert.equal(preferences.get("sticky"), "all");
  assert.equal(preferences.get("middleClickFolder"), "ask");
  assert.equal(preferences.get("renameOnDoubleClick"), "300");
  assert.equal(preferences.get("dragTiming"), "normal");
});

test("timer settings saved as text count as their default, as they did in 0.3.33", () => {
  // 0.3.33 replaced a text value in an integer timer setting with the default.
  const {preferences} = migrate({"folder-title-click-delay-ms": "425", "drag-hover-delay-ms": "800",
    "drag-destination-delay-ms": "150", "drag-recollapse-delay-ms": 1.5});
  assert.equal(preferences.get("renameOnDoubleClick"), "300");
  assert.equal(preferences.get("dragTiming"), "normal");
  assert.equal(preferences.get("dragHoverDelayMs"), 500);
  // A text value next to a real custom one: the label says Custom and the
  // run-time value is what Custom reads.
  const mixed = migrate({"drag-hover-delay-ms": "800", "drag-destination-delay-ms": 0}).preferences;
  assert.equal(mixed.get("dragTiming"), "custom");
  assert.equal(mixed.get("dragHoverDelayMs"), 500);
  assert.equal(mixed.get("dragDestinationDelayMs"), 0);
});

test("startup never rewrites the old timer settings, whatever is chosen", () => {
  for (const timing of ["normal", "custom"]) {
    const {fixture, preferences} = migrate({"drag-hover-delay-ms": "800", "drag-destination-delay-ms": 1.5,
      "drag-recollapse-delay-ms": -3});
    fixture.set(P("drag-timing"), timing);
    const again = started(fixture);
    assert.equal(again.get("dragHoverDelayMs"), 500, timing);
    for (const name of ["drag-hover-delay-ms", "drag-destination-delay-ms", "drag-recollapse-delay-ms"]) {
      assert.ok(!fixture.writes.some(w => w.property === P(name)) && !fixture.clears.includes(P(name)), `${timing} ${name}`);
    }
    assert.equal(fixture.get(P("drag-hover-delay-ms")), "800");
    // A text value typed in about:config while the mod runs is left alone too.
    fixture.set(P("drag-hover-delay-ms"), "soon"); again.observe(null, "nsPref:changed", P("drag-hover-delay-ms"));
    assert.equal(fixture.get(P("drag-hover-delay-ms")), "soon");
    again.destroy(); preferences.destroy();
  }
});

test("a merged dropdown with the wrong type is replaced, not left broken", () => {
  const fixture = makePreferenceFixture();
  fixture.set(P("sticky"), true);
  fixture.set(P("sticky-tabs-enabled"), false);
  migrateLegacySettings(fixture.host.Services.prefs);
  assert.equal(fixture.get(P("sticky")), "folders");
});

test("customised preset colours stay in use", () => {
  const {fixture, preferences} = migrate({"custom-palette-enabled": true, "palette-1": "#123456", "palette-6": "#abcdef"});
  assert.equal(fixture.get(P("preset-colour-1")), "#123456");
  assert.equal(fixture.get(P("preset-colour-6")), "#abcdef");
  assert.equal(fixture.get(P("preset-colour-2")), undefined);
  const swatches = folderColorSwatches(preferences);
  assert.deepEqual(swatches[0], ["Swatch 1", "#123456"]);
  assert.deepEqual(swatches[1], ["Orange", "#ef8f4b"]);
  assert.deepEqual(swatches[5], ["Swatch 6", "#abcdef"]);
});

test("colours saved while customising was off stay unused, and stay in the old settings", () => {
  const {fixture, preferences} = migrate({"custom-palette-enabled": false, "palette-2": "#00ff00", "palette-3": "#e3bd41"});
  assert.equal(fixture.get(P("preset-colour-2")), undefined);
  assert.equal(fixture.get(P("palette-2")), "#00ff00");
  assert.deepEqual(folderColorSwatches(preferences).map(([, colour]) => colour),
    ["#e76565", "#ef8f4b", "#e3bd41", "#51c67c", "#3ebcd2", "#5f95eb", "#9b79ea", "#e46da9"]);
});

test("invalid old swatches count as their default colour, as they did in 0.3.33", () => {
  const {fixture} = migrate({"custom-palette-enabled": true, "palette-1": "url(private)", "palette-2": 7,
    "palette-3": "  #ABCDEF  "});
  assert.equal(fixture.get(P("preset-colour-1")), undefined);
  assert.equal(fixture.get(P("preset-colour-2")), undefined);
  assert.equal(fixture.get(P("preset-colour-3")), "#abcdef");
});

test("merged settings notify the names the managers read, and only when those change", () => {
  const fixture = makePreferenceFixture();
  const preferences = started(fixture);
  const seen = [];
  for (const name of ["stickyTabsEnabled", "stickyFoldersEnabled", "middleClickDeleteConfirm", "dragHoverDelayMs"])
    preferences.subscribe(name, value => seen.push([name, value]));
  fixture.set(P("sticky"), "tabs"); fixture.notify(P("sticky"));
  assert.deepEqual(seen, [["stickyFoldersEnabled", false]]);
  fixture.set(P("middle-click-folder"), "delete"); fixture.notify(P("middle-click-folder"));
  fixture.set(P("drag-timing"), "long"); fixture.notify(P("drag-timing"));
  fixture.set(P("drag-hover-delay-ms"), 900); fixture.notify(P("drag-hover-delay-ms"));
  assert.deepEqual(seen.slice(1), [["middleClickDeleteConfirm", false], ["dragHoverDelayMs", 1000]]);
  fixture.set(P("drag-timing"), "custom"); fixture.notify(P("drag-timing"));
  assert.deepEqual(seen.at(-1), ["dragHoverDelayMs", 900]);
  preferences.destroy();
});

test("the settings window offers each merged setting once, and none of the old ones", () => {
  const properties = rows.filter(row => row.property).map(row => row.property.replace("better-zen-folders.", ""));
  for (const merged of ["sticky", "middle-click-folder", "rename-on-double-click", "folder-url-pins", "drag-timing"])
    assert.equal(properties.filter(p => p === merged).length, 1, merged);
  for (const old of ["sticky-tabs-enabled", "sticky-folders-enabled", "middle-click-delete", "middle-click-delete-confirm",
    "double-click-rename", "folder-title-click-delay-ms", "folder-url-pins-enabled", "pin-new-folder-tab-urls",
    "drag-hover-delay-ms", "drag-destination-delay-ms", "drag-recollapse-delay-ms", "custom-palette-enabled",
    "drag-diagnostics-enabled", ...Array.from({length: 8}, (_, i) => `palette-${i + 1}`)])
    assert.ok(!properties.includes(old), old);
});
