import assert from "node:assert/strict";
import test from "node:test";

import { fixture, tick } from "./runtime-fixture.mjs";
import { createPickerModel } from "../../src/zen-icons-sine/picker-model.mjs";
import { createIconRecord } from "../../src/zen/common/emojis/ZenIconRegistry.mjs";
import { PictureError } from "../../src/zen-icons-sine/picture-import.mjs";

const record = (fields) => createIconRecord({ kind: "raster", order: 0, aliases: [], tags: [], ...fields });
const added = record({
  id: "custom:Added%20Pictures:Cat.png", provider: "custom", name: "Cat",
  categories: ["Added Pictures"], source: "chrome://zen-icons-custom/content/Added%20Pictures/Cat.png#zen-icon.svg",
  pack: "Added Pictures", path: "Cat.png",
});
const own = record({
  id: "custom:My%20Icons:Dog.png", provider: "custom", name: "Dog",
  categories: ["Animals"], source: "chrome://zen-icons-custom/content/My%20Icons/Dog.png#zen-icon.svg",
  pack: "My Icons", path: "Dog.png",
});

async function picker({ pictures = null } = {}) {
  const f = await fixture();
  await tick();
  const calls = [];
  const service = pictures ?? {
    owns: (r) => r.id === added.id,
    fromFile: async () => { calls.push(["file"]); return null; },
    fromClipboard: async () => { calls.push(["clipboard"]); throw new PictureError("no-clipboard-picture"); },
    fromAddress: async (value) => { calls.push(["address", value]); return { id: added.id, message: "Added “Cat”." }; },
    fromPaste: async (file) => { calls.push(["paste", file.size]); return { id: added.id, message: "Added “Cat”." }; },
    remove: async (r) => { calls.push(["remove", r.id]); return { message: `Removed “${r.name}”.` }; },
  };
  const view = f.mod.namespace.createPickerView({
    document: f.document,
    panel: f.panel,
    model: createPickerModel([added, own], { defaultKind: "tab" }),
    bridge: { selectCustom() {} },
    getOptions: () => ({}),
    getFolder: () => null,
    saveDefaults() {},
    pictures: service,
  });
  view.startDeferredRendering();
  for (let i = 0; i < f.frames.length; i++) f.frames[i]();
  const root = f.document.getElementById("zen-icons-sine-root");
  const find = (cls) => root.querySelector(`.${cls}`);
  const click = (el) => { for (const fn of el.listeners.get("click") ?? []) fn({ target: el }); };
  const button = (label) => root.querySelectorAll("button").find((b) => b.children.some((c) => c.textContent === label) || b.textContent === label);
  const icon = (id) => root.querySelectorAll(".zen-icons-result").find((b) => b.dataset.iconId === id);
  const settle = async () => { for (let i = 0; i < 5; i++) await tick(); };
  return { f, view, root, find, click, button, icon, calls, settle };
}

test("the Add Picture button opens and closes its section", async () => {
  const p = await picker();
  const add = p.find("zen-icons-add-button");
  const section = p.find("zen-icons-add-section");
  assert.equal(add.getAttribute("aria-label"), "Add Your Own Picture");
  assert.equal(add.getAttribute("aria-controls"), section.id);
  const toolbar = p.find("zen-icons-toolbar");
  assert.deepEqual(toolbar.children.map((c) => c.className.trim()),
    ["zen-icons-search", "zen-icons-add-button", "zen-icons-filter-button"],
    "search box, then Add Picture, then Filter");
  assert.equal(section.hidden, true);
  p.click(add);
  assert.equal(section.hidden, false);
  assert.equal(add.getAttribute("aria-expanded"), "true");
  assert.match(p.find("zen-icons-add-note").textContent, /PNG, JPG, WebP, AVIF or ICO, up to 5 MB/);
  assert.match(p.find("zen-icons-add-note").textContent, /Web pictures are saved locally/);
  p.click(add);
  assert.equal(section.hidden, true);
});

