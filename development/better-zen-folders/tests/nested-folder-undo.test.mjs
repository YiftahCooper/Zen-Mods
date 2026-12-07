import test from "node:test";
import assert from "node:assert/strict";

import { FolderRestoreManager, planNestedFolderUndo } from "../scripts/better-zen-folders.uc.mjs";
import { makeLazyDeletedGroupRestoreFixture } from "./fakes.mjs";

const RESTORE_LAST = "History:RestoreLastClosedTabOrWindowOrSession";
const UNDO_CLOSE = "History:UndoCloseTab";

// Firefox 1.25.1b data shapes: a deleted folder with a subfolder is one closed
// group; each closed tab names only its direct folder (closedInTabGroupId), and
// the window's last closed group comes from the last tab saved, or is cleared
// when another tab closes after it.
function makeStore({
  pointer = "sub",
  groups = null,
  actions = [{ type: "tab", closedId: 1 }, { type: "tab", closedId: 3 }],
  sourceWindow = undefined,
  privateWindows = new Set(),
  utils = true,
  undo = null,
} = {}) {
  const calls = [];
  const host = { gBrowser: { tabs: [] } };
  const state = { pointer };
  const store = {
    LAST_ACTION_CLOSED_TAB: "tab",
    getLastClosedTabGroupId: win => { calls.push(["pointer", win === host]); return state.pointer; },
    getClosedTabGroups: options => { calls.push(["groups", options]); return groups ?? [{
      id: "outer",
      tabs: [
        { closedId: 2, closedInTabGroupId: "outer" },
        { closedId: 3, closedInTabGroupId: "sub" },
      ],
    }]; },
    getWindowForTabClosedId: (closedId, includePrivate) => {
      calls.push(["window", closedId, includePrivate]);
      return sourceWindow === undefined ? host : sourceWindow;
    },
    get lastClosedActions() { return [...actions]; },
    popLastClosedAction: () => { calls.push(["pop"]); return actions.pop(); },
    resetLastClosedTabCount: win => { calls.push(["reset", win === host]); state.pointer = null; },
    undoCloseTabGroup: (source, id, target) => {
      calls.push(["undo", id, source === host, target === host]);
      if (undo) return undo(host);
      host.gBrowser.tabs.push({ id: `${id}-tab` });
      return {};
    },
  };
  host.SessionStore = store;
  if (utils) host.PrivateBrowsingUtils = { isWindowPrivate: win => privateWindows.has(win) };
  return { host, store, calls, state };
}

const commandEvent = id => ({ target: { id } });
const actionCalls = calls => calls.filter(call => ["undo", "pop", "reset"].includes(call[0]));

test("0.3.33: Reopen Closed Tab reopens the whole folder when Firefox points at a subfolder", () => {
  const { host, calls, state } = makeStore();
  const plan = planNestedFolderUndo(host, commandEvent(RESTORE_LAST));
  assert.equal(plan?.groupId, "outer");
  assert.deepEqual(actionCalls(calls), [], "planning changes nothing");
  assert.ok(calls.some(call => call[0] === "window" && call[1] === 3 && call[2] === false),
    "the newest action's closedId names the window, without private windows from an ordinary one");
  const result = plan.run();
  // SessionStore forgets the group's undo actions itself; the mod never pops.
  assert.deepEqual(actionCalls(calls), [["undo", "outer", true, true], ["reset", true]]);
  assert.deepEqual(result.tabs.map(tab => tab.id), ["outer-tab"]);
  assert.equal(state.pointer, null, "the stale subfolder pointer can't swallow the next undo");
});

test("0.3.33: the History menu's Reopen Closed Tab follows the window's pointer", () => {
  const { host, calls } = makeStore();
  planNestedFolderUndo(host, commandEvent(UNDO_CLOSE)).run();
  assert.deepEqual(actionCalls(calls), [["undo", "outer", true, true], ["reset", true]]);
  // With no pointer, the menu reopens single tabs natively.
  assert.equal(planNestedFolderUndo(makeStore({ pointer: null }).host, commandEvent(UNDO_CLOSE)), null);
});

