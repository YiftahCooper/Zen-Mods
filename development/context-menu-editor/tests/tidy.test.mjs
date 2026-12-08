// Tidy Saved Menus (r2-9, 0.2.12): the judgement must never lose an edit, must
// leave a menu alone when unsure, and nothing may change without confirmation.
import test from 'node:test';
import assert from 'node:assert/strict';
import {makeDOM} from './dom.mjs';
import {createState, validateState, serializeState, judgeSavedMenu, withoutMenus} from '../src/model.mjs';
import {createSettingsUI} from '../src/settings-ui.mjs';

const item = (key, kind = 'command', parentKey = null, extra = {}) => ({key, kind, label: `Live ${key}`, parentKey,
  nativeId: key, available: true, boundary: parentKey, ...extra});
const record = (kind = 'command', extra = {}) => ({kind, hidden: false, removed: false, showIcon: true,
  ...(['native-menu', 'submenu'].includes(kind) ? {children: []} : {}), ...extra});
/** A menu as 0.2.10 saved it: every row, in the order it had then. */
function savedRoot(keys, extra = {}) {
  const root = {children: [], records: {}};
  for (const [key, kind = 'command', parent = null] of keys) {
    root.records[key] = record(kind);
    (parent === null ? root.children : root.records[parent].children).push(key);
  }
  return {...root, ...extra};
}
/** One browser window: the distinct scans taken while the menu was open, and its latest scan. */
const win = (openings, current = openings.at(-1) ?? null, extra = {}) => ({openings, current, ...extra});
const candidate = moves => ({verdict: 'candidate', reasons: ['order-unknown'], moves});

test('an untouched-looking menu is only a candidate, never a ticked reset, and a later row is named as moving', () => {
  const root = savedRoot([['a'], ['c']]);
  assert.deepEqual(judgeSavedMenu(root, [win([[item('a'), item('b'), item('c')]])]), candidate(['b']));
  // A row added at the very end moves nowhere.
  assert.deepEqual(judgeSavedMenu(root, [win([[item('a'), item('c'), item('d')]])]).moves, []);
});

test('Codex finding 1: a deliberate reorder that now matches the menu\'s own order is not offered as unedited', () => {
  // The menu was B, A; the user moved A above B and saved A, B. Today the menu is A, X, B.
  // Tidy cannot tell this from an untouched A, B, so it only ever offers it, unticked.
  const result = judgeSavedMenu(savedRoot([['a'], ['b']]), [win([[item('a'), item('x'), item('b')]])]);
  assert.equal(result.verdict, 'candidate');
  assert.deepEqual(result.reasons, ['order-unknown']);
});

test('every kind of edit keeps the menu, with its reason', () => {
  const live = [win([[item('a'), item('b')]])];
  const cases = [
    [{name: 'Mine'}, 'name'], [{icon: {kind: 'text', text: '★'}}, 'icon'], [{showIcon: false}, 'icon'],
    [{iconOwner: true}, 'icon'], [{hidden: true}, 'hidden'], [{removed: true}, 'removed'],
  ];
  for (const [patch, reason] of cases) {
    const root = savedRoot([['a'], ['b']]);
    Object.assign(root.records.b, patch);
    assert.deepEqual(judgeSavedMenu(root, live), {verdict: 'keep', reasons: [reason], moves: []}, JSON.stringify(patch));
  }
  const submenu = savedRoot([['a'], ['b']]);
  submenu.records.mine = record('submenu', {name: 'Mine'}); submenu.children.push('mine');
  assert.deepEqual(judgeSavedMenu(submenu, live).reasons, ['submenu']);
  const separator = savedRoot([['a'], ['b']]);
  separator.records.line = record('separator', {owned: true}); separator.children.push('line');
  assert.deepEqual(judgeSavedMenu(separator, live).reasons, ['separator']);
  assert.deepEqual(judgeSavedMenu(savedRoot([['a'], ['b']], {hideUnavailable: true}), live).reasons, ['menu-setting']);
  assert.deepEqual(judgeSavedMenu(savedRoot([['a'], ['b']], {legacyHiddenIds: ['zz']}), live).reasons, ['menu-setting']);
  // Even a menu that is not open anywhere keeps its edits: the verdict is keep, not unsure.
  const named = savedRoot([['a']]); named.records.a.name = 'Mine';
  assert.equal(judgeSavedMenu(named, []).verdict, 'keep');
  assert.equal(judgeSavedMenu(named, [], {complete: false}).verdict, 'keep');
});

