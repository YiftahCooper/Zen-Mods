// Which windows count as this window's synced copies (0.3.39, round 7), and how the
// copies are written. Until 0.3.38 the list required __SSi, which Zen 1.25 windows don't
// have, so it only ever held this window. It now follows Zen 1.25's own ZenWindowSync:
// windows from BrowserWindowTracker.orderedWindows that SessionStore tracks, not closed
// or closing, not private or unsynced, sharing this window's sync owner; this window
// must pass the same checks first; zen.window-sync.enabled plays no part. A tab's copy
// is the element with its id in each such window's document, as Zen's setter finds it.
// Simplified principle: Zen writes the saved address; the mod writes the Pin URL choice
// to this copy (with 0.3.38's own rollback) and to the other copies best effort. A copy
// that isn't written shows as a disagreement one Pin URL or Unpin URL click settles.
// Native proof: tools/windows_native.py.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../scripts/better-zen-folders.uc.mjs';

// Each window's copy of the tab: a pinned tab in a regular folder, found by id in its
// own document, as Zen's getItemFromWindow finds it.
function makeWindow(name, owner, extra = {}) {
  const folder = {isZenFolder: true, parentFolder: null};
  const make = (id, label) => ({id, localName: 'tab', name: label, isConnected: true, pinned: true, closing: false,
    attrs: new Set(), hasAttribute(n) { return this.attrs.has(n); }, closest: () => folder,
    state: {entries: [{url: 'https://example.test/current', title: 'Current'}], index: 1, image: null}});
  const tab = make('tab-1', name), second = make('tab-2', `${name}-2`), cmd = {id: 'cmd_close'};
  const win = {name, closed: false, sessionWindowId: name, gZenWindowSync: owner,
    gZenWorkspaces: {allStoredTabs: [tab, second], privateWindowOrDisabled: false},
    document: {getElementById: id => id === 'cmd_close' ? cmd : [tab, second].find(t => t.id === id) ?? null}, ...extra};
  tab.ownerDocument = second.ownerDocument = win.document;
  return {win, tab, second, cmd};
}

function world({prefs = {}} = {}) {
  const owner = {setPinnedInitialState() {}};
  const here = makeWindow('here', owner), other = makeWindow('other', owner);
  const host = here.win;
  Object.assign(host, {
    gZenStartup: {promiseInitialized: Promise.resolve()},
    Services: {prefs: {getBoolPref: (name, fallback) => name in prefs ? prefs[name] : fallback}},
    SessionStore: {getWindowId: win => win.sessionWindowId ?? null, getCustomTabValue: () => '', setCustomTabValue() {}},
    BrowserWindowTracker: {orderedWindows: [other.win, host]},
    console: {error() {}},
  });
  return {host, here, other, owner};
}

const names = (host, tab) => api.createBrowserFolderPinAdapters(host).getIntentTargets(tab).map(t => t.name);

test('a synced window Zen tracks is listed after this one', () => {
  const w = world();
  assert.deepEqual(names(w.host, w.here.tab), ['here', 'other']);
});

test('windows Zen does not write are left out, as in ZenWindowSync', () => {
  const cases = {
    'no SessionStore window id': win => { win.sessionWindowId = null; },
    closed: win => { win.closed = true; },
    'closing (Zen moves its tabs away)': win => { win._zenClosingWindow = true; },
    'private or unsynced': win => { win.gZenWorkspaces.privateWindowOrDisabled = true; },
    'no workspaces': win => { delete win.gZenWorkspaces.privateWindowOrDisabled; },
    'another sync owner': win => { win.gZenWindowSync = {}; },
  };
  for (const [label, change] of Object.entries(cases)) {
    const w = world();
    change(w.other.win);
    assert.deepEqual(names(w.host, w.here.tab), ['here'], label);
  }
});