test("0.3.33: a tab closed after the folder doesn't break the folder's one-step undo", () => {
  // Closing another tab clears Firefox's pointer. After that tab is reopened,
  // the newest action is the folder's tab again: reopen the whole folder.
  const nested = makeStore({ pointer: null });
  assert.equal(planNestedFolderUndo(nested.host, commandEvent(RESTORE_LAST))?.groupId, "outer");
  const flat = makeStore({
    pointer: null,
    groups: [{ id: "flat", tabs: [{ closedId: 2, closedInTabGroupId: "flat" }, { closedId: 3, closedInTabGroupId: "flat" }] }],
  });
  assert.equal(planNestedFolderUndo(flat.host, commandEvent(RESTORE_LAST))?.groupId, "flat");
});

test("0.3.33: the group is found by the action's exact closedId, not by a reused subfolder id", () => {
  const { host } = makeStore({
    groups: [
      { id: "older", tabs: [{ closedId: 7, closedInTabGroupId: "sub" }] },
      { id: "newer", tabs: [{ closedId: 2, closedInTabGroupId: "newer" }, { closedId: 3, closedInTabGroupId: "sub" }] },
    ],
  });
  assert.equal(planNestedFolderUndo(host, commandEvent(RESTORE_LAST))?.groupId, "newer");
});

test("0.3.33: Firefox keeps every case it can already handle", () => {
  // A folder without subfolders that Firefox points at.
  const flat = { id: "flat", tabs: [{ closedId: 3, closedInTabGroupId: "flat" }] };
  assert.equal(planNestedFolderUndo(makeStore({ pointer: "flat", groups: [flat] }).host, commandEvent(RESTORE_LAST)), null);
  assert.equal(planNestedFolderUndo(makeStore({ pointer: "flat", groups: [flat] }).host, commandEvent(UNDO_CLOSE)), null);
  // The newest action is a plain closed tab, or a window, or there is none.
  assert.equal(planNestedFolderUndo(makeStore({ actions: [{ type: "tab", closedId: 99 }] }).host, commandEvent(RESTORE_LAST)), null);
  assert.equal(planNestedFolderUndo(makeStore({ actions: [{ type: "window", closedId: 3 }] }).host, commandEvent(RESTORE_LAST)), null);
  assert.equal(planNestedFolderUndo(makeStore({ actions: [] }).host, commandEvent(RESTORE_LAST)), null);
  // Firefox points at something unrelated (for example a saved group).
  assert.equal(planNestedFolderUndo(makeStore({ pointer: "elsewhere" }).host, commandEvent(RESTORE_LAST)), null);
  assert.equal(planNestedFolderUndo(makeStore({ pointer: "elsewhere" }).host, commandEvent(UNDO_CLOSE)), null);
  // The tab's window is gone.
  assert.equal(planNestedFolderUndo(makeStore({ sourceWindow: null }).host, commandEvent(RESTORE_LAST)), null);
  // Other commands and a missing SessionStore API.
  assert.equal(planNestedFolderUndo(makeStore().host, commandEvent("cmd_close")), null);
  assert.equal(planNestedFolderUndo({ SessionStore: {} }, commandEvent(RESTORE_LAST)), null);
});

test("0.3.33: private and ordinary windows never mix", () => {
  const other = {};
  // Another ordinary window's folder may come back here; a private one may not.
  assert.equal(planNestedFolderUndo(makeStore({ sourceWindow: other }).host, commandEvent(RESTORE_LAST))?.groupId, "outer");
  const fromPrivate = makeStore({ sourceWindow: other, privateWindows: new Set([other]) });
  assert.equal(planNestedFolderUndo(fromPrivate.host, commandEvent(RESTORE_LAST)), null);
  // From a private window, private windows are searched too.
  const inPrivate = makeStore();
  inPrivate.host.PrivateBrowsingUtils = { isWindowPrivate: win => win === inPrivate.host };
  assert.equal(planNestedFolderUndo(inPrivate.host, commandEvent(RESTORE_LAST))?.groupId, "outer");
  assert.ok(inPrivate.calls.some(call => call[0] === "window" && call[2] === true));
  const toOrdinary = makeStore({ sourceWindow: other });
  toOrdinary.host.PrivateBrowsingUtils = { isWindowPrivate: win => win === toOrdinary.host };
  assert.equal(planNestedFolderUndo(toOrdinary.host, commandEvent(RESTORE_LAST)), null);
  // Without PrivateBrowsingUtils only this window's own folders qualify.
  assert.equal(planNestedFolderUndo(makeStore({ sourceWindow: other, utils: false }).host, commandEvent(RESTORE_LAST)), null);
  assert.equal(planNestedFolderUndo(makeStore({ utils: false }).host, commandEvent(RESTORE_LAST))?.groupId, "outer");
});

