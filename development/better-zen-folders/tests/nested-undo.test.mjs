import test from "node:test";
import assert from "node:assert/strict";

import {
  browserOtherNativeGroupCount,
  browserOtherSynchronizedWindowCount,
  browserUndoRegistry,
  canonicalizeFolderSnapshotsById,
  folderDeletionQuestion,
  nestedUndoEligibility,
  nestedUndoWouldRestore,
} from "../scripts/better-zen-folders.uc.mjs";
import { makeLazyDeletedGroupRestoreFixture } from "./fakes.mjs";

// Nested-folder undo, restore side (0.3.36): Firefox's closed record is left
// alone; the rebuild of the restored group also takes the loose subfolder tabs
// that Firefox's record of this deletion lists, matched by deletion token.


// --- A small fake sidebar: folders hold tabs and folders; `tabs` is recursive, as in Zen.

function makeTab(label, { attrs = [], pinned = true, ...rest } = {}) {
  return { localName: "tab", label, pinned, group: null, hasAttribute: name => attrs.includes(name), ...rest };
}

function makeFolder(id, children = [], extra = {}) {
  const folder = {
    id, label: id, isZenFolder: true, isConnected: true, group: null, children, ...extra,
    get tabs() {
      return this.children.flatMap(item => item.isZenFolder ? item.tabs : [item]);
    },
    get allItemsRecursive() {
      return this.children.flatMap(item => item.isZenFolder ? [item, ...item.allItemsRecursive] : [item]);
    },
  };
  for (const child of children) child.group = folder;
  return folder;
}

// Outer{A, Sub{B, Deep{C}, D}, E}
function deepTree() {
  const tabs = Object.fromEntries(["A", "B", "C", "D", "E"].map(label => [label, makeTab(label)]));
  const deep = makeFolder("deep", [tabs.C]);
  const sub = makeFolder("sub", [tabs.B, deep, tabs.D]);
  const outer = makeFolder("outer", [tabs.A, sub, tabs.E]);
  return { outer, sub, deep, tabs };
}


// --- Eligibility (used by the question): anything unusual is not promised.

test("0.3.36: nested undo acts only on a plain nested folder of pinned folder tabs", () => {
  const { outer, sub } = deepTree();
  const plan = nestedUndoEligibility(outer, {});
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.nested.map(({ tab }) => tab.label), ["B", "C", "D"]);
  assert.deepEqual(plan.subfolders.map(folder => folder.id), ["sub", "deep"]);
  assert.equal(nestedUndoEligibility(sub, {}).ok, true, "a subfolder with its own subfolder qualifies too");

  const cases = [
    ["not a folder", () => ({ ...deepTree().outer, isZenFolder: false })],
    ["live folder", () => Object.assign(deepTree().outer, { isLiveFolder: true })],
    ["no subfolders", () => makeFolder("flat", [makeTab("A")])],
    ["live subfolder", () => { const t = deepTree(); t.deep.isLiveFolder = true; return t.outer; }],
    ["split view", () => { const t = deepTree(); t.sub.children.push(Object.assign(makeTab("W"), { isSplitViewWrapper: true })); return t.outer; }],
    ["split view", () => { const t = deepTree(); t.tabs.B.splitview = {}; return t.outer; }],
    ["split view", () => {
      // Zen 1.25: the split is a tab group (not a folder) inside the subfolder.
      const t = deepTree();
      const split = { localName: "tab-group", isZenFolder: false, group: t.sub, hasAttribute: name => name === "split-view-group" };
      t.tabs.B.group = split;
      t.sub.children[0] = Object.assign(split, { tabs: [t.tabs.B] });
      return t.outer;
    }],
    ["tab kind", () => { const t = deepTree(); t.tabs.C.pinned = false; return t.outer; }],
    ["tab kind", () => { const t = deepTree(); t.tabs.D.hasAttribute = name => name === "zen-essential"; return t.outer; }],
    ["tab kind", () => { const t = deepTree(); t.tabs.B.hasAttribute = name => name === "zen-glance-tab"; return t.outer; }],
    ["tab kind", () => { const t = deepTree(); t.tabs.A.closing = true; return t.outer; }],
    ["no tabs in subfolders", () => {
      const empty = makeTab("blank", { attrs: ["zen-empty-tab"] });
      return makeFolder("outer", [makeTab("A"), makeFolder("sub", [empty])]);
    }],
    // Firefox then records no tab under the outer folder and builds no group.
    ["no tabs directly in the folder", () => makeFolder("outer", [makeFolder("sub", [makeTab("B"), makeTab("C")])])],
  ];
  for (const [reason, build] of cases) {
    assert.equal(nestedUndoEligibility(build(), { isSplitViewWrapper: item => item?.isSplitViewWrapper === true }).reason, reason);
  }
  assert.equal(nestedUndoEligibility(outer, { isSavedGroup: id => id === "outer" }).reason, "saved group");
  assert.equal(nestedUndoEligibility({ get isZenFolder() { throw new Error("gone"); } }).reason, "unreadable");
});