// Each way this window, or Zen's pieces, can fail, with a healthy peer present.
const ORIGIN_FAILURES = {
  'this window private or unsynced': w => { w.host.gZenWorkspaces.privateWindowOrDisabled = true; },
  'this window has no workspaces state': w => { delete w.host.gZenWorkspaces.privateWindowOrDisabled; },
  'this window closed': w => { w.host.closed = true; },
  'this window closing': w => { w.host._zenClosingWindow = true; },
  'this window has no SessionStore id': w => { w.host.sessionWindowId = null; },
  'no sync owner': w => { w.host.gZenWindowSync = null; },
  'no getWindowId': w => { delete w.host.SessionStore.getWindowId; },
  'no tracker': w => { delete w.host.BrowserWindowTracker; w.host.ChromeUtils = {importESModule: () => { throw new Error('gone'); }}; },
  'tracker throws': w => { Object.defineProperty(w.host.BrowserWindowTracker, 'orderedWindows', {get() { throw new Error('gone'); }}); },
  'getWindowId throws': w => { w.host.SessionStore.getWindowId = () => { throw new Error('gone'); }; },
};

test('this window alone when it fails a check or Zen\'s pieces are missing or throw, even with a healthy peer', () => {
  for (const [label, change] of Object.entries(ORIGIN_FAILURES)) {
    const w = world();
    change(w);
    assert.deepEqual(names(w.host, w.here.tab), ['here'], label);
  }
});

test('the sync pref plays no part, as in Zen\'s own setter: off, missing or throwing, the peer is still a copy', () => {
  const cases = {
    off: w => { w.host.Services.prefs.getBoolPref = () => false; },
    'no pref reader': w => { delete w.host.Services; },
    'pref read throws': w => { w.host.Services.prefs.getBoolPref = () => { throw new Error('gone'); }; },
  };
  for (const [label, change] of Object.entries(cases)) {
    const w = world();
    change(w);
    assert.deepEqual(names(w.host, w.here.tab), ['here', 'other'], label);
  }
});

const BASELINE = {entry: {url: 'https://example.test/new', title: 'New'}, image: null};
function setterCalls(w) {
  const calls = [];
  w.owner.setPinnedInitialState = (tab, entry, image) => {
    calls.push(tab.name);
    for (const t of [w.here.tab, w.other.tab]) t._zenPinnedInitialState = {entry, image};
  };
  return calls;
}

test('the saved address is written through Zen\'s own setter, which reaches every window', () => {
  const w = world(), calls = setterCalls(w);
  api.createBrowserFolderPinAdapters(w.host).setSavedBaseline(w.here.tab, BASELINE);
  assert.deepEqual(calls, ['here']);
  assert.equal(w.other.tab._zenPinnedInitialState.entry.url, 'https://example.test/new');
});

test('the tracker module is imported when the window has no BrowserWindowTracker global', () => {
  const w = world();
  const tracker = w.host.BrowserWindowTracker;
  delete w.host.BrowserWindowTracker;
  const imported = [];
  w.host.ChromeUtils = {importESModule: url => { imported.push(url); return {BrowserWindowTracker: tracker}; }};
  assert.deepEqual(names(w.host, w.here.tab), ['here', 'other']);
  assert.deepEqual(imported, ['resource:///modules/BrowserWindowTracker.sys.mjs']);
});

test('the other window\'s copy is found by tab id: Pin URL saves both, a mismatch blocks, a duplicate is cleaned in both', () => {
  const w = world(), values = new Map();
  w.host.SessionStore.getCustomTabValue = (tab, key) => values.get(`${tab.name}:${key}`) ?? '';
  w.host.SessionStore.setCustomTabValue = (tab, key, value) => values.set(`${tab.name}:${key}`, value);
  const a = api.createBrowserFolderPinAdapters(w.host), store = new api.FolderPinIntentStore(a);
  store.write(w.here.tab, true, {peers: true});
  assert.equal(store.read(w.other.tab).explicit, true, 'the other window\'s copy holds the choice');
  assert.equal(a.getCommandBlockReason(w.here.tab), null);
  values.set(`other:${api.FOLDER_PIN_INTENT_KEY}`, JSON.stringify({schema: 1, tabId: 'tab-1', explicit: false}));
  assert.equal(a.getCommandBlockReason(w.here.tab), 'conflicting-intent');
  w.other.tab._zenPinnedInitialState = {entry: {url: 'https://example.test/'}};
  a.clearDuplicateState(w.here.tab);
  assert.equal(w.other.tab._zenPinnedInitialState, undefined);
  assert.equal(values.get(`other:${api.STICKY_TAB_KEY}`), '');
});