test("0.3.33: a failure before anything reopens leaves the undo action and pointer alone", () => {
  const { host, calls, state } = makeStore({ undo: () => { throw new Error("Tab group not found in source"); } });
  const plan = planNestedFolderUndo(host, commandEvent(RESTORE_LAST));
  assert.throws(() => plan.run(), /Tab group not found/);
  assert.deepEqual(actionCalls(calls), [["undo", "outer", true, true]]);
  assert.equal(state.pointer, "sub");
});

test("0.3.33: tabs that reopened before Zen threw (no group of its own) are still returned", () => {
  const { host, calls } = makeStore({
    undo: win => {
      win.gBrowser.tabs.push({ id: "a" }, { id: "b" });
      throw new TypeError("group is null");
    },
  });
  host.gBrowser.tabs.push({ id: "existing" });
  const result = planNestedFolderUndo(host, commandEvent(RESTORE_LAST)).run();
  assert.deepEqual(result.tabs.map(tab => tab.id), ["a", "b"]);
  assert.match(String(result.error), /group is null/);
  assert.deepEqual(actionCalls(calls), [["undo", "outer", true, true], ["reset", true]]);
});

test("0.3.33: the restore manager takes over the command only when there is a plan", () => {
  const ran = [];
  const batches = [];
  const plans = [null, { run: () => { ran.push("run"); return { groupId: "outer", tabs: ["t1"] }; } }];
  const manager = new FolderRestoreManager({ planNestedFolderUndo: () => plans.shift() });
  manager.adoptRestoredFolderBatch = (groupId, tabs) => { batches.push([groupId, tabs]); return Promise.resolve(true); };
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
  assert.deepEqual(batches, [["outer", ["t1"]]], "the reopened tabs are handed to the folder rebuild");
  manager.destroy();
  plans.push({ run: () => ran.push("late") });
  assert.equal(manager.captureNestedFolderUndo(event()), false, "an unloaded mod leaves the command alone");
});

// Detach restored tabs from the native group, as Firefox does with a
// subfolder's tabs, and give their records a subfolder inside the outer folder.
function makeSubfolderRestoreFixture({ looseIndexes = [2], conflicting = [], tabCount = 3 } = {}) {
  const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount });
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
      if (conflicting.includes(index)) root.name = "Renamed elsewhere";
      record.folders.push({ ...root, id: "folder-sub", parentId: root.id, name: "Sub", slot: 3, previousId: null, nextId: null });
      record.placement = { folderId: "folder-sub", slot: index, previousId: null, nextId: null };
    });
  }
  return fixture;
}

