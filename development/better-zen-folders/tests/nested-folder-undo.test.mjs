import test from "node:test";
import assert from "node:assert/strict";

import {
  FolderRestoreManager,
  clearDanglingClosedGroupPointer,
  planNestedFolderUndo,
} from "../scripts/better-zen-folders.uc.mjs";
import { makeLazyDeletedGroupRestoreFixture } from "./fakes.mjs";

const RESTORE_LAST = "History:RestoreLastClosedTabOrWindowOrSession";
const UNDO_CLOSE = "History:UndoCloseTab";
const KEY = "betterZenFolders.restore.v1";

// Valid records of this mod for a folder "folder-project" with a subfolder
// "folder-sub", taken from the restore fixture.
function records() {
  const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 1 });
  const direct = JSON.parse(fixture.restoreValue(fixture.tabs[0]));
  const nested = JSON.parse(JSON.stringify(direct));
  nested.folders.push({ ...nested.folders[0], id: "folder-sub", parentId: "folder-project", name: "Sub", slot: 3, previousId: null, nextId: null });
  nested.placement = { folderId: "folder-sub", slot: 0, previousId: null, nextId: null };
  return { direct: JSON.stringify(direct), nested: JSON.stringify(nested) };
}
const REC = records();
const closedTab = (closedId, groupId, raw) => ({ closedId, closedInTabGroupId: groupId, state: { extData: raw ? { [KEY]: raw } : {} } });
const nestedGroup = () => ({
  id: "folder-project",
  tabs: [closedTab(2, "folder-project", REC.direct), closedTab(3, "folder-sub", REC.nested)],
});

// Firefox 1.25.1b data shapes: a deleted folder with a subfolder is one closed
// group; each closed tab names only its direct folder (closedInTabGroupId).
function makeStore({
  pointer = "folder-sub",
  groups = null,
  actions = [{ type: "tab", closedId: 1 }, { type: "tab", closedId: 3 }],
  tabWindow = undefined,
  privateHost = false,
  undo = null,
  saved = [],
} = {}) {
  const calls = [];
  const host = { gBrowser: { tabs: [], removeTab: (tab, options) => {
    calls.push(["remove", tab.id, options?.skipSessionStore === true]);
    host.gBrowser.tabs.splice(host.gBrowser.tabs.indexOf(tab), 1);
  } } };
  const state = { pointer, groups: groups ?? [nestedGroup()] };
  host.SessionStore = {
    LAST_ACTION_CLOSED_TAB: "tab",
    getLastClosedTabGroupId: () => state.pointer,
    getClosedTabGroups: options => { calls.push(["groups", options]); return state.groups; },
    getWindowForTabClosedId: (closedId, includePrivate) => {
      calls.push(["window", closedId, includePrivate]);
      return tabWindow === undefined ? host : tabWindow;
    },
    getSavedTabGroup: id => saved.includes(id) ? { id } : null,
    get lastClosedActions() { return [...actions]; },
    popLastClosedAction: () => { calls.push(["pop"]); return actions.pop(); },
    resetLastClosedTabCount: () => { calls.push(["reset"]); state.pointer = null; },
    undoCloseTabGroup: (source, id, target) => {
      calls.push(["undo", id, source === host, target === host]);
      if (undo) return undo(host, state);
      host.gBrowser.tabs.push({ id: `${id}-tab` });
      state.groups = state.groups.filter(group => group.id !== id);
      return {};
    },
  };
  host.PrivateBrowsingUtils = { isWindowPrivate: win => privateHost && win === host };
  return { host, calls, state };
}

const commandEvent = id => ({ target: { id } });
const actionCalls = calls => calls.filter(call => ["undo", "pop", "reset", "remove"].includes(call[0]));