test('the folder rebuild treats an id used only in a synced window as taken', () => {
  const w = world();
  w.other.win.document = {getElementById: id => id === 'folder-there' ? {id} : null};
  w.host.ChromeUtils = {importESModule: () => ({})};
  const restore = api.createBrowserRestoreAdapters(w.host);
  assert.equal(restore.isIdFree('folder-there'), false);
  assert.equal(restore.isIdFree('folder-nowhere'), true);
  w.other.win.gZenWorkspaces.privateWindowOrDisabled = true;
  assert.equal(restore.isIdFree('folder-there'), true, 'an unsynced window\'s ids are not Zen\'s concern');
});

// ---- Round 7 re-check: one list of copies for every URL-pin command ----
// Zen's setter writes the element with the tab's id in each synced window's document,
// so the mod's list is found the same way; a command writes only when that list
// verifies, and the saved address, the Pin URL record and a rollback use the same list.

// A world the real adapters, policy and hooks can run in: Zen's setter writes by id in
// both documents (even a tab missing from a window's workspace list), records live in
// a fake SessionStore.
async function commandWorld() {
  const w = world(), values = new Map(), calls = [];
  const key = (tab, name) => `${tab.name}:${name}`;
  Object.assign(w.host.SessionStore, {
    getCustomTabValue: (tab, name) => values.get(key(tab, name)) ?? '',
    setCustomTabValue: (tab, name, value) => {
      if (w.fail?.(tab, name)) throw new Error('injected write failure');
      values.set(key(tab, name), value);
    },
    getTabState: tab => JSON.stringify(tab.state),
  });
  w.host.gZenWorkspaces.promiseInitialized = Promise.resolve();
  w.owner.setPinnedInitialState = (tab, entry, image) => {
    calls.push(tab.name);
    const initial = {entry, image};
    for (const win of [w.here.win, w.other.win]) {
      const target = win.document.getElementById(tab.id);
      if (target) target._zenPinnedInitialState = initial;
    }
  };
  const adapters = async () => {
    const a = api.createBrowserFolderPinAdapters(w.host, {flushTab: async () => {}});
    await a.ready;
    const store = new api.FolderPinIntentStore(a), policy = new api.FolderPinPolicy(a, store);
    policy.start();
    return {a, store, policy};
  };
  const first = await adapters();
  for (const tab of [w.here.tab, w.here.second]) first.store.write(tab, false, {peers: true});
  const intent = tab => first.store.read(tab).explicit;
  const both = (which = 'tab') => [intent(w.here[which]), intent(w.other[which])];
  const urls = (which = 'tab') => [w.here[which], w.other[which]].map(t => t._zenPinnedInitialState?.entry?.url);
  return {w, values, calls, adapters, ...first, intent, both, urls};
}
const breakDiscovery = w => { Object.defineProperty(w.host.BrowserWindowTracker, 'orderedWindows', {get() { throw new Error('gone'); }}); };
const conflictWith = (c, explicit) => c.values.set(`other:${api.FOLDER_PIN_INTENT_KEY}`,
  JSON.stringify({schema: 1, tabId: 'tab-1', explicit}));

