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
const opened = items => ({opened: true, items});
const closed = items => ({opened: false, items});

test('an untouched menu in its own order is reset, and a row that arrived later is named as moving', () => {
  const root = savedRoot([['a'], ['c']]);
  const result = judgeSavedMenu(root, [opened([item('a'), item('b'), item('c')])]);
  assert.deepEqual(result, {verdict: 'reset', reasons: [], moves: ['b']});
  // A row added at the very end moves nowhere.
  assert.deepEqual(judgeSavedMenu(root, [opened([item('a'), item('c'), item('d')])]).moves, []);
});

test('every kind of edit keeps the menu, with its reason', () => {
  const live = [opened([item('a'), item('b')])];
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
});

test('a saved order other than the menu\'s own is kept, at the top level and inside a native submenu', () => {
  assert.deepEqual(judgeSavedMenu(savedRoot([['b'], ['a']]), [opened([item('a'), item('b')])]),
    {verdict: 'keep', reasons: ['order'], moves: []});
  const live = [opened([item('a'), item('tools', 'native-menu'), item('x', 'command', 'tools'), item('y', 'command', 'tools')])];
  assert.equal(judgeSavedMenu(savedRoot([['a'], ['tools', 'native-menu'], ['x', 'command', 'tools'], ['y', 'command', 'tools']]), live).verdict, 'reset');
  assert.deepEqual(judgeSavedMenu(savedRoot([['a'], ['tools', 'native-menu'], ['y', 'command', 'tools'], ['x', 'command', 'tools']]), live).reasons, ['order']);
  // A row saved under another parent than its own.
  assert.deepEqual(judgeSavedMenu(savedRoot([['a'], ['x'], ['tools', 'native-menu'], ['y', 'command', 'tools']]), live).reasons, ['order']);
});

test('review finding 3: a startup scan that matches a saved reorder cannot reset it', () => {
  // A mod builds B, A at startup, then A, Late, B when its menu opens. The user saved B, A.
  const root = savedRoot([['b'], ['a']]);
  const startup = [item('b'), item('a')], usable = [item('a'), item('late'), item('b')];
  assert.deepEqual(judgeSavedMenu(root, [closed(startup)]), {verdict: 'unsure', reasons: ['not-opened'], moves: []});
  assert.deepEqual(judgeSavedMenu(root, [opened(usable)]).verdict, 'keep');
  assert.deepEqual(judgeSavedMenu(root, [closed(startup), opened(usable)]).verdict, 'keep');
  // Two windows that order the menu differently keep it, whichever was opened.
  const untouched = savedRoot([['a'], ['b']]);
  assert.equal(judgeSavedMenu(untouched, [opened([item('a'), item('b')]), closed([item('b'), item('a')])]).verdict, 'keep');
  assert.equal(judgeSavedMenu(untouched, [opened([item('a'), item('b')]), opened([item('a'), item('b')])]).verdict, 'reset');
});

test('review finding 4: the menu is judged as saved, not merged with rows that arrived later', () => {
  // Saved A, C; a mod now puts B between them. Merging would append B (A, C, B)
  // and look like a reorder; the saved menu itself is untouched.
  const saved = savedRoot([['a'], ['c']]), live = [opened([item('a'), item('b'), item('c')])];
  assert.equal(judgeSavedMenu(saved, live).verdict, 'reset');
  const merged = savedRoot([['a'], ['c'], ['b']]);
  assert.equal(judgeSavedMenu(merged, live).verdict, 'keep');
});