test('a saved order other than the menu\'s own is kept, at the top level and inside a native submenu', () => {
  assert.deepEqual(judgeSavedMenu(savedRoot([['b'], ['a']]), [win([[item('a'), item('b')]])]),
    {verdict: 'keep', reasons: ['order'], moves: []});
  const live = [win([[item('a'), item('tools', 'native-menu'), item('x', 'command', 'tools'), item('y', 'command', 'tools')]])];
  assert.equal(judgeSavedMenu(savedRoot([['a'], ['tools', 'native-menu'], ['x', 'command', 'tools'], ['y', 'command', 'tools']]), live).verdict, 'candidate');
  assert.deepEqual(judgeSavedMenu(savedRoot([['a'], ['tools', 'native-menu'], ['y', 'command', 'tools'], ['x', 'command', 'tools']]), live).reasons, ['order']);
  // A row saved under another parent than its own.
  assert.deepEqual(judgeSavedMenu(savedRoot([['a'], ['x'], ['tools', 'native-menu'], ['y', 'command', 'tools']]), live).reasons, ['order']);
});

test('review finding 3: a startup scan that matches a saved reorder cannot reset it', () => {
  // A mod builds B, A at startup, then A, Late, B when its menu opens. The user saved B, A.
  const root = savedRoot([['b'], ['a']]);
  const startup = [item('b'), item('a')], usable = [item('a'), item('late'), item('b')];
  assert.deepEqual(judgeSavedMenu(root, [win([], startup)]), {verdict: 'unsure', reasons: ['not-opened'], moves: []});
  assert.deepEqual(judgeSavedMenu(root, [win([usable])]).verdict, 'keep');
  assert.deepEqual(judgeSavedMenu(root, [win([usable], startup)]).verdict, 'keep');
});

test('Codex finding 2: every window must have opened the menu, and any order seen this session counts', () => {
  const untouched = savedRoot([['a'], ['b']]);
  // Window A opened A, B. Window B shows A, B while closed but its owner makes it B, A on opening.
  assert.deepEqual(judgeSavedMenu(untouched, [win([[item('a'), item('b')]]), win([], [item('a'), item('b')])]),
    {verdict: 'unsure', reasons: ['not-opened'], moves: []});
  // Once window B has opened it, its own order differs from the saved one: kept.
  assert.equal(judgeSavedMenu(untouched, [win([[item('a'), item('b')]]), win([[item('b'), item('a')]])]).verdict, 'keep');
  // One window that opened the menu in two orders during the session: kept, even if the latest matches.
  assert.equal(judgeSavedMenu(untouched, [win([[item('b'), item('a')], [item('a'), item('b')]])]).verdict, 'keep');
  // A window that could not be asked, or no window at all: not sure.
  assert.deepEqual(judgeSavedMenu(untouched, [win([[item('a'), item('b')]])], {complete: false}).reasons, ['windows']);
  assert.deepEqual(judgeSavedMenu(untouched, []).reasons, ['windows']);
  // More distinct openings than the controller keeps: not sure.
  assert.deepEqual(judgeSavedMenu(untouched, [win([[item('a'), item('b')]], undefined, {overflow: true})]).reasons, ['differs']);
  // Two windows that agree are a candidate.
  assert.equal(judgeSavedMenu(untouched, [win([[item('a'), item('b')]]), win([[item('a'), item('b')]])]).verdict, 'candidate');
});

