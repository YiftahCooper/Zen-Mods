// Keyboard movement through the picker: the arrow keys move between icons
// and Enter chooses the focused icon. The picker is a list of sections (the
// Default tile first, then one grid per category), each laid out in rows of
// `columns` icons. Positions are { section, index }; "search" is the search box.

export const GRID_KEYS = Object.freeze(
  new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter"]),
);

// Returns what a key does, or null when the picker leaves the key alone:
//   { type: "choose" }                    choose the focused icon
//   { type: "focus", section, index }     move to another icon
//   { type: "search" }                    move to the search box
//   { type: "stay" }                      at an edge: nothing moves
export function gridKeyAction({
  key,
  position,
  sizes,
  columns = 1,
  rtl = false,
}) {
  if (!GRID_KEYS.has(key)) return null;
  const cols = Math.max(1, Math.floor(columns) || 1);
  const sectionAfter = (section) => {
    for (let next = section + 1; next < sizes.length; next += 1) {
      if (sizes[next] > 0) return next;
    }
    return -1;
  };
  const sectionBefore = (section) => {
    for (let previous = section - 1; previous >= 0; previous -= 1) {
      if (sizes[previous] > 0) return previous;
    }
    return -1;
  };

  if (position === "search") {
    if (key !== "ArrowDown") return null;
    const first = sectionAfter(-1);
    return first < 0 ? null : { type: "focus", section: first, index: 0 };
  }

  const { section, index } = position;
  const size = sizes[section] ?? 0;
  if (index < 0 || index >= size) return null;
  if (key === "Enter") return { type: "choose" };

  const focus = (nextSection, nextIndex) => ({
    type: "focus",
    section: nextSection,
    index: nextIndex,
  });
  // In a right-to-left window the grid runs from the right, so the arrow
  // keys follow what the user sees.
  const forward =
    key === "ArrowRight" ? !rtl : key === "ArrowLeft" ? rtl : null;

  if (forward === true) {
    if (index + 1 < size) return focus(section, index + 1);
    const next = sectionAfter(section);
    return next < 0 ? { type: "stay" } : focus(next, 0);
  }
  if (forward === false) {
    if (index > 0) return focus(section, index - 1);
    const previous = sectionBefore(section);
    return previous < 0 ? { type: "stay" } : focus(previous, sizes[previous] - 1);
  }

  const column = index % cols;
  if (key === "ArrowDown") {
    if (index + cols < size) return focus(section, index + cols);
    // A shorter last row: go to its last icon rather than skip the row.
    if (Math.floor(index / cols) < Math.floor((size - 1) / cols)) {
      return focus(section, size - 1);
    }
    const next = sectionAfter(section);
    return next < 0
      ? { type: "stay" }
      : focus(next, Math.min(column, sizes[next] - 1));
  }
  // ArrowUp
  if (index - cols >= 0) return focus(section, index - cols);
  const previous = sectionBefore(section);
  if (previous < 0) return { type: "search" };
  const lastRowStart = Math.floor((sizes[previous] - 1) / cols) * cols;
  return focus(previous, Math.min(lastRowStart + column, sizes[previous] - 1));
}

// Keys that, pressed on an icon, mean the user is typing a search: one
// printable character (Shift for capitals is fine; Space is left to the icon
// button), or the first key of a dead-key accent or input-method sequence.
export function startsTyping(key) {
  const value = String(key ?? "");
  if (value === "Dead" || value === "Process") return true;
  return [...value].length === 1 && value !== " ";
}