test("0.3.36: the question's promise also needs Firefox's undo list", () => {
  const { outer } = deepTree();
  assert.equal(nestedUndoWouldRestore(outer, {}), true);
  assert.equal(nestedUndoWouldRestore(outer, { undoEnabled: () => false }), false);
  assert.equal(nestedUndoWouldRestore(outer, { undoEnabled: () => { throw new Error("gone"); } }), false);
  assert.equal(nestedUndoWouldRestore(makeFolder("flat", [makeTab("A")]), {}), false);
});


// --- The restore step.

// Firefox's undo, as the mod sees it: every tab is announced (TabOpen) in one
// synchronous step, then the group is created; the rebuild runs later.
async function undoStep(fixture, { opened = [...fixture.tabs, ...fixture.looseTabs] } = {}) {
  for (const tab of opened) fixture.manager.noteOpenedTab({ target: tab });
  fixture.manager.captureNativeGroupCreate({ target: fixture.nativeGroup });
  await Promise.resolve();
  fixture.flushDeferred();
  await fixture.manager.queue;
}

const subTabIds = fixture => fixture.directTabIds("folder-sub");
const looseIds = fixture => fixture.looseRoot.items.map(tab => tab.id);
const setNote = (fixture, tab, mutate) => {
  const record = JSON.parse(fixture.adapters.sessionStore.getCustomTabValue(tab, "betterZenFolders.restore.v1"));
  mutate(record);
  fixture.adapters.sessionStore.setCustomTabValue(tab, "betterZenFolders.restore.v1", JSON.stringify(record));
};

test("0.3.36: undo rebuilds the subfolder from the loose tabs reopened with the folder", async () => {
  const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 2 });
  await undoStep(fixture);
  assert.deepEqual(fixture.realFolderIds(), ["folder-project", "folder-sub"]);
  assert.deepEqual(fixture.directTabIds("folder-project"), ["restored-1", "restored-2"]);
  assert.deepEqual(subTabIds(fixture), ["loose-1", "loose-2"]);
  assert.deepEqual(looseIds(fixture), []);
  assert.equal(fixture.folderCollapsed("folder-sub"), true);
  for (const tab of fixture.looseTabs) {
    assert.equal(tab.group.parentFolder.id, "folder-project");
    assert.equal(JSON.parse(fixture.restoreValue(tab)).placement.folderId, "folder-sub", "note refreshed");
    assert.equal(fixture.manager.handledEarlyRestores.has(tab), true, "their later SSTabRestoring is ignored");
  }
  assert.deepEqual(fixture.errors, []);
});

test("0.3.36: loose tabs not opened in the same step are left alone", async () => {
  const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 2 });
  // Opened in an earlier task (e.g. left loose by an earlier undo).
  for (const tab of fixture.looseTabs) fixture.manager.noteOpenedTab({ target: tab });
  await Promise.resolve();
  await undoStep(fixture, { opened: fixture.tabs });
  assert.deepEqual(fixture.realFolderIds(), ["folder-project"]);
  assert.deepEqual(looseIds(fixture), ["loose-1", "loose-2"]);
  assert.deepEqual(fixture.errors, []);
});

test("0.3.36: any doubt about one subfolder tab leaves them all loose, and the folder comes back as before", async () => {
  const doubts = {
    "already loaded": (fixture, tab) => { tab.sessionRestoring = false; },
    "in a group": (fixture, tab) => { tab.group = { id: "other" }; },
    "in a split view": (fixture, tab) => { tab.splitview = {}; },
    "closing": (fixture, tab) => { tab.closing = true; },
    "a duplicate": (fixture, tab) => { fixture.adapters.isDuplicateTab = candidate => candidate === tab; },
    "a broken note": (fixture, tab) => {
      fixture.adapters.sessionStore.setCustomTabValue(tab, "betterZenFolders.restore.v1", "{\"folder-project\":1}");
    },
    "another place for the folder": (fixture, tab) => setNote(fixture, tab, note => {
      note.folders.unshift({ ...note.folders[0], id: "folder-elsewhere", parentId: null });
      note.folders[1].parentId = "folder-elsewhere";
    }),
    "directly in the folder but loose": (fixture, tab) => setNote(fixture, tab, note => {
      note.folders.pop();
      note.placement.folderId = "folder-project";
    }),
    "a live subfolder": (fixture, tab) => setNote(fixture, tab, note => {
      note.folders[1].type = "live";
      note.folders[1].live = { providerType: "rss", serializedState: "{\"state\":{}}" };
    }),
    "the folder disagrees about where it lives": (fixture, tab) => setNote(fixture, tab, note => {
      note.folders[0].workspaceId = "workspace-other";
    }),
  };
  for (const [label, doubt] of Object.entries(doubts)) {
    const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 2 });
    doubt(fixture, fixture.looseTabs[1]);
    await undoStep(fixture);
    assert.deepEqual(fixture.realFolderIds(), ["folder-project"], label);
    assert.deepEqual(fixture.directTabIds("folder-project"), ["restored-1", "restored-2"], label);
    assert.equal(fixture.looseTabs.every(tab => tab.group?.id !== "folder-sub"), true, label);
    assert.equal(fixture.looseTabs.filter(tab => tab.parentNode === fixture.looseRoot).length, 2,
      `${label}: both still where Firefox reopened them`);
  }
});