test('Codex finding 3: openings or windows that would move different rows are not sure', () => {
  const root = savedRoot([['a'], ['b']]);
  // The panel saw A, B, X (nothing moves); the menu then opened as A, X, B (X moves).
  assert.deepEqual(judgeSavedMenu(root, [win([[item('a'), item('b'), item('x')], [item('a'), item('x'), item('b')]])]).reasons, ['differs']);
  // Two windows that predict different moves.
  assert.deepEqual(judgeSavedMenu(root, [win([[item('a'), item('b'), item('x')]]), win([[item('a'), item('x'), item('b')]])]).reasons, ['differs']);
  // A closed scan that now puts X between them predicts a move no opening showed.
  assert.deepEqual(judgeSavedMenu(root, [win([[item('a'), item('b'), item('x')]], [item('a'), item('x'), item('b')])]).reasons, ['differs']);
  // A closed scan that lacks a row built on opening predicts fewer moves: fine.
  assert.deepEqual(judgeSavedMenu(root, [win([[item('a'), item('x'), item('b')]], [item('a'), item('b')])]), candidate(['x']));
});

test('review finding 4: the menu is judged as saved, not merged with rows that arrived later', () => {
  // Saved A, C; a mod now puts B between them. Merging would append B (A, C, B)
  // and look like a reorder; the saved menu itself has no edit.
  const saved = savedRoot([['a'], ['c']]), live = [win([[item('a'), item('b'), item('c')]])];
  assert.equal(judgeSavedMenu(saved, live).verdict, 'candidate');
  const merged = savedRoot([['a'], ['c'], ['b']]);
  assert.equal(judgeSavedMenu(merged, live).verdict, 'keep');
});

test('unsure menus are left alone: missing rows, remembered rows and unusable scans', () => {
  const root = savedRoot([['a'], ['gone']]);
  assert.deepEqual(judgeSavedMenu(root, [win([[item('a')]])]), {verdict: 'unsure', reasons: ['missing'], moves: []});
  // A remembered row is shown for editing but is not in the menu.
  assert.equal(judgeSavedMenu(root, [win([[item('a'), {...item('gone'), available: false, remembered: true}]])]).verdict, 'unsure');
  // A row whose kind changed.
  assert.equal(judgeSavedMenu(savedRoot([['a'], ['b']]), [win([[item('a'), item('b', 'native-menu')]])]).verdict, 'unsure');
  // Duplicate keys cannot be placed, so they count as unclear.
  assert.equal(judgeSavedMenu(savedRoot([['a'], ['b']]), [win([[item('a'), item('b'), item('b')]])]).verdict, 'unsure');
  // A closed scan may lack a row its owner builds on opening; the opening has it.
  const lazy = savedRoot([['a'], ['late'], ['b']]);
  assert.equal(judgeSavedMenu(lazy, [win([[item('a'), item('late'), item('b')]], [item('a'), item('b')])]).verdict, 'candidate');
  // But a closed scan still objects to the order of the rows it has.
  assert.equal(judgeSavedMenu(lazy, [win([[item('a'), item('late'), item('b')]], [item('b'), item('a')])]).verdict, 'keep');
  assert.equal(judgeSavedMenu(null, [win([[item('a')]])]).verdict, 'unsure');
});

test('withoutMenus removes only the chosen menus and keeps everything else exactly', () => {
  const state = createState();
  state.options.iconSize = 20;
  state.roots.content = savedRoot([['a'], ['b']]);
  state.roots.tab = savedRoot([['x'], ['y']]); state.roots.tab.records.y.name = 'Mine';
  const next = withoutMenus(state, ['content']);
  assert.equal(next.roots.content, undefined);
  assert.equal(JSON.stringify(next.roots.tab), JSON.stringify(validateState(state).roots.tab));
  assert.deepEqual(next.options, validateState(state).options);
  assert.equal(serializeState(next), JSON.stringify(next));
  assert.throws(() => withoutMenus(state, ['missing']), /no longer saved/);
});