test("0.3.33: a reopened folder takes back its subfolder's tabs from the same batch, nested as before", async () => {
  const fixture = makeSubfolderRestoreFixture();
  assert.equal(await fixture.manager.restoreNativeGroup(fixture.nativeGroup, { batch: fixture.tabs }), true);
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

test("0.3.33: a pending tab from another restore is never adopted, even with a matching record", async () => {
  // Same record and still pending, but not part of this reopening.
  const fixture = makeSubfolderRestoreFixture();
  assert.equal(await fixture.manager.restoreNativeGroup(fixture.nativeGroup, { batch: fixture.tabs.slice(0, 2) }), true);
  assert.deepEqual(fixture.realFolderIds(), ["folder-project"]);
  assert.equal(fixture.tabs[2].group, null);
  // Without a batch (a group reopened some other way) nothing is adopted either.
  const plain = makeSubfolderRestoreFixture();
  assert.equal(await plain.restoreNativeGroup(), true);
  assert.equal(plain.tabs[2].group, null);
});

test("0.3.33: loose tabs of the batch that aren't restoring or belong elsewhere stay put", async () => {
  const fixture = makeSubfolderRestoreFixture();
  fixture.tabs[2].sessionRestoring = false;
  assert.equal(await fixture.manager.restoreNativeGroup(fixture.nativeGroup, { batch: fixture.tabs }), true);
  assert.deepEqual(fixture.realFolderIds(), ["folder-project"]);
  assert.equal(fixture.tabs[2].group, null);

  const other = makeSubfolderRestoreFixture();
  other.mutateRestoreRecord(2, record => {
    record.folders = record.folders.slice(1).map(folder => ({ ...folder, parentId: null }));
  });
  assert.equal(await other.manager.restoreNativeGroup(other.nativeGroup, { batch: other.tabs }), true);
  assert.equal(other.tabs[2].group, null, "a record outside this folder is not adopted");
});

test("0.3.33: a conflicting record leaves only that tab loose; valid subfolder tabs still come back", async () => {
  const fixture = makeSubfolderRestoreFixture({ tabCount: 4, looseIndexes: [2, 3], conflicting: [2] });
  assert.equal(await fixture.manager.restoreNativeGroup(fixture.nativeGroup, { batch: fixture.tabs }), true);
  assert.deepEqual(fixture.realFolderIds(), ["folder-project", "folder-sub"]);
  assert.deepEqual(fixture.directTabIds("folder-project"), ["restored-1", "restored-2"]);
  assert.deepEqual(fixture.directTabIds("folder-sub"), ["restored-4"]);
  assert.equal(fixture.tabs[2].group, null);
  assert.equal(fixture.errors.length, 1);
  assert.match(String(fixture.errors[0]), /conflicting restored folder snapshots/);
});

test("0.3.33: a folder whose tabs were all in subfolders is rebuilt from the batch when Zen makes no group", async () => {
  const fixture = makeSubfolderRestoreFixture({ looseIndexes: [0, 1, 2] });
  // Zen created no native group for the outer folder.
  fixture.nativeGroup.isConnected = false;
  assert.equal(await fixture.manager.adoptRestoredFolderBatch("folder-project", fixture.tabs), true);
  assert.deepEqual(fixture.realFolderIds(), ["folder-project", "folder-sub"]);
  assert.deepEqual(fixture.directTabIds("folder-project"), []);
  assert.deepEqual(fixture.directTabIds("folder-sub"), ["restored-1", "restored-2", "restored-3"]);
  assert.equal(fixture.tabs[0].group.parentFolder.id, "folder-project");
  assert.equal(fixture.idReleaseCount(), 0, "no native group id to release");
  assert.deepEqual(fixture.errors, []);
});

test("0.3.33: a tab that starts restoring meanwhile waits for its batch instead of restoring twice", async () => {
  const fixture = makeSubfolderRestoreFixture({ looseIndexes: [0, 1, 2] });
  fixture.nativeGroup.isConnected = false;
  const batch = fixture.manager.adoptRestoredFolderBatch("folder-project", fixture.tabs);
  const early = fixture.manager.restoreTab({ target: fixture.tabs[1] });
  assert.equal(await early, true);
  assert.equal(await batch, true);
  assert.deepEqual(fixture.directTabIds("folder-sub"), ["restored-1", "restored-2", "restored-3"]);
  assert.deepEqual(fixture.errors, []);
});

test("0.3.33: a batch for a pending native group is handed to that group's conversion", async () => {
  const fixture = makeSubfolderRestoreFixture();
  assert.equal(fixture.manager.captureNativeGroupCreate({ target: fixture.nativeGroup }), true);
  const adopted = fixture.manager.adoptRestoredFolderBatch("folder-project", fixture.tabs);
  for (const callback of fixture.deferredCallbacks()) callback();
  assert.equal(await adopted, true);
  assert.deepEqual(fixture.realFolderIds(), ["folder-project", "folder-sub"]);
  assert.deepEqual(fixture.directTabIds("folder-sub"), ["restored-3"]);
  assert.deepEqual(fixture.errors, []);
});

test("0.3.33: a folder reopened another way takes back exactly the subfolder tabs saved with it", async () => {
  // For example from the Recently Closed list: no batch from the mod's undo,
  // but the closed group's saved records name its subfolder tabs.
  const fixture = makeSubfolderRestoreFixture({ tabCount: 4, looseIndexes: [2, 3] });
  // Tab 4 is an older pending tab with a record into the same subfolder.
  fixture.mutateRestoreRecord(3, record => { record.placement.slot = 9; });
  const saved = fixture.restoreValue(fixture.tabs[2]);
  fixture.adapters.closedGroupCompanionRecords = id => id === "folder-project" ? [saved] : null;
  assert.equal(fixture.manager.captureNativeGroupCreate({ target: fixture.nativeGroup }), true);
  const pending = fixture.manager.pendingNativeGroupRestores.get(fixture.nativeGroup).promise;
  for (const callback of fixture.deferredCallbacks()) callback();
  assert.equal(await pending, true);
  assert.deepEqual(fixture.directTabIds("folder-sub"), ["restored-3"]);
  assert.equal(fixture.tabs[3].group, null, "a pending tab that wasn't saved with this folder stays put");
  assert.deepEqual(fixture.errors, []);
});