test('Pin URL writes the other copy too, even one missing from its window\'s workspace list (found by id, as Zen finds it)', async () => {
  const c = await commandWorld();
  c.w.other.win.gZenWorkspaces.allStoredTabs = [c.w.other.second];
  assert.deepEqual(await c.policy.pin(c.w.here.tab), {ok: true});
  assert.deepEqual(c.calls, ['here']);
  assert.deepEqual(c.both(), [true, true]);
  assert.deepEqual(c.urls(), ['https://example.test/current', 'https://example.test/current']);
});

test('a copy that can\'t be written is left as it was: no refusal, no rollback, no mark; one click settles it', async () => {
  const c = await commandWorld();
  c.w.fail = (tab, name) => tab.name === 'other' && name === api.FOLDER_PIN_INTENT_KEY;
  assert.deepEqual(await c.policy.pin(c.w.here.tab), {ok: true});
  assert.deepEqual(c.both(), [true, false]);
  assert.equal(c.a.getCommandBlockReason(c.w.here.tab), 'conflicting-intent');
  assert.deepEqual(await c.policy.update(c.w.here.tab), {ok: false, reason: 'conflicting-intent'}, 'Use Current Page waits');
  assert.equal(c.a.coordinator.uncertain.size, 0);
  c.w.fail = null;
  assert.deepEqual(await c.policy.unpin(c.w.here.tab), {ok: true}, 'one click settles both');
  assert.deepEqual(c.both(), [false, false]);
  assert.equal(c.policy.blocked(c.w.here.tab), null);
});

test('when the window list can\'t be read, Pin URL and Unpin URL act on this window only, as 0.3.38 did', async () => {
  const c = await commandWorld();
  breakDiscovery(c.w);
  assert.deepEqual(await c.policy.pin(c.w.here.tab), {ok: true});
  assert.deepEqual(c.both(), [true, false]);
  const fresh = await commandWorld();
  fresh.store.write(fresh.w.here.tab, true, {peers: true});
  let fire;
  const grace = new api.FolderPinUnpinGrace({...fresh.a, setTimer: fn => { fire = fn; return 1; }, clearTimer() {}},
    fresh.store, fresh.policy);
  assert.deepEqual(await grace.toggle(fresh.w.here.tab, 5000), {ok: true, reason: 'pending'});
  breakDiscovery(fresh.w);
  await fire();
  assert.deepEqual(fresh.both(), [false, true], 'the delayed Unpin URL reached this window\'s copy only');
});

test('a failed Pin URL record write rolls back the address Zen broadcast to both copies', async () => {
  const c = await commandWorld();
  c.w.fail = (tab, name) => tab.name === 'here' && name === api.FOLDER_PIN_INTENT_KEY;
  assert.equal((await c.policy.pin(c.w.here.tab)).ok, false);
  assert.deepEqual(c.both(), [false, false]);
  assert.deepEqual(c.urls(), [undefined, undefined]);
});

function hooked(c) {
  const results = [], manager = {};
  for (const name of ['resetPinnedTab', 'editPinnedUrl', 'replacePinnedUrlWithCurrent', 'onCloseTabShortcut', '_onTabResetPinButton']) {
    manager[name] = () => 'native';
  }
  const listeners = new Map();
  Object.assign(c.w.host, {gZenPinnedTabManager: manager, gBrowser: {
    selectedTab: c.w.here.tab,
    removeTabs(tabs) { for (const t of tabs) t.isConnected = false; },
    async explicitUnloadTabs(tabs) { for (const t of tabs) t.attrs.add('pending'); return true; },
  }});
  Object.assign(c.w.host.document, {addEventListener: (n, f) => listeners.set(n, f), removeEventListener: n => listeners.delete(n)});
  c.a.preferences = {get: key => key === "folderTabClose" ? "close" : undefined};
  const hooks = new api.FolderPinNativeHooks(c.w.host, c.policy, c.a, r => results.push(r));
  hooks.start();
  const event = () => ({target: c.w.here.cmd, preventDefault() {}, stopImmediatePropagation() {}, getModifierState: () => false});
  return {manager, listeners, results, hooks, event};
}