test('review finding 5: a state too large to save as it is fails instead of trimming another menu', () => {
  const state = createState();
  state.roots.content = savedRoot([['a']]);
  // Over the 512 KiB write budget but readable: unedited `mod:` rows that the
  // write fitting would otherwise drop, and one moved mod row.
  const big = {children: [], records: {}};
  for (let i = 0; i < 2500; i++) { const key = `mod:${'x'.repeat(100)}-${i}`; big.records[key] = record(); big.children.push(key); }
  big.children.reverse();
  state.roots.tab = big;
  assert.ok(JSON.stringify(state).length > 512 * 1024 && JSON.stringify(state).length < 1024 * 1024);
  // The ordinary write path would make room by dropping rows of the other menu.
  const plain = validateState(state); delete plain.roots.content;
  assert.ok(JSON.parse(serializeState(plain)).roots.tab.children.length < 2500);
  assert.throws(() => withoutMenus(state, ['content']), /too large to tidy safely/);
});

// The settings panel: lists first, ticks nothing itself, saves only after
// confirmation, and rechecks that each ticked menu still does what it said.
function fixture({roots, windows, complete = true}) {
  const dom = makeDOM(); let state = createState(); state.options.iconSize = 18;
  Object.assign(state.roots, roots); state = validateState(state);
  let raw = serializeState(state), saves = 0, live = windows, whole = complete;
  const listeners = new Set();
  const store = {read: () => ({state, raw, error: null}),
    save(next, expected) { if (expected !== raw) throw Error('Settings changed in another window.'); state = next; raw = serializeState(next); saves++; for (const fn of listeners) fn(); },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }, undo() {}, resetInvalid() {}, canUndo: () => saves > 0};
  // Each window's current scan doubles as its one opening when `opened` is set;
  // `openings` gives a menu several distinct openings.
  const registry = {getInventory: () => live[0] || [], subscribe: () => () => {},
    getAllScans: () => ({complete: whole, windows: live.map(inventory => ({inventory,
      opened: inventory.filter(menu => menu.opened).map(menu => ({id: menu.id, scans: menu.openings || [menu.items]}))}))})};
  const icons = {catalog: () => [], resolve: () => ({type: 'text', text: '◇'})};
  const ui = createSettingsUI(dom.window, {store, registry, icons}); dom.window.document.body.append(ui.element);
  return {dom, ui, el: ui.element, get state() { return state; }, get raw() { return raw; }, get saves() { return saves; },
    setWindows(next) { live = next; }, setComplete(next) { whole = next; }, external(next) { state = validateState(next); raw = serializeState(state); }};
}
function openTidy(f) {
  f.el.querySelector('[data-cme-toolbar="options"]').click();
  f.el.querySelector('[data-cme-tidy]').click();
  return f.el.querySelector('[data-cme-popover="tidy"]');
}
const tidyPanel = f => f.el.querySelector('[data-cme-popover="tidy"]');
const boxesOf = panel => [...panel.querySelectorAll('[data-cme-tidy-menu]')];
const page = (items, open = true, extra = {}) => ({id: 'contentAreaContextMenu', label: 'Page Menu', opened: open, items, ...extra});
const tabs = (items, open = true, extra = {}) => ({id: 'tabContextMenu', label: 'Tab Menu', opened: open, items, ...extra});