test('unsure menus are left alone: missing rows, remembered rows and unusable scans', () => {
  const root = savedRoot([['a'], ['gone']]);
  assert.deepEqual(judgeSavedMenu(root, [opened([item('a')])]), {verdict: 'unsure', reasons: ['missing'], moves: []});
  // A remembered row is shown for editing but is not in the menu.
  assert.equal(judgeSavedMenu(root, [opened([item('a'), {...item('gone'), available: false, remembered: true}])]).verdict, 'unsure');
  // A row whose kind changed.
  assert.equal(judgeSavedMenu(savedRoot([['a'], ['b']]), [opened([item('a'), item('b', 'native-menu')])]).verdict, 'unsure');
  // Duplicate keys cannot be placed, so they count as missing.
  assert.equal(judgeSavedMenu(savedRoot([['a'], ['b']]), [opened([item('a'), item('b'), item('b')])]).verdict, 'unsure');
  assert.equal(judgeSavedMenu(savedRoot([['a']]), []).verdict, 'unsure');
  // A closed scan may lack a row its owner builds on opening; the opened scan has it.
  const lazy = savedRoot([['a'], ['late'], ['b']]);
  assert.equal(judgeSavedMenu(lazy, [opened([item('a'), item('late'), item('b')]), closed([item('a'), item('b')])]).verdict, 'reset');
  // But a closed scan still objects to the order of the rows it has.
  assert.equal(judgeSavedMenu(lazy, [opened([item('a'), item('late'), item('b')]), closed([item('b'), item('a')])]).verdict, 'keep');
  assert.equal(judgeSavedMenu(null, [opened([item('a')])]).verdict, 'unsure');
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

// The settings panel: lists first, saves only after confirmation, rechecks.
function fixture({roots, windows}) {
  const dom = makeDOM(); let state = createState(); state.options.iconSize = 18;
  Object.assign(state.roots, roots); state = validateState(state);
  let raw = serializeState(state), saves = 0, live = windows;
  const listeners = new Set();
  const store = {read: () => ({state, raw, error: null}),
    save(next, expected) { if (expected !== raw) throw Error('Settings changed in another window.'); state = next; raw = serializeState(next); saves++; for (const fn of listeners) fn(); },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }, undo() {}, resetInvalid() {}, canUndo: () => saves > 0};
  // Each window's current scan doubles as its last opened scan when `opened` is set.
  const registry = {getInventory: () => live[0] || [], subscribe: () => () => {},
    getAllScans: () => live.map(inventory => ({inventory, opened: inventory.filter(menu => menu.opened)}))};
  const icons = {catalog: () => [], resolve: () => ({type: 'text', text: '◇'})};
  const ui = createSettingsUI(dom.window, {store, registry, icons}); dom.window.document.body.append(ui.element);
  return {dom, ui, el: ui.element, get state() { return state; }, get raw() { return raw; }, get saves() { return saves; },
    setWindows(next) { live = next; }, external(next) { state = validateState(next); raw = serializeState(state); }};
}
function openTidy(f) {
  f.el.querySelector('[data-cme-toolbar="options"]').click();
  f.el.querySelector('[data-cme-tidy]').click();
  return f.el.querySelector('[data-cme-popover="tidy"]');
}
const page = (items, open = true) => ({id: 'contentAreaContextMenu', label: 'Page menu', opened: open, items});
const tabs = (items, open = true) => ({id: 'tabContextMenu', label: 'Tab menu', opened: open, items});

test('the Tidy panel lists each saved menu in plain words and changes nothing until confirmed', () => {
  const named = savedRoot([['x'], ['y']]); named.records.y.name = 'Mine';
  const f = fixture({roots: {contentAreaContextMenu: savedRoot([['a'], ['c']]), tabContextMenu: named, zenFolderActions: savedRoot([['f']])},
    windows: [[page([item('a'), item('b'), item('c')]), tabs([item('x'), item('y')])]]});
  const panel = openTidy(f), text = panel.textContent;
  assert.match(text, /Reset: no changes of yours found/);
  assert.match(text, /Page menu/);
  assert.match(text, /These rows leave the bottom for their own place: Live b\./);
  assert.match(text, /Left as they are: they have your changes/);
  assert.match(text, /Tab menu: renamed rows\./);
  assert.match(text, /Left as they are: not sure/);
  assert.match(text, /Folder menu: Open this menu once, then come back\./);
  assert.deepEqual([...panel.querySelectorAll('[data-cme-tidy-menu]')].map(box => box.dataset.cmeTidyMenu), ['contentAreaContextMenu']);
  assert.equal(panel.querySelector('[data-cme-tidy-confirm]').textContent, 'Reset 1 menu');
  assert.equal(f.saves, 0);
  panel.querySelector('[data-cme-tidy-cancel]').click();
  assert.equal(f.el.querySelector('[data-cme-popover="tidy"]'), null);
  assert.equal(f.saves, 0);
});

test('confirming resets only the ticked menus and keeps the rest exactly as saved', () => {
  const named = savedRoot([['x'], ['y']]); named.records.y.name = 'Mine';
  const f = fixture({roots: {contentAreaContextMenu: savedRoot([['a'], ['c']]), tabContextMenu: named},
    windows: [[page([item('a'), item('b'), item('c')]), tabs([item('x'), item('y')])]]});
  const before = JSON.parse(f.raw);
  openTidy(f).querySelector('[data-cme-tidy-confirm]').click();
  assert.equal(f.saves, 1);
  const after = JSON.parse(f.raw);
  assert.equal(after.roots.contentAreaContextMenu, undefined);
  assert.deepEqual(after.roots.tabContextMenu, before.roots.tabContextMenu);
  assert.deepEqual(after.options, before.options);
  assert.match(f.el.querySelector('[data-cme-status]').textContent, /1 menu reset\. Undo puts it back\./);
});

test('unticking every menu disables Reset; unticking one keeps it', () => {
  const f = fixture({roots: {contentAreaContextMenu: savedRoot([['a']]), tabContextMenu: savedRoot([['x']])},
    windows: [[page([item('a')]), tabs([item('x')])]]});
  const panel = openTidy(f), boxes = [...panel.querySelectorAll('[data-cme-tidy-menu]')], confirm = panel.querySelector('[data-cme-tidy-confirm]');
  assert.equal(confirm.textContent, 'Reset 2 menus');
  boxes[0].click();
  assert.equal(confirm.textContent, 'Reset 1 menu');
  boxes[1].click();
  assert.equal(confirm.disabled, true);
  boxes[1].click(); confirm.click();
  assert.equal(f.saves, 1);
  assert.ok(f.state.roots.contentAreaContextMenu);
  assert.equal(f.state.roots.tabContextMenu, undefined);
});

test('nothing is saved when the settings or the menus changed while the list was open', () => {
  const f = fixture({roots: {contentAreaContextMenu: savedRoot([['a'], ['b']])}, windows: [[page([item('a'), item('b')])]]});
  let panel = openTidy(f);
  const changed = validateState(f.state); changed.options.iconSize = 20; f.external(changed);
  panel.querySelector('[data-cme-tidy-confirm]').click();
  assert.equal(f.saves, 0);
  assert.match(f.el.querySelector('[data-cme-status]').textContent, /Settings changed/);
  // The menu now opens in another order (a mod moved a row): no longer safe to reset.
  panel = openTidy(f);
  f.setWindows([[page([item('b'), item('a')])]]);
  panel.querySelector('[data-cme-tidy-confirm]').click();
  assert.equal(f.saves, 0);
  assert.ok(f.state.roots.contentAreaContextMenu);
  assert.match(f.el.querySelector('[data-cme-status]').textContent, /A menu changed while this list was open/);
  assert.match(f.el.querySelector('[data-cme-popover="tidy"]').textContent, /a changed order/);
});

test('with no saved menu the panel says so and offers no Reset', () => {
  const f = fixture({roots: {}, windows: [[page([item('a')])]]});
  const panel = openTidy(f);
  assert.match(panel.textContent, /No menu is saved, so there is nothing to tidy\./);
  assert.equal(panel.querySelector('[data-cme-tidy-confirm]'), null);
});