test("0.3.36: a recorded subfolder tab whose note names another folder leaves them all loose", async () => {
  const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 2 });
  setNote(fixture, fixture.looseTabs[1], note => {
    note.folders = [{ ...note.folders[0], id: "folder-other" }];
    note.placement.folderId = "folder-other";
  });
  await undoStep(fixture);
  assert.deepEqual(fixture.realFolderIds(), ["folder-project"]);
  assert.deepEqual(looseIds(fixture), ["loose-1", "loose-2"]);
});

// --- Which tabs belong to this undo: Firefox's closed record and the tokens.

const assertAllLoose = (fixture, label, loose = ["loose-1", "loose-2"]) => {
  assert.deepEqual(fixture.realFolderIds(), ["folder-project"], label);
  assert.deepEqual(fixture.directTabIds("folder-project"), ["restored-1", "restored-2"], label);
  assert.deepEqual(looseIds(fixture), loose, label);
};

test("0.3.36: a separate restore in the same step is never taken, and stops the step (Codex 1)", async () => {
  // loose-3 is restored separately in the same call: its note names Sub too,
  // but Firefox's record of this deletion doesn't list it and it has no token.
  // It could be a recorded tab whose token went elsewhere, so nothing moves.
  const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 3 });
  const stranger = fixture.looseTabs[2];
  fixture.closedRecord(list => list.slice(0, -1));
  fixture.tokens.delete(stranger);
  await undoStep(fixture);
  assertAllLoose(fixture, "separate restore", ["loose-1", "loose-2", "loose-3"]);
  assert.deepEqual(fixture.errors, []);
});

test("0.3.36: a copy carrying a recorded tab's token and note never stands in for it (Codex, 8411f55)", async () => {
  // loose-3 (L) is a separately restored copy with loose-2's token and note;
  // loose-2 itself lost its token. 8411f55 moved L into Sub and left loose-2.
  for (const samePage of [false, true]) {
    const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 3 });
    const [, real, copy] = fixture.looseTabs;
    const store = fixture.adapters.sessionStore;
    const token = fixture.tokens.get(real);
    const note = store.getCustomTabValue(real, "betterZenFolders.restore.v1");
    fixture.closedRecord(list => list.slice(0, -1).map((item, index) => index === 3 ? { ...item, token } : item));
    fixture.tokens.set(copy, token);
    fixture.tokens.delete(real);
    store.setCustomTabValue(copy, "betterZenFolders.restore.v1", note);
    // With the same page, only the token-less recorded tab gives it away.
    if (samePage) fixture.urls.set(copy, "https://example.test/loose-2");
    await undoStep(fixture);
    assertAllLoose(fixture, `same page: ${samePage}`, ["loose-1", "loose-2", "loose-3"]);
  }
});

test("0.3.36: another tab in the window with a recorded token stops the step", async () => {
  // loose-3 wasn't reopened in this step but carries loose-1's token.
  const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 3 });
  fixture.closedRecord(list => list.slice(0, -1));
  fixture.tokens.set(fixture.looseTabs[2], fixture.tokens.get(fixture.looseTabs[0]));
  await undoStep(fixture, { opened: [...fixture.tabs, ...fixture.looseTabs.slice(0, 2)] });
  assertAllLoose(fixture, "token elsewhere", ["loose-1", "loose-2", "loose-3"]);
});

test("0.3.36: a tab of this deletion reopened on its own earlier doesn't stop the step", async () => {
  // As with Ctrl+Shift+T reopening one tab first (synced windows): Firefox took
  // loose-3 out of the record, and it kept its token.
  const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 3 });
  fixture.closedRecord(list => list.slice(0, -1));
  await undoStep(fixture, { opened: [...fixture.tabs, ...fixture.looseTabs.slice(0, 2)] });
  assert.deepEqual(subTabIds(fixture), ["loose-1", "loose-2"]);
  assert.deepEqual(looseIds(fixture), ["loose-3"]);
});

test("0.3.36: two undos of the same folder id in one step build nothing and keep every token (Codex, 8411f55 and 3bcd986)", async () => {
  // loose-3 and loose-4 belong to a second record with the same id (another
  // window's copy, undone in the same step): its own deletion and tokens.
  // 8411f55 erased its tokens; 3bcd986 still rebuilt Sub from this record.
  const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 4 });
  const store = fixture.adapters.sessionStore;
  const [first, , third, fourth] = fixture.looseTabs;
  fixture.tokens.set(third, "deletion-nonce-2:0");
  fixture.tokens.set(fourth, "deletion-nonce-2:1");
  fixture.closedRecord(list => list.slice(0, 4));
  fixture.otherRecords([[third, fourth].map((tab, index) => ({
    groupId: "folder-sub", url: `https://example.test/${tab.id}`,
    note: store.getCustomTabValue(tab, "betterZenFolders.restore.v1"), token: `deletion-nonce-2:${index}`,
  }))]);
  await undoStep(fixture);
  assertAllLoose(fixture, "two undos", ["loose-1", "loose-2", "loose-3", "loose-4"]);
  assert.equal(fixture.tokens.get(third), "deletion-nonce-2:0", "the second undo's tokens are left alone");
  assert.equal(fixture.tokens.get(fourth), "deletion-nonce-2:1");
  assert.equal(fixture.tokens.get(first), "deletion-nonce-1:2", "a refused step keeps its own tokens too");
});