test("a web address is downloaded, the field cleared and the picture highlighted", async () => {
  const p = await picker();
  const input = p.find("zen-icons-add-address-input");
  input.value = "";
  p.click(p.button("Download"));
  assert.match(p.find("zen-icons-add-status").textContent, /https:\/\//, "an empty field asks for an address");
  assert.deepEqual(p.calls, []);
  input.value = "https://example.com/cat.png";
  const event = { key: "Enter", isComposing: false, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false,
    preventDefault() { this.prevented = true; }, stopPropagation() {} };
  for (const fn of input.listeners.get("keydown")) fn(event);
  assert.equal(event.prevented, true);
  assert.equal(p.find("zen-icons-add-status").textContent, "Downloading…");
  assert.equal(input.disabled, true, "controls wait while it downloads");
  await p.settle();
  assert.deepEqual(p.calls, [["address", "https://example.com/cat.png"]]);
  assert.equal(input.value, "");
  assert.equal(input.disabled, false);
  assert.equal(p.find("zen-icons-add-status").textContent, "Added “Cat”.");
  assert.equal(p.find("zen-icons-add-status").dataset.state, "done");
  assert.equal(p.icon(added.id).getAttribute("zen-icons-active"), "true", "the new picture is highlighted");
  assert.equal(p.f.document.activeElement, p.find("zen-icons-search"), "so Enter in the search box chooses it");
});

test("a finished download leaves a newer search or a different target alone", async () => {
  for (const sameTarget of [true, false]) {
    const p = await picker();
    const search = p.find("zen-icons-search");
    p.view.showPictureBusy("Downloading…", sameTarget);
    if (sameTarget) {
      search.value = "dog";
      search.fire("input");
    }
    p.view.showPictureOutcome({ result: { id: added.id, message: "Added “Cat”.", instruction: "Press Enter to use it." } });
    assert.equal(search.value || "", sameTarget ? "dog" : "");
    assert.equal(search.hasAttribute("aria-activedescendant"), false);
    assert.doesNotMatch(p.find("zen-icons-add-status").textContent, /Press Enter/);
    assert.equal(p.button("Download").disabled, false);
    p.view.destroy();
    p.f.dispose();
  }
});

test("tabbing to another tile keeps it focused when a download completes", async () => {
  const p = await picker();
  p.view.showPictureBusy("Downloading…");
  const dog = p.icon(own.id);
  dog.focus();
  p.view.showPictureOutcome({ result: { id: added.id, message: "Added “Cat”." } });
  assert.equal(p.f.document.activeElement, dog);
  assert.equal(p.icon(added.id).hasAttribute("zen-icons-active"), false);
});

test("revealing a picture marks a changed filter unsaved and typing ends the Enter prompt", async () => {
  const p = await picker();
  const d = p.f.document;
  const custom = d.querySelectorAll("input").find(e => e.dataset.provider === "custom");
  custom.checked = false;
  custom.fire("change");
  d.querySelector(".zen-icons-save-defaults").fire("click");
  const note = d.querySelector(".zen-icons-defaults-note");
  assert.match(note.textContent, /^Saved/);
  p.view.showPictureOutcome({ result: { id: added.id, message: "Added “Cat”.", instruction: "Press Enter to use it." } });
  assert.doesNotMatch(note.textContent, /^Saved/);
  assert.match(p.find("zen-icons-add-status").textContent, /Press Enter/);
  p.find("zen-icons-search").value = "dog";
  p.find("zen-icons-search").fire("input");
  assert.doesNotMatch(p.find("zen-icons-add-status").textContent, /Press Enter/);
});

test("clicking a heading ends the Enter hint, without moving the heading before the click", async () => {
  const p = await picker();
  const status = p.find("zen-icons-add-status");
  const outcome = { result: { id: added.id, message: "Added Cat.", instruction: "Press Enter to use it." } };
  p.view.showPictureBusy("Downloading…");
  p.root.fire("click"); // the same click that started the task bubbles up
  p.view.showPictureOutcome(outcome);
  const header = p.find("zen-icons-group-header");
  header.focus();
  assert.match(status.textContent, /Press Enter/);
  header.fire("click");
  p.root.fire("click");
  assert.equal(header.getAttribute("aria-expanded"), "false");
  assert.doesNotMatch(status.textContent, /Press Enter/);
});

test("a broken picture leaves an explanation instead of a blank group", async () => {
  const p = await picker();
  const search = p.find("zen-icons-search");
  search.value = "cat";
  search.fire("input");
  const tile = p.icon(added.id);
  const grid = tile.closest(".zen-icons-grid");
  for (const handle of grid.listeners.get("error") ?? []) handle({ target: tile.children[0] });
  assert.equal(p.icon(added.id), undefined);
  assert.ok(p.find("zen-icons-empty"));
});

test("errors are shown in plain words and nothing else changes", async () => {
  const p = await picker();
  p.click(p.button("Paste Picture"));
  await p.settle();
  assert.match(p.find("zen-icons-add-status").textContent, /no picture on the clipboard/);
  assert.equal(p.find("zen-icons-add-status").dataset.state, "error");
  p.click(p.button("From a File…"));
  await p.settle();
  assert.equal(p.find("zen-icons-add-status").textContent, "Right-click a picture you added to remove it.",
    "closing the file chooser without a choice is not an error");
});

test("only pictures the service owns can be removed, after a confirmation", async () => {
  const p = await picker();
  const cat = p.icon(added.id);
  const dog = p.icon(own.id);
  assert.equal(cat.dataset.removable, "true");
  assert.match(cat.title, /Right-click to remove/);
  assert.equal(dog.dataset.removable, undefined);
  const contextmenu = (target) => {
    const event = { target, preventDefault() { this.prevented = true; }, stopPropagation() {} };
    for (const fn of p.root.listeners.get("contextmenu")) fn(event);
    return event;
  };
  assert.equal(contextmenu(dog).prevented, undefined, "other pictures keep the normal right-click");
  assert.equal(p.find("zen-icons-remove-bar").hidden, true);
  assert.equal(contextmenu(cat).prevented, true);
  const bar = p.find("zen-icons-remove-bar");
  assert.equal(bar.hidden, false);
  const question = p.find("zen-icons-remove-question");
  assert.match(question.children[1].textContent, /Remove “Cat” from Added Pictures\?/);
  assert.equal(question.children[0].getAttribute("src"), added.source, "a preview of the picture");
  assert.equal(p.find("zen-icons-add-section").hidden, true, "the add section steps aside");
  assert.equal(p.f.document.activeElement, p.find("zen-icons-remove-cancel"), "Cancel has focus");
  p.click(p.find("zen-icons-remove-cancel"));
  assert.equal(bar.hidden, true);
  assert.equal(p.find("zen-icons-add-section").hidden, true, "it was closed, so it stays closed");
  assert.deepEqual(p.calls, []);
  contextmenu(cat);
  p.click(p.find("zen-icons-remove-confirm"));
  await p.settle();
  assert.deepEqual(p.calls, [["remove", added.id]]);
  assert.equal(p.find("zen-icons-add-status").textContent, "Removed “Cat”.");
});

test("Delete on a focused added picture asks to remove it", async () => {
  const p = await picker();
  const cat = p.icon(added.id);
  cat.focus();
  const event = { key: "Delete", target: cat, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false,
    isComposing: false, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {} };
  for (const fn of p.root.listeners.get("keydown")) fn(event);
  assert.equal(event.defaultPrevented, true);
  assert.equal(p.find("zen-icons-remove-bar").hidden, false);
});

test("Ctrl+V with a picture adds it; ordinary text is pasted as usual", async () => {
  const p = await picker();
  const search = p.find("zen-icons-search");
  const paste = (target, { file = true, text = "" } = {}) => {
    const event = {
      target,
      clipboardData: {
        files: file ? [{ type: "image/png", size: 12, arrayBuffer: async () => new ArrayBuffer(12) }] : [],
        getData: (type) => (type === "text/plain" ? text : ""),
      },
      preventDefault() { this.prevented = true; },
      stopPropagation() {},
    };
    for (const fn of p.root.listeners.get("paste")) fn(event);
    return event;
  };
  assert.equal(paste(search, { text: "red apple" }).prevented, undefined);
  assert.equal(paste(search, { file: false }).prevented, undefined);
  assert.equal(paste(p.find("zen-icons-add-address-input"), { text: "https://example.com/a.png" }).prevented, undefined,
    "an address pasted into the address field stays text");
  assert.equal(paste(search, { text: "https://example.com/a.png" }).prevented, undefined,
    "in the search box text wins, even an address (Paste Picture adds the picture)");
  assert.equal(paste(p.icon(added.id), { text: "red apple" }).prevented, undefined, "outside a field ordinary text is left alone");
  assert.equal(paste(p.icon(added.id), { text: "https://example.com/a.png" }).prevented, true,
    "outside a field Copy Image's picture wins over its address");
  await p.settle();
  assert.equal(paste(search, { text: "" }).prevented, true, "a picture with no text: in the search box too");
  await p.settle();
  assert.deepEqual(p.calls, [["paste", 12], ["paste", 12]]);
  assert.equal(p.find("zen-icons-add-section").hidden, false, "the section opens to show the result");
});

test("without a picture service the picker has no Add Picture button", async () => {
  const f = await fixture();
  await tick();
  f.mod.namespace.createPickerView({
    document: f.document, panel: f.panel, model: createPickerModel([added], { defaultKind: "tab" }),
    bridge: { selectCustom() {} }, getOptions: () => ({}), getFolder: () => null,
  });
  const root = f.document.getElementById("zen-icons-sine-root");
  assert.equal(root.querySelector(".zen-icons-add-button"), null);
  assert.equal(root.querySelector(".zen-icons-result").dataset.removable, undefined);
});

test("Ctrl+V with only a picture on the clipboard adds it (no paste event comes)", async () => {
  let onlyPicture = false;
  const calls = [];
  const p = await picker({ pictures: {
    clipboardHasOnlyPicture: () => onlyPicture,
    fromClipboard: async () => { calls.push("clipboard"); return { id: "custom:Added%20Pictures:Cat.png", message: "Added “Cat”." }; },
  } });
  const press = (extra) => {
    const event = { key: "v", code: "KeyV", target: p.find("zen-icons-search"), ctrlKey: true, metaKey: false,
      altKey: false, shiftKey: false, isComposing: false, defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...extra };
    for (const fn of p.root.listeners.get("keydown")) fn(event);
    return event;
  };
  assert.equal(press().defaultPrevented, false, "text on the clipboard: the normal paste");
  onlyPicture = true;
  assert.equal(press({ ctrlKey: false }).defaultPrevented, false, "a plain v is typing");
  assert.equal(press({ shiftKey: true }).defaultPrevented, false);
  assert.equal(press({ key: "ה" }).defaultPrevented, true, "the V key on another keyboard layout");
  await p.settle();
  assert.deepEqual(calls, ["clipboard"]);
  assert.equal(p.find("zen-icons-add-status").textContent, "Added “Cat”.");
});

test("a picker opened while a picture task runs shows it busy, then its outcome", async () => {
  const p = await picker();
  p.view.showPictureBusy("Downloading…");
  assert.equal(p.find("zen-icons-add-section").hidden, false);
  assert.equal(p.find("zen-icons-add-status").textContent, "Downloading…");
  assert.equal(p.find("zen-icons-add-address-input").disabled, true);
  p.click(p.button("Paste Picture"));
  await p.settle();
  assert.deepEqual(p.calls, [], "no second task from this picker");
  p.view.showPictureOutcome({ result: { id: added.id, message: "Added “Cat”." } });
  assert.equal(p.find("zen-icons-add-address-input").disabled, false);
  assert.equal(p.find("zen-icons-add-status").textContent, "Added “Cat”.");
  p.view.showPictureOutcome({ error: new PictureError("busy") });
  assert.match(p.find("zen-icons-add-status").textContent, /Another picture is still being added/);
});

test("a picker reopened after the file chooser shows what happened", async () => {
  const p = await picker();
  p.view.showPictureOutcome({ result: { id: added.id, message: "Added “Cat”." } });
  assert.equal(p.find("zen-icons-add-section").hidden, false);
  assert.equal(p.find("zen-icons-add-status").textContent, "Added “Cat”.");
  assert.equal(p.icon(added.id).getAttribute("zen-icons-active"), "true");
  p.view.showPictureOutcome({ error: new PictureError("too-big") });
  assert.equal(p.find("zen-icons-add-status").textContent, "That picture is larger than 5 MB.");
  assert.equal(p.find("zen-icons-add-status").dataset.state, "error");
});