test("0.3.33: Ctrl+Shift+T reopens a nested folder of this mod whole, and clears Firefox's stale pointer", () => {
  const { host, calls, state } = makeStore();
  const plan = planNestedFolderUndo(host, commandEvent(RESTORE_LAST));
  assert.equal(plan?.groupId, "folder-project");
  assert.deepEqual(plan.expected, [REC.direct, REC.nested]);
  assert.deepEqual(actionCalls(calls), [], "planning changes nothing");
  const result = plan.run();
  // SessionStore forgets the group's undo actions itself; the mod never pops.
  assert.deepEqual(actionCalls(calls), [["undo", "folder-project", true, true], ["reset"]]);
  assert.deepEqual(result.tabs.map(tab => tab.id), ["folder-project-tab"]);
  assert.equal(state.pointer, null);
});

test("0.3.33: only the shortcut is taken over; the History menu stays Zen's", () => {
  assert.equal(planNestedFolderUndo(makeStore().host, commandEvent(UNDO_CLOSE)), null);
  assert.equal(planNestedFolderUndo(makeStore().host, commandEvent("cmd_close")), null);
});

test("0.3.33: a tab closed after the folder: the folder is found by the exact newest closed tab", () => {
  // Closing another tab clears the pointer; after that tab is reopened, the
  // newest action is the folder's tab again.
  assert.equal(planNestedFolderUndo(makeStore({ pointer: null }).host, commandEvent(RESTORE_LAST))?.groupId, "folder-project");
  // The newest action is an ordinary closed tab: Zen's.
  assert.equal(planNestedFolderUndo(makeStore({ actions: [{ type: "tab", closedId: 99 }] }).host, commandEvent(RESTORE_LAST)), null);
  assert.equal(planNestedFolderUndo(makeStore({ actions: [{ type: "window", closedId: 3 }] }).host, commandEvent(RESTORE_LAST)), null);
  assert.equal(planNestedFolderUndo(makeStore({ actions: [] }).host, commandEvent(RESTORE_LAST)), null);
  // The same for a folder of this mod without subfolders, which Zen would
  // otherwise bring back one tab at a time.
  const flat = { id: "folder-project", tabs: [closedTab(2, "folder-project", REC.direct), closedTab(3, "folder-project", REC.direct)] };
  assert.equal(planNestedFolderUndo(makeStore({ pointer: null, groups: [flat] }).host, commandEvent(RESTORE_LAST))?.groupId, "folder-project");
});

test("0.3.33: anything the mod isn't certain about stays Zen's", () => {
  const plan = options => planNestedFolderUndo(makeStore(options).host, commandEvent(RESTORE_LAST));
  // A plain native group: no record of this mod (users without nested folders).
  assert.equal(plan({ pointer: null, groups: [{ id: "g", tabs: [closedTab(2, "g"), closedTab(3, "g")] }] }), null);
  // A folder without subfolders: Firefox brings it back itself.
  assert.equal(plan({ pointer: "folder-project", groups: [{ id: "folder-project", tabs: [closedTab(3, "folder-project", REC.direct)] }] }), null);
  // One tab without a record, or a record that disagrees with Firefox.
  assert.equal(plan({ groups: [{ id: "folder-project", tabs: [closedTab(2, "folder-project"), closedTab(3, "folder-sub", REC.nested)] }] }), null);
  assert.equal(plan({ groups: [{ id: "folder-project", tabs: [closedTab(2, "folder-project", REC.direct), closedTab(3, "other-sub", REC.nested)] }] }), null);
  // Records whose snapshots of the same folder conflict.
  const renamed = JSON.parse(REC.nested); renamed.folders[0].name = "Renamed elsewhere";
  assert.equal(plan({ groups: [{ id: "folder-project", tabs: [closedTab(2, "folder-project", REC.direct), closedTab(3, "folder-sub", JSON.stringify(renamed))] }] }), null);
  // The tab was closed in another window.
  assert.equal(plan({ tabWindow: {} }), null);
  assert.equal(plan({ tabWindow: null }), null);
  // Firefox points at something unrelated.
  assert.equal(plan({ pointer: "elsewhere" }), null);
  // A missing SessionStore API.
  assert.equal(planNestedFolderUndo({ SessionStore: {}, gBrowser: {} }, commandEvent(RESTORE_LAST)), null);
});