test("0.3.36: a stranger carrying this deletion's token stops the whole step", async () => {
  for (const token of ["deletion-nonce-1:4", "deletion-nonce-1:3"]) {
    const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 3 });
    fixture.closedRecord(list => list.slice(0, -1));
    // An index the record lacks, or a copy of loose-2's.
    fixture.tokens.set(fixture.looseTabs[2], token);
    await undoStep(fixture);
    assertAllLoose(fixture, token, ["loose-1", "loose-2", "loose-3"]);
  }
});

test("0.3.36: anything missing from Firefox's record or the tabs moves nothing (Codex 2)", async () => {
  const cases = {
    "a recorded tab without a note": fixture => fixture.closedRecord(list =>
      list.map((item, index) => index === 2 ? { ...item, note: null } : item)),
    "a recorded tab without a token": fixture => fixture.closedRecord(list =>
      list.map((item, index) => index === 3 ? { ...item, token: null } : item)),
    "a token from another deletion": fixture => fixture.closedRecord(list =>
      list.map((item, index) => index === 3 ? { ...item, token: "deletion-nonce-2:3" } : item)),
    "the same token twice": fixture => fixture.closedRecord(list =>
      list.map((item, index) => index === 3 ? { ...item, token: list[2].token } : item)),
    "a recorded tab that didn't open": fixture => fixture.closedRecord(list =>
      [...list, { groupId: "folder-sub", note: list[2].note, token: "deletion-nonce-1:9" }]),
    "a tab's note changed since it was recorded": fixture => fixture.closedRecord(list =>
      list.map((item, index) => index === 2 ? { ...item, note: item.note.replace("\"Sub\"", "\"Sub2\"") } : item)),
    "a recorded page that differs from the tab's": fixture => fixture.closedRecord(list =>
      list.map((item, index) => index === 2 ? { ...item, url: "https://example.test/elsewhere" } : item)),
    "a recorded tab without a page": fixture => fixture.closedRecord(list =>
      list.map((item, index) => index === 2 ? { ...item, url: null } : item)),
    "a tab filed in the folder that came back loose": fixture => fixture.closedRecord(list =>
      list.map((item, index) => index === 2 ? { ...item, groupId: "folder-project" } : item)),
    "a subfolder tab filed under another folder": fixture => fixture.closedRecord(list =>
      list.map((item, index) => index === 2 ? { ...item, groupId: "folder-elsewhere" } : item)),
    "no record": fixture => fixture.closedRecord(() => null),
    "a reader that fails": fixture => fixture.closedRecord(() => { throw new Error("gone"); }),
  };
  for (const [label, change] of Object.entries(cases)) {
    const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 2 });
    change(fixture);
    await undoStep(fixture);
    assertAllLoose(fixture, label);
  }
});

test("0.3.36: another synced window's copy of the record, with its own token, doesn't get in the way", async () => {
  const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 2 });
  // The other window's copy: the same id and notes, its own tabs and deletion.
  const copy = () => [0, 1, 2, 3].map(index => ({
    groupId: index < 2 ? "folder-project" : "folder-sub",
    note: fixture.adapters.sessionStore.getCustomTabValue([...fixture.tabs, ...fixture.looseTabs][index], "betterZenFolders.restore.v1"),
    token: `deletion-nonce-2:${index}`,
  }));
  fixture.otherRecords([copy()]);
  await undoStep(fixture);
  assert.deepEqual(subTabIds(fixture), ["loose-1", "loose-2"]);
  assert.deepEqual(fixture.errors, []);
});

test("0.3.36: two records that both match leave the subfolder tabs loose", async () => {
  const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 2 });
  fixture.closedRecord(list => { fixture.otherRecords([list.map(item => ({ ...item }))]); return list; });
  await undoStep(fixture);
  assertAllLoose(fixture, "two matching records");
});

test("0.3.36: a matched step removes its tokens; a refused one leaves them (no record carries them any more)", async () => {
  for (const fail of [false, true]) {
    const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 2 });
    if (fail) fixture.closedRecord(list => list.map((item, index) => index === 2 ? { ...item, note: null } : item));
    await undoStep(fixture);
    const left = [...fixture.tabs, ...fixture.looseTabs].filter(tab => fixture.tokens.has(tab)).length;
    assert.equal(left, fail ? 4 : 0, `fail=${fail}`);
  }
});

test("0.3.36: a failed move puts every tab back where Firefox reopened it", async () => {
  // Moves: restored-1 (not last), then loose-1, then loose-2 fails.
  const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 2, failMoveAt: 3 });
  await undoStep(fixture);
  assert.deepEqual(fixture.realFolderIds(), []);
  assert.deepEqual(fixture.nativeTabIds(), ["restored-1", "restored-2"]);
  assert.deepEqual(looseIds(fixture).sort(), ["loose-1", "loose-2"]);
  assert.equal(fixture.nativeGroup.id, "folder-project");
});