test('a URL-pin conflict does not block Close, Unload (with a healthy tab) or the close command; Use Current Page still waits', async () => {
  const c = await commandWorld();
  c.store.write(c.w.here.tab, true, {peers: true});
  conflictWith(c, false);
  const h = hooked(c);
  assert.deepEqual(await c.policy.update(c.w.here.tab), {ok: false, reason: 'conflicting-intent'});
  assert.deepEqual(await h.manager.onCloseTabShortcut(h.event(), [c.w.here.tab, c.w.here.second], {alwaysUnload: true}), {ok: true});
  assert.deepEqual([c.w.here.tab, c.w.here.second].map(t => t.hasAttribute('pending')), [true, true]);
  assert.deepEqual(await h.manager.onCloseTabShortcut(h.event(), c.w.here.tab, {}), {ok: true});
  assert.equal(c.w.here.tab.isConnected, false);
  c.w.host.gBrowser.selectedTab = c.w.here.second;
  c.values.set(`other-2:${api.FOLDER_PIN_INTENT_KEY}`, JSON.stringify({schema: 1, tabId: 'tab-2', explicit: true}));
  assert.equal(c.a.getCommandBlockReason(c.w.here.second), 'conflicting-intent');
  h.listeners.get('command')(h.event());
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(h.results.at(-1), {ok: true}, 'the close command reports no refusal');
  assert.equal(c.w.here.second.isConnected, false);
  h.hooks.destroy();
});

test('a failed rollback marks this window\'s tab as 0.3.38 did: its commands wait, Pin URL included', async () => {
  const c = await commandWorld();
  c.w.fail = (tab, name) => tab.name === 'here' && name === api.FOLDER_PIN_INTENT_KEY;
  c.a.restoreBaseline = () => false;
  assert.deepEqual(await c.policy.pin(c.w.here.tab), {ok: false, reason: 'rollback-failed'});
  c.w.fail = null;
  assert.equal(c.policy.blocked(c.w.here.tab), 'uncertain-state');
  assert.equal(c.policy.blocked(c.w.here.tab, {resolving: true}), 'uncertain-state');
});

// Old (0.3.38 too): a folder made with two windows open; the other window's movement
// handler marks the moved tab uncertain and no copy has a record yet, so Close and Unload
// refuse until a restart. The way out: Keep URL Unpinned records "ordinary" on every copy
// and clears the mark, saving no address. Pin URL beside it only from a copy showing a real
// page: the other window's copy may hold only Zen's about:blank placeholder.
test('a marked tab with no records is freed by Keep URL Unpinned, or by Pin URL from a real page only', async () => {
  const c = await commandWorld();
  for (const name of ['here', 'other']) c.values.delete(`${name}:${api.FOLDER_PIN_INTENT_KEY}`);
  c.a.coordinator.uncertain.add('tab-1');
  c.w.here.tab.state = {entries: [{url: 'about:blank', title: ''}], index: 1, image: null};
  assert.equal(c.policy.blocked(c.w.here.tab, {closing: true}), 'uncertain-state', 'Close and Unload refuse');
  assert.equal(c.policy.needsChoice(c.w.here.tab), true);
  assert.deepEqual(await c.policy.pin(c.w.here.tab), {ok: false, reason: 'uncertain-state'}, 'Pin URL waits on a placeholder');
  assert.deepEqual(c.urls(), [undefined, undefined], 'no address saved');
  assert.deepEqual(await c.policy.unpin(c.w.here.tab), {ok: true});
  assert.deepEqual(c.both(), [false, false]);
  assert.deepEqual(c.urls(), [undefined, undefined], 'still no address saved');
  assert.equal(c.a.coordinator.uncertain.has('tab-1'), false);
  assert.equal(c.policy.needsChoice(c.w.here.tab), false);
  assert.equal(c.policy.blocked(c.w.here.tab, {closing: true}), null, 'Close and Unload work again');
  c.w.here.tab.state = {entries: [{url: 'https://example.test/current', title: 'Current'}], index: 1, image: null};
  assert.deepEqual(await c.policy.pin(c.w.here.tab), {ok: true}, 'then Pin URL works normally');
  assert.deepEqual(c.both(), [true, true]);
  const d = await commandWorld();
  for (const name of ['here', 'other']) d.values.delete(`${name}:${api.FOLDER_PIN_INTENT_KEY}`);
  d.a.coordinator.uncertain.add('tab-1');
  assert.deepEqual(await d.policy.pin(d.w.here.tab), {ok: true}, 'Pin URL from a real page');
  assert.deepEqual(d.both(), [true, true]);
  assert.deepEqual(d.urls(), ['https://example.test/current', 'https://example.test/current']);
  assert.equal(d.a.coordinator.uncertain.has('tab-1'), false);
  assert.equal(d.policy.blocked(d.w.here.tab, {closing: true}), null);
});

