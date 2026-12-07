import assert from "node:assert/strict";
import test from "node:test";

import { GRID_KEYS, gridKeyAction } from "../../src/zen-icons-sine/grid-keyboard.mjs";

// Default tile, then a grid of 10 icons (rows of 4: 4, 4, 2), then a grid of 3.
const sizes = [1, 10, 3];
const act = (key, position, extra = {}) =>
  gridKeyAction({ key, position, sizes, columns: 4, ...extra });
const at = (section, index) => ({ type: "focus", section, index });

test("only arrow keys and Enter are picker keys", () => {
  assert.deepEqual([...GRID_KEYS].sort(), ["ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp", "Enter"]);
  for (const key of ["Tab", "Escape", "a", " ", "Home", "PageDown", "Backspace"]) {
    assert.equal(act(key, { section: 1, index: 0 }), null, key);
    assert.equal(act(key, "search"), null, key);
  }
});

test("the search box keeps its keys except Down, which goes to the first icon", () => {
  for (const key of ["ArrowLeft", "ArrowRight", "ArrowUp", "Enter"]) {
    assert.equal(act(key, "search"), null, key);
  }
  assert.deepEqual(act("ArrowDown", "search"), at(0, 0));
  assert.equal(gridKeyAction({ key: "ArrowDown", position: "search", sizes: [0, 0] }), null);
});

test("Enter chooses the focused icon", () => {
  assert.deepEqual(act("Enter", { section: 1, index: 5 }), { type: "choose" });
  assert.deepEqual(act("Enter", { section: 0, index: 0 }), { type: "choose" });
});

test("Left and Right move one icon and cross into the next or previous group", () => {
  assert.deepEqual(act("ArrowRight", { section: 1, index: 2 }), at(1, 3));
  assert.deepEqual(act("ArrowRight", { section: 1, index: 9 }), at(2, 0));
  assert.deepEqual(act("ArrowRight", { section: 0, index: 0 }), at(1, 0));
  assert.deepEqual(act("ArrowLeft", { section: 2, index: 0 }), at(1, 9));
  assert.deepEqual(act("ArrowLeft", { section: 1, index: 0 }), at(0, 0));
  assert.deepEqual(act("ArrowLeft", { section: 0, index: 0 }), { type: "stay" });
  assert.deepEqual(act("ArrowRight", { section: 2, index: 2 }), { type: "stay" });
});

test("right-to-left windows swap Left and Right", () => {
  assert.deepEqual(act("ArrowLeft", { section: 1, index: 2 }, { rtl: true }), at(1, 3));
  assert.deepEqual(act("ArrowRight", { section: 1, index: 2 }, { rtl: true }), at(1, 1));
});

test("Up and Down move by rows, keeping the column across groups", () => {
  assert.deepEqual(act("ArrowDown", { section: 1, index: 1 }), at(1, 5));
  // From the middle row to the short last row (icons 8 and 9).
  assert.deepEqual(act("ArrowDown", { section: 1, index: 7 }), at(1, 9));
  assert.deepEqual(act("ArrowDown", { section: 1, index: 5 }), at(1, 9));
  // From the last row into the next group, same column where it exists.
  assert.deepEqual(act("ArrowDown", { section: 1, index: 8 }), at(2, 0));
  assert.deepEqual(act("ArrowDown", { section: 1, index: 9 }), at(2, 1));
  assert.deepEqual(act("ArrowDown", { section: 2, index: 1 }), { type: "stay" });
  assert.deepEqual(act("ArrowDown", { section: 0, index: 0 }), at(1, 0));
  assert.deepEqual(act("ArrowUp", { section: 1, index: 6 }), at(1, 2));
  assert.deepEqual(act("ArrowUp", { section: 2, index: 2 }), at(1, 9));
  assert.deepEqual(act("ArrowUp", { section: 2, index: 0 }), at(1, 8));
  assert.deepEqual(act("ArrowUp", { section: 1, index: 3 }), at(0, 0));
  assert.deepEqual(act("ArrowUp", { section: 0, index: 0 }), { type: "search" });
});

test("empty groups are skipped and odd column counts are safe", () => {
  const skip = gridKeyAction({ key: "ArrowDown", position: { section: 0, index: 0 }, sizes: [1, 0, 2], columns: 3 });
  assert.deepEqual(skip, at(2, 0));
  const one = gridKeyAction({ key: "ArrowDown", position: { section: 1, index: 0 }, sizes: [1, 3], columns: 0 });
  assert.deepEqual(one, at(1, 1));
  assert.equal(gridKeyAction({ key: "Enter", position: { section: 1, index: 5 }, sizes: [1, 3], columns: 4 }), null);
});