test("0.3.36: the group's own tab moves last, so its removal is still awaited", async () => {
  const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 1, looseNested: 2 });
  // The subfolder tabs' slots sort after the group's tab.
  await undoStep(fixture);
  assert.deepEqual(fixture.realFolderIds(), ["folder-project", "folder-sub"]);
  assert.equal(fixture.tabGroupRemovedCount(), 1);
  assert.equal(fixture.nativeGroup.isConnected, true, "removal animation still to finish");
  assert.deepEqual(subTabIds(fixture), ["loose-1", "loose-2"]);
});

test("0.3.36: an unloaded mod stops noting opened tabs", async () => {
  const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 1, looseNested: 1 });
  fixture.manager.destroy();
  fixture.manager.noteOpenedTab({ target: fixture.looseTabs[0] });
  assert.equal(fixture.manager.openedTabs, null);
});

// --- Notes taken at different moments.

const snapshot = (id, extra = {}) => ({ id, parentId: null, slot: 0, previousId: null, nextId: null,
  workspaceId: "space", name: id, iconUrl: null, collapsed: false, saved: true, type: "regular", ...extra });
const entry = folders => ({ record: { version: 1, placement: { folderId: folders.at(-1).id, slot: 0, previousId: null, nextId: null }, folders } });

test("0.3.36: the snapshot most tabs carry wins, and each tab keeps its own path", () => {
  const outer = snapshot("outer");
  const fresh = snapshot("sub", { parentId: "outer", slot: 1, previousId: "a", nextId: "e", collapsed: true });
  const stale = snapshot("sub", { parentId: "outer", slot: 0, name: "old name" });
  const deep = snapshot("deep", { parentId: "sub", slot: 1 });
  // Firefox saved the "Leave page?" tab last, from an older copy of its note.
  const entries = [entry([outer]), entry([outer, fresh, deep]), entry([outer, { ...fresh }]), entry([outer]), entry([outer, stale])];
  const chosen = canonicalizeFolderSnapshotsById(entries);
  assert.deepEqual(chosen.get("sub"), fresh);
  assert.deepEqual(entries.map(({ record }) => record.folders.map(folder => folder.id)),
    [["outer"], ["outer", "sub", "deep"], ["outer", "sub"], ["outer"], ["outer", "sub"]], "paths unchanged");
  assert.equal(entries[4].record.folders[1].name, "sub", "the late tab gets the shared metadata");
  assert.equal(entries[4].record.placement.folderId, "sub", "and stays in its own folder");
});

test("0.3.36: with no majority the first-saved tab's snapshot wins", () => {
  const first = snapshot("outer", { name: "Work" });
  const second = snapshot("outer", { name: "Old work", color: "blue" });
  const entries = [entry([first]), entry([second])];
  assert.equal(canonicalizeFolderSnapshotsById(entries).get("outer").name, "Work");
  const reversed = [entry([second]), entry([first])];
  assert.equal(canonicalizeFolderSnapshotsById(reversed).get("outer").name, "Old work");
});

test("0.3.36: identical notes are left as they were", () => {
  const entries = [entry([snapshot("outer")]), entry([snapshot("outer")])];
  const records = entries.map(item => item.record);
  canonicalizeFolderSnapshotsById(entries);
  assert.equal(entries[0].record, records[0]);
  assert.equal(entries[1].record, records[1]);
});

test("0.3.36: conflicts about which folder it is still refuse", () => {
  const cases = [
    { parentId: "elsewhere" },
    { workspaceId: "other-space" },
    { type: "live", live: { providerType: "rss", serializedState: "{}" } },
  ];
  for (const change of cases) {
    assert.throws(() => canonicalizeFolderSnapshotsById([entry([snapshot("sub")]), entry([snapshot("sub", change)])]),
      /conflicting restored folder snapshots: sub/);
  }
  const live = snapshot("feed", { type: "live", live: { providerType: "rss", serializedState: "{\"state\":{}}" } });
  assert.throws(() => canonicalizeFolderSnapshotsById([entry([live]), entry([{ ...live, name: "renamed" }])]),
    /conflicting restored folder snapshots: feed/, "live folders keep the strict rule");
});


// --- The question.

const qTab = (group, empty = false) => ({ localName: "tab", group, hasAttribute: name => empty && name === "zen-empty-tab" });
// Work{Sub{b}, a}: the last tab sits directly in the folder.
function qTree({ lastInSub = false } = {}) {
  const work = { label: "Work", isZenFolder: true };
  const sub = { isZenFolder: true, group: work };
  const a = qTab(work);
  const b = qTab(sub);
  sub.tabs = [b];
  work.tabs = lastInSub ? [a, b] : [b, a];
  work.allItemsRecursive = lastInSub ? [a, sub, b] : [sub, b, a];
  return { work, sub, a, b };
}