test('after a reload fills "ordinary" records, a tab still marked keeps the same way out', async () => {
  const c = await commandWorld();
  c.a.coordinator.uncertain.add('tab-1');
  assert.deepEqual(c.both(), [false, false], 'records filled by the start-up pass');
  assert.equal(c.policy.blocked(c.w.here.tab, {resolving: true}), 'uncertain-state');
  assert.equal(c.policy.needsChoice(c.w.here.tab), true);
  assert.deepEqual(await c.policy.unpin(c.w.here.tab), {ok: true});
  assert.equal(c.a.coordinator.uncertain.has('tab-1'), false);
  assert.equal(c.policy.blocked(c.w.here.tab, {closing: true}), null);
});

test('the way out stays closed when a copy is pinned, malformed or outside a regular folder', async () => {
  const c = await commandWorld();
  c.values.delete(`here:${api.FOLDER_PIN_INTENT_KEY}`);
  c.a.coordinator.uncertain.add('tab-1');
  for (const value of [JSON.stringify({schema: 1, tabId: 'tab-1', explicit: true}), 'bad']) {
    c.values.set(`other:${api.FOLDER_PIN_INTENT_KEY}`, value);
    assert.equal(c.policy.needsChoice(c.w.here.tab), false);
    assert.equal((await c.policy.unpin(c.w.here.tab)).ok, false);
    assert.equal(c.values.get(`other:${api.FOLDER_PIN_INTENT_KEY}`), value);
  }
  c.values.delete(`other:${api.FOLDER_PIN_INTENT_KEY}`);
  c.w.other.tab.closest = () => null;
  assert.equal(c.policy.needsChoice(c.w.here.tab), false);
  assert.deepEqual(await c.policy.unpin(c.w.here.tab), {ok: false, reason: 'uncertain-state'});
  assert.deepEqual([c.store.read(c.w.here.tab).status, c.store.read(c.w.other.tab).status], ['missing', 'missing']);
});

test('about:blank or an empty address is never captured as a new pinned URL', async () => {
  for (const url of ['about:blank', '']) {
    const c = await commandWorld();
    c.w.here.tab.state = {entries: [{url, title: ''}], index: 1, image: null};
    assert.equal((await c.policy.pin(c.w.here.tab)).ok, false, url);
    assert.deepEqual(c.urls(), [undefined, undefined], url);
    assert.deepEqual(c.both(), [false, false], url);
  }
  const c = await commandWorld();
  assert.throws(() => c.a.setSavedBaseline(c.w.here.tab, {entry: {url: '', title: ''}, image: null}));
});

test('an about:blank address saved before 0.3.39 is still re-applied (moves and undo keep working)', async () => {
  const c = await commandWorld();
  assert.doesNotThrow(() => c.a.setSavedBaseline(c.w.here.tab, {entry: {url: 'about:blank', title: ''}, image: null}));
  assert.deepEqual(c.urls(), ['about:blank', 'about:blank']);
});