test("0.3.33: the group is found by the action's exact closedId, not by a reused subfolder id", () => {
  const older = { id: "older", tabs: [closedTab(7, "folder-sub", REC.nested)] };
  const { host } = makeStore({ groups: [older, nestedGroup()] });
  assert.equal(planNestedFolderUndo(host, commandEvent(RESTORE_LAST))?.groupId, "folder-project");
});

test("0.3.33: private windows are looked up only from a private window", () => {
  const ordinary = makeStore();
  planNestedFolderUndo(ordinary.host, commandEvent(RESTORE_LAST));
  assert.ok(ordinary.calls.some(call => call[0] === "window" && call[2] === false));
  const inPrivate = makeStore({ privateHost: true });
  assert.equal(planNestedFolderUndo(inPrivate.host, commandEvent(RESTORE_LAST))?.groupId, "folder-project");
  assert.ok(inPrivate.calls.some(call => call[0] === "window" && call[2] === true));
});

test("0.3.33: a failed reopen takes back any half-made tabs and leaves the group, action and pointer", () => {
  // Nothing reopened.
  const none = makeStore({ undo: () => { throw new Error("Tab group not found in source"); } });
  assert.throws(() => planNestedFolderUndo(none.host, commandEvent(RESTORE_LAST)).run(), /not found/);
  assert.deepEqual(actionCalls(none.calls), [["undo", "folder-project", true, true]]);
  assert.equal(none.state.pointer, "folder-sub");
  // One tab appeared before the call threw, and the group is still closed: no
  // duplicate on the next try.
  const partial = makeStore({ undo: win => { win.gBrowser.tabs.push({ id: "half" }); throw new Error("fault"); } });
  partial.host.gBrowser.tabs.push({ id: "existing" });
  assert.throws(() => planNestedFolderUndo(partial.host, commandEvent(RESTORE_LAST)).run(), /fault/);
  assert.deepEqual(actionCalls(partial.calls), [["undo", "folder-project", true, true], ["remove", "half", true]]);
  assert.deepEqual(partial.host.gBrowser.tabs.map(tab => tab.id), ["existing"]);
  assert.equal(partial.state.pointer, "folder-sub");
  assert.equal(partial.state.groups.length, 1);
});

test("0.3.33: tabs that reopened before Zen threw (no group of its own) count once the group is consumed", () => {
  const { host, calls } = makeStore({
    undo: (win, state) => {
      win.gBrowser.tabs.push({ id: "a" }, { id: "b" });
      state.groups = [];
      throw new TypeError("group is null");
    },
  });
  const result = planNestedFolderUndo(host, commandEvent(RESTORE_LAST)).run();
  assert.deepEqual(result.tabs.map(tab => tab.id), ["a", "b"]);
  assert.deepEqual(actionCalls(calls), [["undo", "folder-project", true, true], ["reset"]]);
});

test("0.3.33: a pointer that names no closed or saved group is cleared before Zen's own undo", () => {
  // For example after the folder came back from the Recently Closed list.
  const dangling = makeStore({ actions: [{ type: "tab", closedId: 1 }], groups: [] });
  assert.equal(clearDanglingClosedGroupPointer(dangling.host, commandEvent(RESTORE_LAST)), true);
  assert.equal(dangling.state.pointer, null);
  // Left alone: a real closed group here, a saved group, no pointer, other commands.
  const real = makeStore({ pointer: "folder-project" });
  assert.equal(clearDanglingClosedGroupPointer(real.host, commandEvent(RESTORE_LAST)), false);
  assert.equal(clearDanglingClosedGroupPointer(makeStore({ pointer: "s", groups: [], saved: ["s"] }).host, commandEvent(RESTORE_LAST)), false);
  assert.equal(clearDanglingClosedGroupPointer(makeStore({ pointer: null }).host, commandEvent(RESTORE_LAST)), false);
  assert.equal(clearDanglingClosedGroupPointer(makeStore({ groups: [] }).host, commandEvent(UNDO_CLOSE)), false);
  assert.equal(clearDanglingClosedGroupPointer(makeStore({ groups: [], actions: [{ type: "window", closedId: 1 }] }).host, commandEvent(RESTORE_LAST)), false);
});