test("0.3.36: the question promises subfolders only when undo will bring them back", () => {
  const { work } = qTree();
  let q = folderDeletionQuestion(work, { nestedUndo: () => true });
  assert.equal(q.text, "Delete “Work” and its 2 tabs? Right after deleting, Reopen Closed Tab (Ctrl+Shift+T) in this window brings it back with its subfolders.");
  q = folderDeletionQuestion(work, { nestedUndo: () => false });
  assert.match(q.text, /It has a subfolder, so Reopen Closed Tab \(Ctrl\+Shift\+T\) can’t bring it back as it was\.$/);
  q = folderDeletionQuestion(work, { nestedUndo: () => { throw new Error("gone"); } });
  assert.match(q.text, /can’t bring it back as it was/);

  // Work{Sub{b}, EmptySub{blank}, a}
  const two = qTree();
  const blank = qTab(null);
  const emptySub = { isZenFolder: true, group: two.work, tabs: [blank] };
  blank.group = emptySub;
  two.work.tabs = [two.b, blank, two.a];
  two.work.allItemsRecursive = [two.sub, two.b, emptySub, blank, two.a];
  const isSaveable = tab => tab !== blank;
  q = folderDeletionQuestion(two.work, { nestedUndo: () => true, isSaveable });
  assert.match(q.text, /Ctrl\+Shift\+T\) in this window brings it back with its subfolders, without its empty subfolder or the new tabs that have no page yet\.$/);
  // Work{EmptySub{blank}, a}
  const only = { label: "Work", isZenFolder: true };
  const a = qTab(only);
  const onlySub = { isZenFolder: true, group: only, tabs: [blank] };
  only.tabs = [blank, a];
  only.allItemsRecursive = [onlySub, blank, a];
  q = folderDeletionQuestion(only, { nestedUndo: () => true, isSaveable });
  assert.match(q.text, /\? Reopen Closed Tab \(Ctrl\+Shift\+T\) brings it back, but not its subfolders: their tabs have no page to keep\.$/);
  q = folderDeletionQuestion(only, { nestedUndo: () => true, isSaveable, otherWindows: 1 });
  assert.match(q.text, /\? With other Zen windows open, Reopen Closed Tab \(Ctrl\+Shift\+T\) and its entry under History › Recently Closed Tabs may bring back only part of it, or nothing\./);
});

test("0.3.36: when every kept tab sits in a subfolder, the question promises no undo", () => {
  // Work{Sub{b, c}}: Firefox files no tab under Work, so it builds no folder to
  // reopen and lists the tabs one by one. The same when Work's own tab is blank.
  const work = { label: "Work", isZenFolder: true };
  const sub = { isZenFolder: true, group: work };
  const b = qTab(sub), c = qTab(sub);
  sub.tabs = [b, c];
  work.tabs = [b, c];
  work.allItemsRecursive = [sub, b, c];
  const expected = "Delete “Work” and its 2 tabs? All its tabs are in subfolders, so Reopen Closed Tab (Ctrl+Shift+T) can’t bring it back. Its tabs stay listed under History › Recently Closed Tabs.";
  for (const nestedUndo of [() => true, () => false]) {
    assert.equal(folderDeletionQuestion(work, { nestedUndo }).text, expected);
  }
  const blank = qTab(work);
  work.tabs = [blank, b, c];
  work.allItemsRecursive = [blank, sub, b, c];
  // The blank tab sits directly in Work, so "all its tabs" would be untrue (Codex, dd426d2).
  assert.equal(folderDeletionQuestion(work, { nestedUndo: () => true, isSaveable: tab => tab !== blank }).text,
    "Delete “Work” and its 3 tabs? All the tabs Zen keeps are in subfolders, so Reopen Closed Tab (Ctrl+Shift+T) can’t bring it back. Its tabs stay listed under History › Recently Closed Tabs.");
});

test("0.3.36: when the folder's last kept tab sits in a subfolder, the question names Recently Closed", () => {
  // Ctrl+Shift+T then asks Firefox for the subfolder's group, which it never
  // recorded, and reopens nothing.
  const { work, a } = qTree({ lastInSub: true });
  const expected = "Delete “Work” and its 2 tabs? Right after deleting, its entry under History › Recently Closed Tabs brings it back with its subfolders.";
  assert.equal(folderDeletionQuestion(work, { nestedUndo: () => true }).text, expected);
  // A blank last tab isn't kept, so the last *kept* tab decides.
  const tail = qTab(work);
  work.tabs = [...work.tabs.slice(0, 1), work.tabs[1], tail];
  work.allItemsRecursive = [...work.allItemsRecursive, tail];
  assert.match(folderDeletionQuestion(work, { nestedUndo: () => true, isSaveable: tab => tab !== tail }).text,
    /its entry under History › Recently Closed Tabs brings it back with its subfolders, without the new tabs/);
  assert.ok(a);
});

test("0.3.36: with other synced windows open the question promises no single step", () => {
  // Zen's sync leaves empty copies in Recently Closed; which entry works varies.
  const { work } = qTree();
  for (const otherWindows of [1, 2]) {
    const q = folderDeletionQuestion(work, { nestedUndo: () => true, otherWindows });
    assert.equal(q.text, "Delete “Work” and its 2 tabs? With other Zen windows open, Reopen Closed Tab (Ctrl+Shift+T) and its entry under History › Recently Closed Tabs may bring back only part of it, or nothing. Its tabs stay listed there.");
  }
  assert.match(folderDeletionQuestion(work, { nestedUndo: () => false, otherWindows: 1 }).text,
    /can’t bring it back as it was\.$/, "the warning is unchanged");
  const flat = { label: "Flat", isZenFolder: true, allItemsRecursive: [] };
  flat.tabs = [qTab(flat)];
  assert.match(folderDeletionQuestion(flat, { otherWindows: 1 }).text, /Reopen Closed Tab \(Ctrl\+Shift\+T\) brings it back\.$/,
    "flat folders keep main's wording");
});

