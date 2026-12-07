import test from "node:test";
import assert from "node:assert/strict";

import { confirmFolderDeletion, folderDeletionQuestion } from "../scripts/better-zen-folders.uc.mjs";
import { makeFolderHeaderMiddleClickFixture } from "./fakes.mjs";

const settle = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

function deferredAnswers() {
  const asked = [];
  const answers = [];
  return {
    asked,
    signals: [],
    confirm(folder, options) {
      this.signals.push(options?.signal ?? null);
      return new Promise(resolve => { asked.push(folder.id); answers.push(resolve); });
    },
    answer: value => answers.shift()(value),
  };
}

test("0.3.32: a folder-header middle-click asks first and deletes only after Delete Folder", async () => {
  const q = deferredAnswers();
  const fixture = makeFolderHeaderMiddleClickFixture({ confirmFolderDelete: q.confirm.bind(q) });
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
  const fixture = makeFolderHeaderMiddleClickFixture({ confirmFolderDelete: q.confirm.bind(q) });
  fixture.middleClick();
  await settle();
  q.answer(false);
  await settle();
  assert.deepEqual(fixture.deletedFolderIds(), []);
});

test("0.3.32: only one question at a time; extra middle-clicks are swallowed", async () => {
  const q = deferredAnswers();
  const fixture = makeFolderHeaderMiddleClickFixture({ confirmFolderDelete: q.confirm.bind(q) });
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

test("0.3.32: unloading the mod while the question is open closes it and deletes nothing", async () => {
  const q = deferredAnswers();
  const fixture = makeFolderHeaderMiddleClickFixture({ confirmFolderDelete: q.confirm.bind(q) });
  fixture.middleClick();
  await settle();
  assert.equal(q.signals[0]?.aborted, false);
  fixture.manager.destroy();
  assert.equal(q.signals[0].aborted, true, "destroy() tells the open question to close");
  q.answer(true);
  await settle();
  assert.deepEqual(fixture.deletedFolderIds(), []);
  assert.equal(fixture.manager.pendingFolderDeleteConfirm, null);
});

test("0.3.32: unloading right after the click never opens the question", async () => {
  const q = deferredAnswers();
  const fixture = makeFolderHeaderMiddleClickFixture({ confirmFolderDelete: q.confirm.bind(q) });
  fixture.middleClick();
  fixture.manager.destroy();
  await settle();
  assert.deepEqual(q.asked, []);
  assert.deepEqual(fixture.deletedFolderIds(), []);
});

test("0.3.32: turning middle-click deletion off while the question is open deletes nothing", async () => {
  const q = deferredAnswers();
  const fixture = makeFolderHeaderMiddleClickFixture({ confirmFolderDelete: q.confirm.bind(q) });
  fixture.middleClick();
  await settle();
  fixture.setPreference("middleClickDelete", false);
  q.answer(true);
  await settle();
  assert.deepEqual(fixture.deletedFolderIds(), []);
});

test("0.3.32: turning middle-click deletion off before the question opens skips it", async () => {
  const q = deferredAnswers();
  const fixture = makeFolderHeaderMiddleClickFixture({ confirmFolderDelete: q.confirm.bind(q) });
  fixture.middleClick();
  fixture.setPreference("middleClickDelete", false);
  await settle();
  assert.deepEqual(q.asked, []);
});

test("0.3.32: a folder removed while the question is open is not deleted again", async () => {
  const q = deferredAnswers();
  const fixture = makeFolderHeaderMiddleClickFixture({ confirmFolderDelete: q.confirm.bind(q) });
  fixture.middleClick();
  await settle();
  fixture.leafFolder.isConnected = false;
  q.answer(true);
  await settle();
  assert.deepEqual(fixture.deletedFolderIds(), []);
});

test("0.3.32: Ask Before Deleting off deletes at once, as before", async () => {
  const q = deferredAnswers();
  const fixture = makeFolderHeaderMiddleClickFixture({
    confirmFolderDelete: q.confirm.bind(q),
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
    confirmFolderDelete: q.confirm.bind(q),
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
    const fixture = makeFolderHeaderMiddleClickFixture({ confirmFolderDelete: q.confirm.bind(q) });
    fixture.middleClick(target);
    await settle();
    assert.deepEqual(q.asked, [], target);
  }
});

const fakeTab = (empty = false) => ({ localName: "tab", hasAttribute: name => empty && name === "zen-empty-tab" });

test("0.3.32: the question names the folder, counts real tabs and is honest about subfolders", () => {
  const flat = { label: "Work", tabs: [fakeTab(true), fakeTab(), fakeTab()], allItemsRecursive: [] };
  let q = folderDeletionQuestion(flat);
  assert.equal(q.title, "Delete Folder?");
  assert.equal(q.text, "Delete “Work” and its 2 tabs? Reopen Closed Tab (Ctrl+Shift+T) brings it back.");
  assert.doesNotMatch(q.text, /\n/, "0.3.33: one paragraph under a question title, like Zen's own Delete Space? dialog");

  q = folderDeletionQuestion({ label: "Solo", tabs: [fakeTab()], allItemsRecursive: [] }, { mac: true });
  assert.match(q.text, /^Delete “Solo” and its tab\?/);
  assert.match(q.text, /Cmd\+Shift\+T/);

  // 0.3.33: Reopen Closed Tab rebuilds subfolders from their tabs' records.
  const inner = fakeTab();
  const sub = { isZenFolder: true, tabs: [fakeTab(true), inner] };
  const nested = { label: "Outer", tabs: [fakeTab(), inner], allItemsRecursive: [sub, inner] };
  q = folderDeletionQuestion(nested);
  assert.equal(q.subfolders, 1);
  assert.equal(q.lost, 0);
  assert.equal(q.text, "Delete “Outer” and its 2 tabs? Reopen Closed Tab (Ctrl+Shift+T) brings it back with its subfolder.");
  const deeper = { isZenFolder: true, tabs: [inner] };
  q = folderDeletionQuestion({ ...nested, allItemsRecursive: [{ ...sub, allItemsRecursive: [deeper, inner] }, deeper, inner] });
  assert.match(q.text, /brings it back with its 2 subfolders\.$/);

  q = folderDeletionQuestion({ label: "  ", tabs: [] });
  assert.match(q.text, /^Delete “this folder”\?/);
});

test("0.3.33: a subfolder with nothing Firefox keeps is named as not coming back", () => {
  const page = fakeTab(), blank = fakeTab();
  const isSaveable = tab => tab !== blank;
  const empty = { isZenFolder: true, tabs: [fakeTab(true)] };
  const unsaved = { isZenFolder: true, tabs: [blank] };
  const kept = { isZenFolder: true, tabs: [page] };
  let q = folderDeletionQuestion({ label: "Outer", tabs: [page, fakeTab()], allItemsRecursive: [empty, kept, page] }, { isSaveable });
  assert.equal(q.lost, 1);
  assert.equal(q.text, "Delete “Outer” and its 2 tabs? Reopen Closed Tab (Ctrl+Shift+T) brings it back with its subfolder."
    + " One subfolder has no page to keep, so it won’t come back.");
  q = folderDeletionQuestion({ label: "Outer", tabs: [page, blank], allItemsRecursive: [empty, unsaved, blank] }, { isSaveable });
  assert.equal(q.lost, 2);
  assert.equal(q.text, "Delete “Outer” and its 2 tabs? Reopen Closed Tab (Ctrl+Shift+T) brings it back,"
    + " without the new tabs that have no page yet. 2 subfolders have no page to keep, so they won’t come back.");
});

test("0.3.32: an empty folder, or one with only unsaved new tabs, is not promised an undo", () => {
  let q = folderDeletionQuestion({ label: "Ideas", tabs: [fakeTab(true)], allItemsRecursive: [] });
  assert.equal(q.tabs, 0);
  assert.equal(q.text, "Delete “Ideas”? It’s empty, so Reopen Closed Tab (Ctrl+Shift+T) can’t bring it back.");
  assert.doesNotMatch(q.text, /brings it back/);

  const blank = fakeTab();
  const page = fakeTab();
  const isSaveable = tab => tab === page;
  q = folderDeletionQuestion({ label: "Ideas", tabs: [blank], allItemsRecursive: [] }, { isSaveable });
  assert.equal(q.text, "Delete “Ideas” and its tab? Its tab has no page to keep, so Reopen Closed Tab (Ctrl+Shift+T) can’t bring it back.");
  q = folderDeletionQuestion({ label: "Ideas", tabs: [blank, fakeTab()], allItemsRecursive: [] }, { isSaveable });
  assert.match(q.text, /Its tabs have no page to keep, so/);
  q = folderDeletionQuestion({ label: "Ideas", tabs: [blank, page], allItemsRecursive: [] }, { isSaveable });
  assert.equal(q.saveable, 1);
  assert.match(q.text, /brings it back, without the new tabs that have no page yet\.$/);
  q = folderDeletionQuestion({ label: "Ideas", tabs: [page], allItemsRecursive: [] }, { isSaveable });
  assert.match(q.text, /\(Ctrl\+Shift\+T\) brings it back\.$/);
});

function fakePromptHost({ buttonNumClicked = 0, gDialogBox = undefined } = {}) {
  const calls = [];
  let finish;
  const prompt = {
    BUTTON_POS_0: 1, BUTTON_POS_1: 256, BUTTON_TITLE_IS_STRING: 127, BUTTON_TITLE_CANCEL: 2,
    BUTTON_POS_1_DEFAULT: 0x01000000, MODAL_TYPE_WINDOW: 3, MODAL_TYPE_INTERNAL_WINDOW: 4,
    asyncConfirmEx(...args) {
      calls.push(args);
      return new Promise(resolve => {
        finish = value => resolve({ getProperty: name => name === "buttonNumClicked" ? value : undefined });
      });
    },
  };
  return {
    calls,
    answer: (value = buttonNumClicked) => finish(value),
    host: { Services: { prompt }, browsingContext: "bc", AppConstants: { platform: "linux" }, gDialogBox },
  };
}

const propBag = values => ({ getProperty: name => values[name] });

test("0.3.32: Enter defaults to Cancel, and the question opens in Zen's own dialog box", async () => {
  const fake = fakePromptHost({ gDialogBox: { _queued: [] } });
  const folder = { label: "Work", tabs: [fakeTab()], allItemsRecursive: [] };
  const answer = confirmFolderDeletion(fake.host, folder);
  const [bc, modalType, title, , flags, button0] = fake.calls[0];
  assert.equal(bc, "bc");
  assert.equal(modalType, 4);
  assert.equal(title, "Delete Folder?");
  assert.equal(button0, "Delete Folder");
  assert.equal(flags & 0x03000000, 0x01000000, "button 1 (Cancel) is the default");
  fake.answer(0);
  assert.equal(await answer, true);

  const noBox = fakePromptHost();
  const second = confirmFolderDeletion(noBox.host, folder);
  assert.equal(noBox.calls[0][1], 3, "without Zen's dialog box it falls back to a window prompt");
  noBox.answer(1);
  assert.equal(await second, false);
});

test("0.3.32: aborting closes this question, open or queued, and leaves other dialogs alone", async () => {
  const folder = { label: "Work", tabs: [fakeTab()], allItemsRecursive: [] };
  const question = folderDeletionQuestion(folder);
  let closed = 0;
  const dialogBox = {
    _queued: [],
    dialog: {
      _frame: { contentWindow: { arguments: [propBag({ title: question.title, text: question.text })] } },
      close() { closed++; },
    },
  };
  const fake = fakePromptHost({ gDialogBox: dialogBox });
  const controller = new AbortController();
  const answer = confirmFolderDeletion(fake.host, folder, { signal: controller.signal });
  controller.abort();
  assert.equal(closed, 1);
  fake.answer(0);
  assert.equal(await answer, false, "an aborted question never counts as Delete Folder");

  let resolvedWith = null;
  const ours = { args: propBag({ title: question.title, text: question.text }), resolve: args => { resolvedWith = args; } };
  const other = { args: propBag({ title: "Something else", text: "?" }), resolve() {} };
  const queuedBox = { _queued: [other, ours], dialog: { _frame: { contentWindow: { arguments: [other.args] } }, close() { closed++; } } };
  const queuedFake = fakePromptHost({ gDialogBox: queuedBox });
  const queuedController = new AbortController();
  const queuedAnswer = confirmFolderDeletion(queuedFake.host, folder, { signal: queuedController.signal });
  queuedController.abort();
  assert.deepEqual(queuedBox._queued, [other]);
  assert.equal(resolvedWith, ours.args);
  assert.equal(closed, 1, "another open dialog is not closed");
  queuedFake.answer(1);
  assert.equal(await queuedAnswer, false);
});
