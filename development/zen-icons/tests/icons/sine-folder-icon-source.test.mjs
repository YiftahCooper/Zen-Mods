import assert from "node:assert/strict";
import test from "node:test";

import { folderLucideSourceForStoredValue, folderSelectionValueForRecord } from "../../src/zen-icons-sine/folder-icon-source.mjs";

const environment = {
  profileDir: "/profile",
  joinPath: (...parts) => parts.join("/"),
  toFileURL: (filePath) => `file://${filePath}`,
};

test("keeps Sine Lucide sources on chrome:// so the folder icon gets the theme colour", () => {
  assert.equal(
    folderSelectionValueForRecord(
      {
        id: "lucide:briefcase",
        provider: "lucide",
        source:
          "chrome://sine/content/zen-icons-local/lucide/briefcase.svg",
      },
      environment,
    ),
    "chrome://sine/content/zen-icons-local/lucide/briefcase.svg",
  );
});

test("maps Lucide folder icons saved as file:// URLs back to chrome://", () => {
  assert.equal(
    folderLucideSourceForStoredValue("file:///home/user/.zen/abc.default/chrome/sine-mods/zen-icons-local/lucide/briefcase.svg"),
    "chrome://sine/content/zen-icons-local/lucide/briefcase.svg",
  );
  assert.equal(
    folderLucideSourceForStoredValue("file:///C:/Users/Some%20One/AppData/Roaming/zen/Profiles/abc/chrome/sine-mods/zen-icons-local/lucide/book-open.svg"),
    "chrome://sine/content/zen-icons-local/lucide/book-open.svg",
  );
});

test("leaves every other folder icon value alone", () => {
  for (const value of [
    "", null, undefined,
    "chrome://sine/content/zen-icons-local/lucide/briefcase.svg",
    "file:///profile/zen-icon-packs/Pack/icon.png",
    "file:///profile/chrome/sine-mods/zen-icons-local/lucide/../../evil.svg",
    "file:///profile/chrome/sine-mods/zen-icons-local/custom/Pack/icon.png",
    "chrome://browser/skin/zen-icons/selectable/folder.svg",
    "data:image/svg+xml,<svg/>",
  ]) {
    assert.equal(folderLucideSourceForStoredValue(value), null, String(value));
  }
});

test("migrates legacy custom sources to the persistent root without the SVG fragment", () => {
  assert.equal(
    folderSelectionValueForRecord(
      {
        id: "custom:My%20Icons:Sports/football.png",
        provider: "custom",
        source:
          "chrome://sine/content/zen-icons-local/custom/My%20Icons/Sports/football.png#zen-icon.svg",
      },
      environment,
    ),
    "file:///profile/zen-icon-packs/My Icons/Sports/football.png",
  );
});

test('persistent chrome artwork maps to the same external file for native folders',()=>{
  assert.equal(folderSelectionValueForRecord({provider:'custom',source:'chrome://zen-icons-custom/content/Pack/icon.png#zen-icon.svg'},environment),'file:///profile/zen-icon-packs/Pack/icon.png');
});

test("uses portable custom IDs when Zen supports resolving them", () => {
  assert.equal(
    folderSelectionValueForRecord(
      {
        id: "custom:My%20Icons:Sports/football.png",
        provider: "custom",
        source:
          "chrome://sine/content/zen-icons-local/custom/My%20Icons/Sports/football.png#zen-icon.svg",
      },
      { ...environment, supportsCustomIconIds: true },
    ),
    "custom:My%20Icons:Sports/football.png",
  );
});

test("leaves Zen's native icon sources unchanged", () => {
  assert.equal(
    folderSelectionValueForRecord(
      {
        id: "zen:folder.svg",
        provider: "zen",
        source: "chrome://browser/skin/zen-icons/selectable/folder.svg",
      },
      environment,
    ),
    "chrome://browser/skin/zen-icons/selectable/folder.svg",
  );
});