test("0.3.36: other synced windows are counted without SessionStore's window marker", () => {
  const sync = {};
  const host = { gZenWindowSync: sync, gZenWorkspaces: { privateWindowOrDisabled: false } };
  const peer = { gZenWindowSync: sync, gZenWorkspaces: { privateWindowOrDisabled: false } };
  const unsynced = { gZenWorkspaces: { privateWindowOrDisabled: false } };
  const privateWin = { gZenWindowSync: sync, gZenWorkspaces: { privateWindowOrDisabled: true } };
  const closed = { gZenWindowSync: sync, closed: true };
  let windows = [host];
  host.Services = { wm: { getEnumerator: () => windows[Symbol.iterator]() } };
  assert.equal(browserOtherSynchronizedWindowCount(host), 0);
  windows = [host, peer, unsynced, privateWin, closed];
  assert.equal(browserOtherSynchronizedWindowCount(host), 1);
  host.PrivateBrowsingUtils = { isWindowPrivate: win => win === host };
  assert.equal(browserOtherSynchronizedWindowCount(host), 0);
  delete host.PrivateBrowsingUtils;
  let syncOn = false;
  host.Services.prefs = { getBoolPref: (name, fallback) => name === "zen.window-sync.enabled" ? syncOn : fallback };
  assert.equal(browserOtherSynchronizedWindowCount(host), 0, "window sync turned off: no peers");
  syncOn = true;
  assert.equal(browserOtherSynchronizedWindowCount(host), 1);
  host.Services.wm.getEnumerator = () => { throw new Error("gone"); };
  assert.equal(browserOtherSynchronizedWindowCount(host), 1);
});

// --- Revision 4 (Codex held 3bcd986).

test("0.3.36: an unload just after the subfolder is built leaves no empty folders", async () => {
  const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 2 });
  const place = fixture.adapters.placeFolder;
  fixture.adapters.placeFolder = (folder, parent, placement) => {
    place(folder, parent, placement);
    // The mod unloads in the gap after the subfolder's path is complete.
    if (folder.id === "folder-sub") queueMicrotask(() => fixture.manager.destroy());
  };
  await undoStep(fixture);
  assert.deepEqual(fixture.realFolderIds(), [], "every folder the step built is removed");
  assert.deepEqual(fixture.nativeTabIds(), ["restored-1", "restored-2"]);
  assert.deepEqual(looseIds(fixture), ["loose-1", "loose-2"]);
});

test("0.3.36: a copy never stands in for a recorded tab that lost both its values (Codex, 3bcd986)", async () => {
  // loose-2 (B) lost its token and note; loose-3 (L), opened in the same step,
  // carries B's token, note and page. 3bcd986 moved L into Sub and left B loose.
  const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 3 });
  const [, real, copy] = fixture.looseTabs;
  const store = fixture.adapters.sessionStore;
  const token = fixture.tokens.get(real);
  const note = store.getCustomTabValue(real, "betterZenFolders.restore.v1");
  fixture.closedRecord(list => list.slice(0, -1).map((item, index) => index === 3 ? { ...item, token, note } : item));
  fixture.tokens.set(copy, token);
  store.setCustomTabValue(copy, "betterZenFolders.restore.v1", note);
  fixture.urls.set(copy, "https://example.test/loose-2");
  fixture.tokens.delete(real);
  store.deleteCustomTabValue(real, "betterZenFolders.restore.v1");
  await undoStep(fixture);
  assertAllLoose(fixture, "both values lost", ["loose-1", "loose-2", "loose-3"]);
});

test("0.3.36: another undo of the same folder in any window builds nothing (Codex, 3bcd986)", async () => {
  // 3bcd986 rebuilt Sub and Deep in one window while the other window's undo
  // of the same folder ran, leaving empty copies.
  const cases = {
    "its group was already open (and gone by the move)": fixture => {
      let calls = 0;
      fixture.otherNativeGroups(() => (calls++ === 0 ? 1 : 0));
    },
    "its group opened after this one": fixture => {
      let calls = 0;
      fixture.otherNativeGroups(() => (calls++ === 0 ? 0 : 1));
    },
    "it took another record seen when this group opened": fixture => {
      const store = fixture.adapters.sessionStore;
      const peer = [{ groupId: "folder-project", url: "https://example.test/peer",
        note: store.getCustomTabValue(fixture.tabs[0], "betterZenFolders.restore.v1"), token: "deletion-nonce-2:0" }];
      fixture.otherRecords([peer]);
      const read = fixture.adapters.readClosedGroupRecords;
      let calls = 0;
      fixture.adapters.readClosedGroupRecords = group => {
        const list = read(group);
        return calls++ === 0 ? list : list.filter(record => record !== peer);
      };
    },
  };
  for (const [label, change] of Object.entries(cases)) {
    const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 2 });
    change(fixture);
    await undoStep(fixture);
    assertAllLoose(fixture, label);
    assert.equal(fixture.tokens.get(fixture.looseTabs[0]), "deletion-nonce-1:2", `${label}: tokens kept`);
  }
});