test("0.3.33: the restore manager takes over the command only when there is a plan", () => {
  const ran = [];
  const batches = [];
  const cleared = [];
  const plans = [null, { run: () => { ran.push("run"); return { groupId: "outer", tabs: ["t1"], expected: ["r"] }; } }];
  const manager = new FolderRestoreManager({
    planNestedFolderUndo: () => plans.shift(),
    clearDanglingClosedGroupPointer: () => cleared.push("checked"),
  });
  manager.adoptRestoredFolderBatch = (...args) => { batches.push(args); return Promise.resolve(true); };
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
  assert.deepEqual(cleared, ["checked"], "without a plan only a dangling pointer is checked");
  const second = event();
  assert.equal(manager.captureNestedFolderUndo(second), true);
  assert.equal(second.prevented && second.stopped, true);
  assert.deepEqual(ran, ["run"]);
  assert.deepEqual(batches, [["outer", ["t1"], ["r"]]]);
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
  fixture.expected = () => fixture.tabs.map(tab => fixture.restoreValue(tab));
  return fixture;
}
const entryOf = (fixture, tabs = fixture.tabs) => ({ groupId: "folder-project", tabs, expected: tabs.map(tab => fixture.restoreValue(tab)) });

test("0.3.33: a reopened folder takes back its subfolder's tabs from the same batch, nested as before", async () => {
  const fixture = makeSubfolderRestoreFixture();
  assert.equal(await fixture.manager.restoreNativeGroup(fixture.nativeGroup, { batch: entryOf(fixture) }), true);
  assert.deepEqual(fixture.realFolderIds(), ["folder-project", "folder-sub"]);
  assert.deepEqual(fixture.directTabIds("folder-project"), ["restored-1", "restored-2"]);
  assert.deepEqual(fixture.directTabIds("folder-sub"), ["restored-3"]);
  assert.equal(fixture.tabs[2].group.parentFolder.id, "folder-project");
  assert.equal(fixture.tabGroupRemovedCount(), 1, "the emptied native group still finishes natively");
  assert.deepEqual(fixture.errors, []);
});

test("0.3.33: a pending tab outside the batch is never adopted; without a batch nothing is", async () => {
  const fixture = makeSubfolderRestoreFixture();
  assert.equal(await fixture.manager.restoreNativeGroup(fixture.nativeGroup, { batch: entryOf(fixture, fixture.tabs.slice(0, 2)) }), true);
  assert.deepEqual(fixture.realFolderIds(), ["folder-project"]);
  assert.equal(fixture.tabs[2].group, null);
  const plain = makeSubfolderRestoreFixture();
  assert.equal(await plain.restoreNativeGroup(), true);
  assert.equal(plain.tabs[2].group, null);
});

test("0.3.33: a batch tab that already finished loading still goes back into its subfolder", async () => {
  const fixture = makeSubfolderRestoreFixture();
  fixture.tabs[2].sessionRestoring = false;
  fixture.tabs[0].sessionRestoring = false;
  assert.equal(await fixture.manager.restoreNativeGroup(fixture.nativeGroup, { batch: entryOf(fixture) }), true);
  assert.deepEqual(fixture.directTabIds("folder-sub"), ["restored-3"]);
  assert.deepEqual(fixture.directTabIds("folder-project"), ["restored-1", "restored-2"]);
  assert.deepEqual(fixture.errors, []);
});

test("0.3.33: a batch tab the user closed meanwhile is skipped without a false failure", async () => {
  const fixture = makeSubfolderRestoreFixture({ tabCount: 4, looseIndexes: [2, 3] });
  const entry = entryOf(fixture);
  fixture.tabs[3].isConnected = false;
  assert.equal(await fixture.manager.restoreNativeGroup(fixture.nativeGroup, { batch: entry }), true);
  assert.deepEqual(fixture.directTabIds("folder-sub"), ["restored-3"]);
  assert.deepEqual(fixture.errors, []);
});

test("0.3.33: tabs that don't match the saved records rebuild nothing beyond Zen's own group", async () => {
  const fixture = makeSubfolderRestoreFixture();
  const entry = entryOf(fixture);
  entry.expected[2] = "something else";
  assert.equal(await fixture.manager.restoreNativeGroup(fixture.nativeGroup, { batch: entry }), true);
  assert.deepEqual(fixture.realFolderIds(), ["folder-project"]);
  assert.equal(fixture.tabs[2].group, null);
  assert.equal(fixture.errors.length, 1);
  assert.match(String(fixture.errors[0]), /don't match/);
});

test("0.3.33: a conflicting record leaves only that tab loose; valid subfolder tabs still come back", async () => {
  const fixture = makeSubfolderRestoreFixture({ tabCount: 4, looseIndexes: [2, 3], conflicting: [2] });
  assert.equal(await fixture.manager.restoreNativeGroup(fixture.nativeGroup, { batch: entryOf(fixture) }), true);
  assert.deepEqual(fixture.directTabIds("folder-sub"), ["restored-4"]);
  assert.equal(fixture.tabs[2].group, null);
  assert.ok(fixture.errors.some(error => /conflicting restored folder snapshots/.test(String(error))));
});

test("0.3.33: a folder whose tabs were all in subfolders is rebuilt from the batch when Zen makes no group", async () => {
  const fixture = makeSubfolderRestoreFixture({ looseIndexes: [0, 1, 2] });
  fixture.nativeGroup.isConnected = false;
  const pending = fixture.manager.adoptRestoredFolderBatch("folder-project", fixture.tabs, fixture.expected());
  // A tab that starts restoring meanwhile waits for the batch.
  const early = fixture.manager.restoreTab({ target: fixture.tabs[1] });
  assert.equal(await pending, true);
  assert.equal(await early, true);
  assert.deepEqual(fixture.realFolderIds(), ["folder-project", "folder-sub"]);
  assert.deepEqual(fixture.directTabIds("folder-sub"), ["restored-1", "restored-2", "restored-3"]);
  assert.equal(fixture.idReleaseCount(), 0, "no native group id to release");
  assert.deepEqual(fixture.errors, []);
  assert.equal(fixture.manager.folderBatches().size, 0, "a finished batch is forgotten");
});

test("0.3.33: a batch for a pending native group is handed to that group's conversion", async () => {
  const fixture = makeSubfolderRestoreFixture();
  assert.equal(fixture.manager.captureNativeGroupCreate({ target: fixture.nativeGroup }), true);
  const adopted = fixture.manager.adoptRestoredFolderBatch("folder-project", fixture.tabs, fixture.expected());
  for (const callback of fixture.deferredCallbacks()) callback();
  assert.equal(await adopted, true);
  assert.deepEqual(fixture.directTabIds("folder-sub"), ["restored-3"]);
  assert.deepEqual(fixture.errors, []);
});

test("0.3.33: a batch cut short by unloading the mod is finished by the next copy", async () => {
  const fixture = makeSubfolderRestoreFixture({ looseIndexes: [0, 1, 2] });
  fixture.nativeGroup.isConnected = false;
  const windowStore = new Map();
  fixture.adapters.folderBatchStore = () => windowStore;
  const first = fixture.manager.adoptRestoredFolderBatch("folder-project", fixture.tabs, fixture.expected());
  fixture.manager.destroy();
  assert.equal(await first, false);
  assert.deepEqual(fixture.realFolderIds(), []);
  assert.equal(windowStore.size, 1, "the unfinished batch stays with the window");
  const second = new FolderRestoreManager(fixture.adapters);
  second.recoverFolderBatches();
  await windowStore.get("folder-project") && new Promise(resolve => setTimeout(resolve, 0));
  for (let i = 0; i < 20 && windowStore.size; i++) await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(fixture.realFolderIds(), ["folder-project", "folder-sub"]);
  assert.deepEqual(fixture.directTabIds("folder-sub"), ["restored-1", "restored-2", "restored-3"]);
  assert.equal(windowStore.size, 0);
  second.destroy();
});
