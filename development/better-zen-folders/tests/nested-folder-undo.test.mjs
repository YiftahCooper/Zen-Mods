import test from "node:test";
import assert from "node:assert/strict";

import { FolderRestoreManager, planNestedFolderUndo } from "../scripts/better-zen-folders.uc.mjs";
import { makeLazyDeletedGroupRestoreFixture } from "./fakes.mjs";

const RESTORE_LAST = "History:RestoreLastClosedTabOrWindowOrSession";
const UNDO_CLOSE = "History:UndoCloseTab";

// Firefox 1.25.1b data shapes: a deleted folder with a subfolder is one closed
// group; each closed tab names only its direct folder (closedInTabGroupId), and
// the window's last closed group comes from the last tab saved.
function makeStore({ lastId = "sub", groups = null, lastClosedId = 3 } = {}) {
  const calls = [];
  const actions = [{ type: "tab", closedId: 1 }, { type: "tab", closedId: lastClosedId }];
  const store = {
    LAST_ACTION_CLOSED_TAB: "tab",
    getLastClosedTabGroupId: () => lastId,
    getClosedTabGroups: options => { calls.push(["groups", options]); return groups ?? [{
      id: "outer",
      tabs: [
        { closedId: 2, closedInTabGroupId: "outer" },
        { closedId: 3, closedInTabGroupId: "sub" },
      ],
    }]; },
    get lastClosedActions() { return [...actions]; },
    popLastClosedAction: () => { calls.push(["pop"]); return actions.pop(); },
    undoCloseTabGroup: (source, id, target) => { calls.push(["undo", id, source === host, target === host]); },
  };
  const host = { SessionStore: store };
  return { host, store, calls };
}

const commandEvent = id => ({ target: { id } });

test("0.3.33: Reopen Closed Tab reopens the outer folder when Firefox points at a subfolder", () => {
  const { host, calls } = makeStore();
  const plan = planNestedFolderUndo(host, commandEvent(RESTORE_LAST));
  assert.equal(plan?.groupId, "outer");
  assert.deepEqual(calls.filter(call => call[0] !== "groups"), [], "planning changes nothing");
  assert.deepEqual(calls[0][1], { sourceWindow: host, closedTabsFromAllWindows: false, closedTabsFromClosedWindows: false });
  plan.run();
  assert.deepEqual(calls.slice(1), [["pop"], ["undo", "outer", true, true]]);
});

test("0.3.33: the History menu's Reopen Closed Tab redirects without popping the shortcut's action", () => {
  const { host, calls } = makeStore();
  planNestedFolderUndo(host, commandEvent(UNDO_CLOSE)).run();
  assert.deepEqual(calls.slice(1), [["undo", "outer", true, true]]);
});

test("0.3.33: Firefox keeps every case it can already handle", () => {
  // A saved group (a flat folder, or the outer folder itself) is left native.
  assert.equal(planNestedFolderUndo(makeStore({ lastId: "outer" }).host, commandEvent(RESTORE_LAST)), null);
  // No last closed group: plain closed tabs.
  assert.equal(planNestedFolderUndo(makeStore({ lastId: null }).host, commandEvent(RESTORE_LAST)), null);
  // The last close action is something else (for example a window): native.
  assert.equal(planNestedFolderUndo(makeStore({ lastClosedId: 99 }).host, commandEvent(RESTORE_LAST)), null);
  // An unknown group id that no closed folder contains.
  assert.equal(planNestedFolderUndo(makeStore({ lastId: "elsewhere" }).host, commandEvent(RESTORE_LAST)), null);
  // Other commands and a missing SessionStore API.
  assert.equal(planNestedFolderUndo(makeStore().host, commandEvent("cmd_close")), null);
  assert.equal(planNestedFolderUndo({ SessionStore: {} }, commandEvent(RESTORE_LAST)), null);
});

