import test from "node:test";
import assert from "node:assert/strict";

import { folderDeletionQuestion } from "../scripts/better-zen-folders.uc.mjs";
import { makeFolderHeaderMiddleClickFixture } from "./fakes.mjs";

const settle = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

function deferredAnswers() {
  const asked = [];
  const answers = [];
  return {
    asked,
    confirm: folder => new Promise(resolve => { asked.push(folder.id); answers.push(resolve); }),
    answer: value => answers.shift()(value),
  };
}

test("0.3.32: a folder-header middle-click asks first and deletes only after Delete Folder", async () => {
  const q = deferredAnswers();
  const fixture = makeFolderHeaderMiddleClickFixture({ confirmFolderDelete: q.confirm });
  const event = fixture.middleClick();
  await settle();
  assert.equal(event.defaultPrevented, true);
  assert.equal(event.propagationStopped, true);
  assert.deepEqual(q.asked, ["leaf"]);
  assert.deepEqual(fixture.deletedFolderIds(), []);
  q.answer(true);
  await settle();
  assert.deepEqual(fixture.deletedFolderIds(), ["leaf"]);
  assert.deepEqual(fixture.errors, []);
});

test("0.3.32: Cancel keeps the folder", async () => {
  const q = deferredAnswers();
  const fixture = makeFolderHeaderMiddleClickFixture({ confirmFolderDelete: q.confirm });
  fixture.middleClick();
  await settle();
  q.answer(false);
  await settle();
  assert.deepEqual(fixture.deletedFolderIds(), []);
});

test("0.3.32: only one question at a time; extra middle-clicks are swallowed", async () => {
  const q = deferredAnswers();
  const fixture = makeFolderHeaderMiddleClickFixture({ confirmFolderDelete: q.confirm });
  fixture.middleClick();
  await settle();
  const second = fixture.middleClick();
  await settle();
  assert.equal(second.defaultPrevented, true);
  assert.deepEqual(q.asked, ["leaf"]);
  q.answer(true);
  await settle();
  assert.deepEqual(fixture.deletedFolderIds(), ["leaf"]);
  fixture.middleClick();
  await settle();
  assert.deepEqual(q.asked, ["leaf", "leaf"], "a new question after the first is answered");
});

test("0.3.32: unloading the mod while the question is open deletes nothing", async () => {
  const q = deferredAnswers();
  const fixture = makeFolderHeaderMiddleClickFixture({ confirmFolderDelete: q.confirm });
  fixture.middleClick();
  await settle();
  fixture.manager.generation++;
  q.answer(true);
  await settle();
  assert.deepEqual(fixture.deletedFolderIds(), []);
});

test("0.3.32: Ask Before Deleting off deletes at once, as before", async () => {
  const q = deferredAnswers();
  const fixture = makeFolderHeaderMiddleClickFixture({
    confirmFolderDelete: q.confirm,
    middleClickDeleteConfirm: false,
  });
  const event = fixture.middleClick();
  await fixture.flushAsyncDeletion();
  assert.deepEqual(q.asked, []);
  assert.deepEqual(fixture.deletedFolderIds(), ["leaf"]);
  assert.equal(event.defaultPrevented, true);
});

test("0.3.32: middle-click deletion off still never asks", async () => {
  const q = deferredAnswers();
  const fixture = makeFolderHeaderMiddleClickFixture({
    confirmFolderDelete: q.confirm,
    middleClickDelete: false,
  });
  const event = fixture.middleClick();
  await settle();
  assert.deepEqual(q.asked, []);
  assert.equal(event.defaultPrevented, false);
});

test("0.3.32: protected header controls never ask", async () => {
  for (const target of ["owned-plus", "reset", "overflow", "child-tab", "native-tab-group"]) {
    const q = deferredAnswers();
    const fixture = makeFolderHeaderMiddleClickFixture({ confirmFolderDelete: q.confirm });
    fixture.middleClick(target);
    await settle();
    assert.deepEqual(q.asked, [], target);
  }
});

const fakeTab = (empty = false) => ({ localName: "tab", hasAttribute: name => empty && name === "zen-empty-tab" });

test("0.3.32: the question names the folder, counts real tabs and is honest about subfolders", () => {
  const flat = { label: "Work", tabs: [fakeTab(true), fakeTab(), fakeTab()], allItemsRecursive: [] };
  let q = folderDeletionQuestion(flat);
  assert.equal(q.title, "Delete Folder");
  assert.equal(q.text, "Delete “Work” and its 2 tabs?\n\nReopen Closed Tab (Ctrl+Shift+T) brings it back.");

  q = folderDeletionQuestion({ label: "Solo", tabs: [fakeTab()], allItemsRecursive: [] }, { mac: true });
  assert.match(q.text, /^Delete “Solo” and its tab\?/);
  assert.match(q.text, /Cmd\+Shift\+T/);

  const nested = { label: "Outer", tabs: [fakeTab(), fakeTab()], allItemsRecursive: [{ isZenFolder: true }, fakeTab()] };
  q = folderDeletionQuestion(nested);
  assert.equal(q.subfolders, 1);
  assert.match(q.text, /\n\nIt has a subfolder, so Reopen Closed Tab \(Ctrl\+Shift\+T\) can’t bring it back\.$/);
  q = folderDeletionQuestion({ ...nested, allItemsRecursive: [{ isZenFolder: true }, { isZenFolder: true }] });
  assert.match(q.text, /It has 2 subfolders, so/);
  assert.doesNotMatch(q.text, /brings it back/);

  q = folderDeletionQuestion({ label: "  ", tabs: [] });
  assert.match(q.text, /^Delete “this folder”\?/);
});
