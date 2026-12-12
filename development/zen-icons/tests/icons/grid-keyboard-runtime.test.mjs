import assert from "node:assert/strict";
import test from "node:test";

import { fixture, tick } from "./runtime-fixture.mjs";
import { createPickerModel } from "../../src/zen-icons-sine/picker-model.mjs";
import { createIconRecord } from "../../src/zen/common/emojis/ZenIconRegistry.mjs";
import { startsTyping } from "../../src/zen-icons-sine/grid-keyboard.mjs";

// Alpha is drawn at once (first group); Beta is drawn later, frame by frame.
const records = (names = { Alpha: 6, Beta: 8 }) =>
  Object.entries(names).flatMap(([category, count]) =>
    Array.from({ length: count }, (_, i) =>
      createIconRecord({
        id: `${category.toLowerCase()}-${i}`,
        provider: "zen",
        name: `${category} ${i}`,
        categories: [category],
        source: `${category}-${i}.svg`,
        kind: "svg",
        order: i,
      }),
    ),
  );

async function picker({ resizeObserver = false } = {}) {
  const f = await fixture();
  await tick();
  const observer = { callback: null, observed: [], disconnected: false };
  if (resizeObserver) {
    f.browser.ResizeObserver = class {
      constructor(callback) { observer.callback = callback; }
      observe(target) { observer.observed.push(target); }
      disconnect() { observer.disconnected = true; }
    };
  }
  const view = f.mod.namespace.createPickerView({
    document: f.document,
    panel: f.panel,
    model: createPickerModel(records(), { defaultKind: "tab" }),
    bridge: { selectCustom() {} },
    getOptions: () => ({}),
    getFolder: () => null,
  });
  view.startDeferredRendering();
  let drawn = 0;
  const flush = () => { while (drawn < f.frames.length) f.frames[drawn++](); };
  const root = f.document.getElementById("zen-icons-sine-root");
  const search = root.querySelector(".zen-icons-search");
  // Registry ids carry the provider prefix ("zen:alpha-0").
  const icon = (id) => root.querySelectorAll(".zen-icons-result").find((b) => b.dataset.iconId === `zen:${id}`);
  const press = (key, extra = {}) => {
    const event = {
      key, target: f.document.activeElement, shiftKey: false, altKey: false, ctrlKey: false,
      metaKey: false, isComposing: false, defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...extra,
    };
    for (const listener of root.listeners.get("keydown")) listener(event);
    return event;
  };
  const setColumns = (count) => {
    for (const grid of root.querySelectorAll(".zen-icons-grid"))
      grid.style.gridTemplateColumns = Array(count).fill("30px").join(" ");
  };
  return { f, view, flush, root, search, icon, press, observer, setColumns,
    active: () => f.document.activeElement,
    id: () => f.document.activeElement?.dataset?.iconId?.replace(/^zen:/, ""),
    highlighted: () => [root.querySelector(".zen-icons-default-choice"), ...root.querySelectorAll(".zen-icons-grid")
      .flatMap((g) => g.children)].find((b) => b?.getAttribute("zen-icons-active") === "true") ?? null,
    highlightedId() { return this.highlighted()?.dataset?.iconId?.replace(/^zen:/, "") ?? null; }, close() { view.destroy(); f.dispose(); } };
}

test("jumping to a category draws its next row before unrelated groups", async () => {
  const p = await picker();
  try {
    p.view.updateCatalog(records({ Alpha: 70, Beta: 55, Gamma: 60 }), {});
    p.flush();
    const before = p.f.frames.length;
    p.f.document.querySelectorAll(".zen-icons-category-link")
      .find(b => b.dataset.category === "Gamma").fire("click");
    assert.ok(p.icon("gamma-0"));
    p.f.frames[before]();
    assert.ok(p.icon("gamma-30"), "the next batch follows on the next animation frame");
    p.flush();
    assert.ok(p.icon("alpha-69"));
    assert.ok(p.icon("beta-54"));
  } finally { p.close(); }
});

test("a catalogue refresh keeps keyboard focus on the same icon", async () => {
  const p = await picker();
  try {
    p.flush();
    p.icon("alpha-2").focus();
    const before = p.active();
    p.view.updateCatalog(records(), {});
    assert.notEqual(p.active(), before, "the old tile was replaced");
    assert.equal(p.id(), "alpha-2");
    assert.ok(p.root.contains(p.active()));
  } finally { p.close(); }
});

test("a refresh that removes the focused icon returns focus to the search box", async () => {
  const p = await picker();
  try {
    p.flush();
    p.icon("alpha-5").focus();
    p.view.updateCatalog(records({ Alpha: 3, Beta: 8 }), {});
    assert.equal(p.active(), p.search);
    p.flush();
    assert.equal(p.active(), p.search, "nothing steals focus later");
  } finally { p.close(); }
});

test("an icon drawn after the refresh gets its focus back once it is drawn", async () => {
  const p = await picker();
  try {
    p.flush();
    p.icon("beta-3").focus();
    p.view.updateCatalog(records(), {});
    assert.equal(p.active(), p.search, "Beta is not drawn yet");
    p.flush();
    assert.equal(p.id(), "beta-3");
  } finally { p.close(); }
});

test("typing after a refresh moved focus cancels the hand-back", async () => {
  const p = await picker();
  try {
    p.flush();
    p.icon("beta-3").focus();
    p.view.updateCatalog(records(), {});
    p.search.fire("input");
    p.flush();
    assert.equal(p.active(), p.search);
  } finally { p.close(); }
});