test('the Tidy panel lists each saved menu in plain words, ticks nothing, and changes nothing until confirmed', () => {
  const named = savedRoot([['x'], ['y']]); named.records.y.name = 'Mine';
  const f = fixture({roots: {contentAreaContextMenu: savedRoot([['a'], ['c']]), tabContextMenu: named, zenFolderActions: savedRoot([['f']])},
    windows: [[page([item('a'), item('b'), item('c')]), tabs([item('x'), item('y')])]]});
  const panel = openTidy(f), text = panel.textContent;
  assert.match(text, /Reset only if you never moved their rows/);
  assert.match(text, /Tidy can't tell whether you chose that order, so it ticks nothing\./);
  assert.match(text, /Page Menu/);
  assert.match(text, /These rows leave the bottom for their own place: Live b\./);
  assert.match(text, /Left as they are: they have your changes/);
  assert.match(text, /Tab Menu: renamed rows\./);
  assert.match(text, /Left as they are: not sure/);
  assert.match(text, /Folder Menu: Open this menu once in every Zen window, then come back\./);
  assert.deepEqual(boxesOf(panel).map(box => [box.dataset.cmeTidyMenu, box.checked]), [['contentAreaContextMenu', false]]);
  const confirm = panel.querySelector('[data-cme-tidy-confirm]');
  assert.equal(confirm.textContent, 'Reset 0 Menus');
  assert.equal(confirm.disabled, true);
  confirm.click();
  assert.equal(f.saves, 0);
  panel.querySelector('[data-cme-tidy-cancel]').click();
  assert.equal(tidyPanel(f), null);
  assert.equal(f.saves, 0);
});

test('confirming resets only the ticked menus and keeps the rest exactly as saved', () => {
  const named = savedRoot([['x'], ['y']]); named.records.y.name = 'Mine';
  const f = fixture({roots: {contentAreaContextMenu: savedRoot([['a'], ['c']]), tabContextMenu: named},
    windows: [[page([item('a'), item('b'), item('c')]), tabs([item('x'), item('y')])]]});
  const before = JSON.parse(f.raw);
  const panel = openTidy(f);
  boxesOf(panel)[0].click();
  assert.equal(panel.querySelector('[data-cme-tidy-confirm]').textContent, 'Reset 1 Menu');
  panel.querySelector('[data-cme-tidy-confirm]').click();
  assert.equal(f.saves, 1);
  const after = JSON.parse(f.raw);
  assert.equal(after.roots.contentAreaContextMenu, undefined);
  assert.deepEqual(after.roots.tabContextMenu, before.roots.tabContextMenu);
  assert.deepEqual(after.options, before.options);
  assert.match(f.el.querySelector('[data-cme-status]').textContent, /1 menu reset\. Undo puts it back\./);
});

test('ticking and unticking; only the ticked menu is reset', () => {
  const f = fixture({roots: {contentAreaContextMenu: savedRoot([['a']]), tabContextMenu: savedRoot([['x']])},
    windows: [[page([item('a')]), tabs([item('x')])]]});
  const panel = openTidy(f), boxes = boxesOf(panel), confirm = panel.querySelector('[data-cme-tidy-confirm]');
  boxes[0].click(); boxes[1].click();
  assert.equal(confirm.textContent, 'Reset 2 Menus');
  boxes[0].click();
  assert.equal(confirm.textContent, 'Reset 1 Menu');
  confirm.click();
  assert.equal(f.saves, 1);
  assert.ok(f.state.roots.contentAreaContextMenu);
  assert.equal(f.state.roots.tabContextMenu, undefined);
});

test('nothing is saved when the settings changed while the list was open', () => {
  const f = fixture({roots: {contentAreaContextMenu: savedRoot([['a'], ['b']])}, windows: [[page([item('a'), item('b')])]]});
  const panel = openTidy(f);
  boxesOf(panel)[0].click();
  const changed = validateState(f.state); changed.options.iconSize = 20; f.external(changed);
  panel.querySelector('[data-cme-tidy-confirm]').click();
  assert.equal(f.saves, 0);
  assert.match(f.el.querySelector('[data-cme-status]').textContent, /Settings changed/);
});

test('Codex finding 3: confirming saves nothing when a ticked menu would now do something else, says what, and keeps the other choices', () => {
  const f = fixture({roots: {contentAreaContextMenu: savedRoot([['a'], ['b']]), tabContextMenu: savedRoot([['x'], ['y']]), zenFolderActions: savedRoot([['f'], ['g']])},
    windows: [[page([item('a'), item('b'), item('c')]), tabs([item('x'), item('y')]), {id: 'zenFolderActions', label: 'Folder Menu', opened: true, items: [item('f'), item('g')]}]]});
  let panel = openTidy(f);
  assert.match(panel.textContent, /Nothing moves now/);
  const [pageBox, tabBox] = boxesOf(panel);
  pageBox.click(); tabBox.click();
  // The page menu then opens as A, C, B: C would now move, which the list did not say.
  f.setWindows([[page([item('a'), item('c'), item('b')], true, {openings: [[item('a'), item('b'), item('c')], [item('a'), item('c'), item('b')]]}),
    tabs([item('x'), item('y')]), {id: 'zenFolderActions', label: 'Folder Menu', opened: true, items: [item('f'), item('g')]}]]);
  panel.querySelector('[data-cme-tidy-confirm]').click();
  assert.equal(f.saves, 0);
  assert.ok(f.state.roots.contentAreaContextMenu && f.state.roots.tabContextMenu);
  assert.match(f.el.querySelector('[data-cme-status]').textContent,
    /Nothing was reset\. Page Menu changed while this list was open: it is now left as it is: It has looked different between openings or between windows/);
  panel = tidyPanel(f);
  assert.match(panel.textContent, /Page Menu: It has looked different/);
  // The Tab Menu stays ticked, the Folder Menu the user left unticked stays unticked.
  assert.deepEqual(boxesOf(panel).map(box => [box.dataset.cmeTidyMenu, box.checked]), [['tabContextMenu', true], ['zenFolderActions', false]]);
});

test('Codex finding 3: a ticked menu whose moves changed is unticked and must be ticked again', () => {
  const f = fixture({roots: {contentAreaContextMenu: savedRoot([['a'], ['b']])}, windows: [[page([item('a'), item('b'), item('c')])]]});
  let panel = openTidy(f);
  boxesOf(panel)[0].click();
  // Now the only opening seen predicts that C moves (a new session's list, say).
  f.setWindows([[page([item('a'), item('c'), item('b')])]]);
  panel.querySelector('[data-cme-tidy-confirm]').click();
  assert.equal(f.saves, 0);
  assert.match(f.el.querySelector('[data-cme-status]').textContent, /Page Menu changed while this list was open: These rows leave the bottom for their own place: Live c\./);
  panel = tidyPanel(f);
  assert.deepEqual(boxesOf(panel).map(box => box.checked), [false]);
  boxesOf(panel)[0].click(); panel.querySelector('[data-cme-tidy-confirm]').click();
  assert.equal(f.saves, 1);
});

test('Codex finding 2: a window that could not be checked or has not opened the menu leaves it alone', () => {
  const roots = {contentAreaContextMenu: savedRoot([['a'], ['b']])};
  let f = fixture({roots, windows: [[page([item('a'), item('b')])]], complete: false});
  let panel = openTidy(f);
  assert.match(panel.textContent, /Page Menu: A Zen window could not be checked\./);
  assert.equal(boxesOf(panel).length, 0);
  f = fixture({roots, windows: [[page([item('a'), item('b')])], [page([item('a'), item('b')], false)]]});
  panel = openTidy(f);
  assert.match(panel.textContent, /Page Menu: Open this menu once in every Zen window/);
  assert.equal(boxesOf(panel).length, 0);
});

test('with no saved menu the panel says so and offers no Reset', () => {
  const f = fixture({roots: {}, windows: [[page([item('a')])]]});
  const panel = openTidy(f);
  assert.match(panel.textContent, /No menu is saved, so there is nothing to tidy\./);
  assert.equal(panel.querySelector('[data-cme-tidy-confirm]'), null);
});