test("0.3.33: the restore manager takes over the command only when there is a plan", () => {
  const ran = [];
  const plans = [null, { run: () => ran.push("run") }];
  const manager = new FolderRestoreManager({ planNestedFolderUndo: () => plans.shift() });
  const event = () => {
    const record = { prevented: false, stopped: false };
    return Object.assign(record, {
      target: { id: RESTORE_LAST },
      preventDefault() { record.prevented = true; },
      stopImmediatePropagation() { record.stopped = true; },
    });
  };
  const first = event();
  assert.equal(manager.captureNestedFolderUndo(first), false);
  assert.equal(first.prevented || first.stopped, false);
  const second = event();
  assert.equal(manager.captureNestedFolderUndo(second), true);
  assert.equal(second.prevented && second.stopped, true);
  assert.deepEqual(ran, ["run"]);
  manager.destroy();
  plans.push({ run: () => ran.push("late") });
  assert.equal(manager.captureNestedFolderUndo(event()), false, "an unloaded mod leaves the command alone");
});

// Detach one restored tab from the native group, as Firefox does with a
// subfolder's tabs, and give its record a subfolder inside the outer folder.
function makeSubfolderRestoreFixture({ looseIndexes = [2], conflicting = false } = {}) {
  const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 3 });
  fixture.adapters.getFolderAncestors = folder => {
    const ancestors = [];
    for (let parent = folder.parentFolder; parent; parent = parent.parentFolder) ancestors.push(parent);
    return ancestors;
  };
  for (const index of looseIndexes) {
    const tab = fixture.tabs[index];
    fixture.nativeGroup.tabs.splice(fixture.nativeGroup.tabs.indexOf(tab), 1);
    tab.group = null;
    tab.parentNode = null;
    fixture.mutateRestoreRecord(index, record => {
      const root = record.folders[0];
      if (conflicting) root.name = "Renamed elsewhere";
      record.folders.push({ ...root, id: "folder-sub", parentId: root.id, name: "Sub", slot: 3, previousId: null, nextId: null });
      record.placement = { folderId: "folder-sub", slot: 0, previousId: null, nextId: null };
    });
  }
  return fixture;
}

test("0.3.33: a reopened folder takes back its subfolder's loose tabs, nested as before", async () => {
  const fixture = makeSubfolderRestoreFixture();
  assert.equal(await fixture.restoreNativeGroup(), true);
  assert.deepEqual(fixture.realFolderIds(), ["folder-project", "folder-sub"]);
  assert.deepEqual(fixture.directTabIds("folder-project"), ["restored-1", "restored-2"]);
  assert.deepEqual(fixture.directTabIds("folder-sub"), ["restored-3"]);
  assert.equal(fixture.tabs[2].group.id, "folder-sub");
  assert.equal(fixture.tabs[2].group.parentFolder.id, "folder-project");
  assert.equal(fixture.tabGroupRemovedCount(), 1, "the emptied native group still finishes natively");
  const refreshed = JSON.parse(fixture.restoreValue(fixture.tabs[2]));
  assert.deepEqual(refreshed.folders.map(folder => folder.id), ["folder-project", "folder-sub"]);
  assert.deepEqual(fixture.errors, []);
});

test("0.3.33: loose tabs that don't belong to this folder, or aren't being restored, stay put", async () => {
  const fixture = makeSubfolderRestoreFixture();
  fixture.tabs[2].sessionRestoring = false;
  assert.equal(await fixture.restoreNativeGroup(), true);
  assert.deepEqual(fixture.realFolderIds(), ["folder-project"]);
  assert.equal(fixture.tabs[2].group, null);

  const other = makeSubfolderRestoreFixture();
  other.mutateRestoreRecord(2, record => {
    record.folders = record.folders.slice(1).map(folder => ({ ...folder, parentId: null }));
  });
  assert.equal(await other.restoreNativeGroup(), true);
  assert.equal(other.tabs[2].group, null, "a record outside this folder is not adopted");
});

test("0.3.33: a conflicting record leaves the subfolder tab loose and still restores the folder", async () => {
  const fixture = makeSubfolderRestoreFixture({ conflicting: true });
  assert.equal(await fixture.restoreNativeGroup(), true);
  assert.deepEqual(fixture.realFolderIds(), ["folder-project"]);
  assert.deepEqual(fixture.directTabIds("folder-project"), ["restored-1", "restored-2"]);
  assert.equal(fixture.tabs[2].group, null);
  assert.equal(fixture.errors.length, 1);
});