test("0.3.36: with no peer-group check available nothing is built", async () => {
  const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 2 });
  delete fixture.adapters.countOtherNativeGroups;
  await undoStep(fixture);
  assertAllLoose(fixture, "no check");
});

test("0.3.36: other native groups with the folder's id are counted in every open window", () => {
  const group = { id: "outer" };
  const host = { gBrowser: { tabGroups: [group, { id: "outer", isZenFolder: true }, { id: "other" }] } };
  const peer = { gBrowser: { tabGroups: [{ id: "outer" }, { id: "outer", isZenFolder: true }] } };
  const closed = { closed: true, gBrowser: { tabGroups: [{ id: "outer" }] } };
  assert.equal(browserOtherNativeGroupCount(host, group), 0, "no window list: this window only");
  host.Services = { wm: { getEnumerator: () => [host, peer, closed][Symbol.iterator]() } };
  assert.equal(browserOtherNativeGroupCount(host, group), 1, "folders and closed windows don't count");
  host.gBrowser.tabGroups.push({ id: "outer" });
  assert.equal(browserOtherNativeGroupCount(host, group), 2);
  assert.equal(browserOtherNativeGroupCount(host, { id: "" }), 1, "no id: treated as a peer");
});

// --- Revision 5 (Codex held dd426d2).

test("0.3.36: an undo of the same folder in another window that is still under way stops this one (Codex, dd426d2)", async () => {
  // Window 1's undo has already given its group a temporary id and is waiting
  // for the group's removal, so no other group carries the folder's id. dd426d2
  // let window 2's undo of the same folder build Sub meanwhile.
  const registry = new Map();
  const first = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 2, undoRegistry: registry, holdNativeRemoval: true });
  const second = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 2, undoRegistry: registry });
  for (const tab of [...first.tabs, ...first.looseTabs]) first.manager.noteOpenedTab({ target: tab });
  first.manager.captureNativeGroupCreate({ target: first.nativeGroup });
  await Promise.resolve();
  first.flushDeferred();
  await first.waitForNativeShellEmpty();
  assert.notEqual(first.nativeGroup.id, "folder-project", "window 1's group has its temporary id");
  await undoStep(second);
  assertAllLoose(second, "window 2");
  assert.deepEqual(first.realFolderIds(), ["folder-project", "folder-sub"], "window 1 goes on");
});

test("0.3.36: two undos of the same folder that start together both build nothing (Codex, dd426d2)", async () => {
  const registry = new Map();
  const fixtures = [0, 1].map(() => makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 2, undoRegistry: registry }));
  for (const fixture of fixtures) {
    for (const tab of [...fixture.tabs, ...fixture.looseTabs]) fixture.manager.noteOpenedTab({ target: tab });
    fixture.manager.captureNativeGroupCreate({ target: fixture.nativeGroup });
  }
  await Promise.resolve();
  for (const fixture of fixtures) fixture.flushDeferred();
  for (const fixture of fixtures) await fixture.manager.queue;
  fixtures.forEach((fixture, index) => assertAllLoose(fixture, `window ${index + 1}`));
  assert.equal(registry.size, 0, "both undos leave the registry when they settle");
});

test("0.3.36: a settled undo, rolled back or not, leaves the registry, and a later undo works", async () => {
  const registry = new Map();
  const failed = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 2, undoRegistry: registry, failMoveAt: 1 });
  await undoStep(failed);
  assert.equal(registry.size, 0, "rolled back");
  const later = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 2, undoRegistry: registry });
  await undoStep(later);
  assert.deepEqual(subTabIds(later), ["loose-1", "loose-2"]);
  assert.equal(registry.size, 0);
});

test("0.3.36: one of two identical peer records vanishing stops the step (Codex, dd426d2)", async () => {
  // Two synced windows' copies can be identical; dd426d2 compared a set of
  // record contents, so the remaining copy hid the vanished one.
  const fixture = makeLazyDeletedGroupRestoreFixture({ tabCount: 2, looseNested: 2 });
  const store = fixture.adapters.sessionStore;
  const peer = () => [{ groupId: "folder-project", url: "https://example.test/peer",
    note: store.getCustomTabValue(fixture.tabs[0], "betterZenFolders.restore.v1"), token: "deletion-nonce-2:0" }];
  const [one, two] = [peer(), peer()];
  fixture.otherRecords([one, two]);
  const read = fixture.adapters.readClosedGroupRecords;
  let calls = 0;
  fixture.adapters.readClosedGroupRecords = group => {
    const list = read(group);
    return calls++ === 0 ? list : list.filter(record => record !== two);
  };
  await undoStep(fixture);
  assertAllLoose(fixture, "one copy gone");
});

test("0.3.36: every window's copy of the mod finds the same undo registry", () => {
  const first = {}, second = {}, later = {};
  let windows = [first, second];
  for (const win of [first, second, later]) win.Services = { wm: { getEnumerator: () => windows[Symbol.iterator]() } };
  const shared = browserUndoRegistry(first);
  assert.equal(browserUndoRegistry(second), shared);
  windows = [second, later];
  assert.equal(browserUndoRegistry(later), shared, "found through any open window after the first closes");
  const alone = {};
  assert.equal(browserUndoRegistry(alone), browserUndoRegistry(alone), "no window list: its own map, kept");
});