test("Down from the search box first applies a pending search update", async () => {
  const p = await picker();
  try {
    p.flush();
    p.search.focus();
    p.search.value = "alpha";
    p.search.fire("input"); // first keystroke: shown at once
    p.search.value = "beta";
    p.search.fire("input"); // within the debounce: waits
    assert.equal(p.f.timers.size, 1, "an update is pending");
    p.press("ArrowDown");
    assert.equal(p.f.timers.size, 0, "the pending update was applied");
    assert.ok(p.highlighted().classList.contains("zen-icons-default-choice"));
    p.press("ArrowDown");
    assert.equal(p.highlightedId(), "beta-0");
    p.flush();
    assert.equal(p.highlightedId(), "beta-0", "the highlight survives the rest of the drawing");
    assert.equal(p.active(), p.search, "focus stays in the search box");
  } finally { p.close(); }
});

test("from the search box the arrows move a highlight and Enter chooses it", async () => {
  const p = await picker();
  let chosen = null;
  try {
    p.flush();
    p.setColumns(3);
    p.search.focus();
    p.press("ArrowDown");
    assert.equal(p.search.getAttribute("aria-activedescendant"), "zen-icons-active-result");
    assert.equal(p.highlighted().id, "zen-icons-active-result");
    p.press("ArrowDown");
    p.press("ArrowRight");
    assert.equal(p.highlightedId(), "alpha-1");
    assert.equal(p.active(), p.search);
    p.icon("alpha-1").click = () => { chosen = "alpha-1"; };
    const enter = p.press("Enter");
    assert.equal(enter.defaultPrevented, true);
    assert.equal(chosen, "alpha-1");
    // A catalogue refresh keeps the highlight on the same icon.
    p.view.updateCatalog(records(), {});
    assert.equal(p.highlightedId(), "alpha-1");
    assert.equal(p.highlighted().getAttribute("zen-icons-active"), "true");
    // Up past the top row and the Default tile ends the highlight.
    p.press("ArrowUp");
    p.press("ArrowUp");
    assert.equal(p.highlighted(), null);
    assert.equal(p.search.getAttribute("aria-activedescendant"), null);
    // Typing ends it too, and focus on an icon (Tab or a click) as well.
    p.press("ArrowDown");
    p.search.value = "a";
    p.search.fire("input");
    assert.equal(p.highlighted(), null);
    p.press("ArrowDown");
    p.icon("alpha-0").focus();
    assert.equal(p.highlighted(), null);
  } finally { p.close(); }
});

test("a highlighted icon drawn after a refresh is highlighted again once drawn", async () => {
  const p = await picker();
  try {
    p.flush();
    p.search.focus();
    p.press("ArrowDown");
    p.press("ArrowDown");
    for (let i = 0; i < 6; i++) p.press("ArrowRight");
    assert.equal(p.highlightedId(), "beta-0");
    p.view.updateCatalog(records(), {});
    assert.equal(p.highlighted(), null, "Beta is not drawn yet");
    assert.equal(p.press("Enter").defaultPrevented, false, "Enter waits for a visible choice");
    p.flush();
    assert.equal(p.highlightedId(), "beta-0");
    p.view.updateCatalog(records({ Alpha: 6, Beta: 0 }), {});
    p.flush();
    assert.equal(p.highlighted(), null, "a removed icon loses the highlight");
    assert.equal(p.active(), p.search);
  } finally { p.close(); }
});

test("capital letters, dead keys and input-method keys on an icon go to the search box", async () => {
  assert.equal(startsTyping("D"), true);
  assert.equal(startsTyping("é"), true);
  assert.equal(startsTyping("Dead"), true);
  assert.equal(startsTyping("Process"), true);
  for (const key of [" ", "Tab", "ArrowDown", "Enter", "Shift", "Escape", ""]) assert.equal(startsTyping(key), false, key);
  const p = await picker();
  try {
    p.flush();
    for (const [key, shiftKey] of [["D", true], ["Dead", false], ["Process", false]]) {
      p.icon("alpha-1").focus();
      p.press(key, { shiftKey });
      assert.equal(p.active(), p.search, key);
    }
    p.icon("alpha-1").focus();
    const shifted = p.press("ArrowDown", { shiftKey: true });
    assert.equal(shifted.defaultPrevented, false, "Shift+arrow is left alone");
    assert.equal(p.id(), "alpha-1");
    p.press("D", { ctrlKey: true });
    assert.equal(p.id(), "alpha-1", "shortcuts are left alone");
  } finally { p.close(); }
});

test("Up and Down follow the column count measured when the list changes size", async () => {
  const p = await picker({ resizeObserver: true });
  try {
    p.flush();
    assert.equal(p.observer.observed.length, 1);
    p.setColumns(3);
    p.observer.callback();
    p.icon("alpha-0").focus();
    p.press("ArrowDown");
    assert.equal(p.id(), "alpha-3");
    // A scrollbar appears: the grids now fit one column fewer.
    p.setColumns(2);
    p.observer.callback();
    p.icon("alpha-0").focus();
    p.press("ArrowDown");
    assert.equal(p.id(), "alpha-2");
    p.view.destroy();
    assert.equal(p.observer.disconnected, true);
  } finally { p.f.dispose(); }
});