// Finding 5's cause (0.3.40): a folder made in window 1 while window 2 is open. Zen's
// window sync mirrors it into window 2 from ZenWindowSync.sys.mjs: it pins window 2's copy,
// then calls window 2's gBrowser.zenHandleTabMove to put it in the folder. Up to 0.3.39,
// window 2's copy of the mod took that pinned root tab for an explicit user pin with no
// saved address: "Moved explicit pin has no saved baseline", and the tab was marked. The
// stand-in below is named as Zen's file, as Firefox reports it on the call stack.
const zenWindowSync = new Function('move', 'return move();\n//# sourceURL=resource:///modules/zen/ZenWindowSync.sys.mjs');

function moveWorld() {
  const w = world(), real = api.createBrowserFolderPinAdapters(w.host);
  const values = new Map(), errors = [], folder = {id: 'made'};
  const tab = {id: 'tab-1', localName: 'tab', pinned: true, scope: 'root', folder: null, baseline: null, isConnected: true,
    hasAttribute: () => false};
  const adapters = {getId: t => t.id, classify: t => t.scope, getLocation: t => t.folder, isNativePinned: t => t.pinned,
    getTabValue: t => values.get(t) ?? '', setTabValue: (t, k, v) => values.set(t, v),
    getSavedBaseline: t => structuredClone(t.baseline), setSavedBaseline: (t, v) => { t.baseline = structuredClone(v); return t.baseline; },
    captureBaseline: t => t.baseline, restoreBaseline: () => true, coordinator: {locks: new Map(), uncertain: new Set()},
    setRootPlacement() {}, isRestorationReady: () => true, getStartupResetEnabled: () => false,
    reportError: error => errors.push(error.message), isConnected: t => t.isConnected, isSyncMirror: real.isSyncMirror};
  const store = new api.FolderPinIntentStore(adapters);
  const lifecycle = new api.FolderPinLifecycle(adapters, store, {});lifecycle.start();
  const host = {gBrowser: {zenHandleTabMove(item, place) { place(); }}, gZenFolders: {}, gZenWorkspaces: {},
    document: {querySelectorAll: () => []}, addEventListener() {}, removeEventListener() {}};
  const hooks = new api.FolderPinOriginHooks(host, lifecycle, adapters, {get: () => false});hooks.start();
  const enterFolder = () => { tab.scope = 'regular-folder'; tab.folder = folder; };
  return {tab, adapters, store, hooks, errors, move: () => host.gBrowser.zenHandleTabMove(tab, enterFolder)};
}

test('Zen\'s mirrored move into another window is not taken for a pin with no saved address (finding 5)', async () => {
  const m = moveWorld();
  zenWindowSync(m.move);await m.hooks.flush();
  assert.equal(m.tab.folder?.id, 'made', 'Zen still moves the copy');
  assert.deepEqual(m.errors, [], 'no "Moved explicit pin has no saved baseline"');
  assert.equal(m.adapters.coordinator.uncertain.has('tab-1'), false, 'no mark: Close and Unload keep working');
  assert.equal(m.store.read(m.tab).status, 'missing', 'no choice recorded for the user');
});

test('the user\'s own move of a pinned tab with no saved address is still refused and marked, as before', async () => {
  const m = moveWorld();
  m.move();await m.hooks.flush();
  assert.ok(m.errors.includes('Moved explicit pin has no saved baseline'));
  assert.equal(m.adapters.coordinator.uncertain.has('tab-1'), true);
});

test('a mirrored move of a pinned tab with a saved address still keeps it URL-pinned, as before', async () => {
  const m = moveWorld();
  m.tab.baseline = {entry: {url: 'https://example.test/saved', title: 'Saved'}, image: null};
  zenWindowSync(m.move);await m.hooks.flush();
  assert.deepEqual(m.errors, []);
  assert.equal(m.store.read(m.tab).explicit, true);
  assert.equal(m.tab.baseline.entry.url, 'https://example.test/saved');
});
