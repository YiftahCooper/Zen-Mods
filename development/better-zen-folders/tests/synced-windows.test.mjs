// Which windows count as this window's synced copies (0.3.39, round 7).
// Until 0.3.38 the list required __SSi, which Zen 1.25 windows don't have, so it only
// ever held this window. It now follows Zen 1.25's own ZenWindowSync: windows from
// BrowserWindowTracker.orderedWindows that SessionStore tracks (getWindowId), not
// closed or closing, not private or unsynced, sharing this window's sync owner. This
// window must pass the same checks before any peer is admitted. Zen's
// setPinnedInitialState writes every such window whatever zen.window-sync.enabled says,
// so the pref plays no part, and the saved address is written only when the mod's
// copies are exactly the ones Zen would write (review fixes). Re-check fixes: the copies
// are found by id in each window's document, as Zen's setter finds them, and every URL-pin
// command runs only while that list verifies. Native proof: tools/windows_native.py.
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

test('the saved address is written through Zen when the copies are exactly the ones Zen writes', () => {
  const w = world(), calls = setterCalls(w);
  api.createBrowserFolderPinAdapters(w.host).setSavedBaseline(w.here.tab, BASELINE);
  assert.deepEqual(calls, ['here']);
  assert.equal(w.other.tab._zenPinnedInitialState.entry.url, 'https://example.test/new');
});

test('the saved-address write is declined before Zen\'s setter when the copies can\'t be verified', () => {
  const cases = {
    ...ORIGIN_FAILURES,
    'a window Zen writes is not checkable (no workspaces state yet)': w => { delete w.other.win.gZenWorkspaces.privateWindowOrDisabled; },
    'a window Zen writes has another sync owner': w => { w.other.win.gZenWindowSync = {}; },
  };
  for (const [label, change] of Object.entries(cases)) {
    const w = world(), calls = setterCalls(w);
    change(w);
    const a = api.createBrowserFolderPinAdapters(w.host);
    assert.throws(() => a.setSavedBaseline(w.here.tab, BASELINE), /could not be verified/, label);
    assert.deepEqual(calls, [], label);
    assert.equal(w.other.tab._zenPinnedInitialState, undefined, label);
    assert.equal(w.here.tab._zenPinnedInitialState, undefined, label);
  }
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
  store.write(w.here.tab, true);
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
  for (const tab of [w.here.tab, w.here.second]) first.store.write(tab, false);
  const intent = tab => first.store.read(tab).explicit;
  const both = (which = 'tab') => [intent(w.here[which]), intent(w.other[which])];
  const urls = (which = 'tab') => [w.here[which], w.other[which]].map(t => t._zenPinnedInitialState?.entry?.url);
  return {w, values, calls, adapters, ...first, intent, both, urls};
}
const breakDiscovery = w => { Object.defineProperty(w.host.BrowserWindowTracker, 'orderedWindows', {get() { throw new Error('gone'); }}); };
const conflictWith = (c, explicit) => c.values.set(`other:${api.FOLDER_PIN_INTENT_KEY}`,
  JSON.stringify({schema: 1, tabId: 'tab-1', explicit}));

test('Pin URL on a tab whose other copy Zen would write is missing from that window\'s workspace list: refused, nothing written', async () => {
  const c = await commandWorld();
  c.w.other.win.gZenWorkspaces.allStoredTabs = [c.w.other.second];
  assert.deepEqual(await c.policy.pin(c.w.here.tab), {ok: false, reason: 'windows-unverified'});
  assert.deepEqual(c.calls, [], 'Zen\'s setter never called');
  assert.deepEqual(c.both(), [false, false]);
  assert.deepEqual(c.urls(), [undefined, undefined]);
  c.w.other.win.gZenWorkspaces.allStoredTabs = [c.w.other.tab, c.w.other.second];
  assert.deepEqual(await c.policy.pin(c.w.here.tab), {ok: true}, 'once the copy is listed again, Pin URL works');
  assert.deepEqual(c.both(), [true, true]);
  assert.deepEqual(c.urls(), ['https://example.test/current', 'https://example.test/current']);
});

test('a failed Pin URL record write rolls back the saved address on every copy Zen wrote', async () => {
  const c = await commandWorld();
  c.w.fail = (tab, name) => tab.name === 'here' && name === api.FOLDER_PIN_INTENT_KEY;
  assert.equal((await c.policy.pin(c.w.here.tab)).ok, false);
  assert.deepEqual(c.calls, ['here']);
  assert.deepEqual(c.both(), [false, false]);
  assert.deepEqual(c.urls(), [undefined, undefined]);
});

test('when the window list can\'t be read, Unpin URL (now or delayed) and the already-pinned Pin URL refuse and write nothing', async () => {
  const c = await commandWorld();
  c.store.write(c.w.here.tab, true);
  breakDiscovery(c.w);
  assert.deepEqual(await c.policy.unpin(c.w.here.tab), {ok: false, reason: 'windows-unverified'});
  assert.deepEqual(await c.policy.pin(c.w.here.tab), {ok: false, reason: 'windows-unverified'});
  assert.deepEqual(await c.policy.update(c.w.here.tab), {ok: false, reason: 'windows-unverified'});
  assert.deepEqual(c.both(), [true, true]);
});

test('a delayed Unpin URL writes nothing when the window list breaks before it fires', async () => {
  const c = await commandWorld();
  c.store.write(c.w.here.tab, true);
  let fire;
  const grace = new api.FolderPinUnpinGrace({...c.a, setTimer: fn => { fire = fn; return 1; }, clearTimer() {}},
    c.store, c.policy);
  assert.deepEqual(await grace.toggle(c.w.here.tab, 5000), {ok: true, reason: 'pending'});
  breakDiscovery(c.w);
  await fire();
  assert.deepEqual(c.both(), [true, true]);
  breakDiscovery(c.w);
  assert.deepEqual(await grace.toggle(c.w.here.tab, 0), {ok: false, reason: 'windows-unverified'});
  assert.deepEqual(c.both(), [true, true]);
});

test('the already-pinned Pin URL with a disagreeing copy refuses when the list can\'t be verified', async () => {
  const c = await commandWorld();
  c.store.write(c.w.here.tab, true);
  conflictWith(c, false);
  c.w.other.win.gZenWorkspaces.allStoredTabs = [c.w.other.second];
  assert.deepEqual(await c.policy.pin(c.w.here.tab), {ok: false, reason: 'windows-unverified'});
  assert.deepEqual(c.both(), [true, false]);
  c.w.other.win.gZenWorkspaces.allStoredTabs = [c.w.other.tab, c.w.other.second];
  assert.deepEqual(await c.policy.pin(c.w.here.tab), {ok: true});
  assert.deepEqual(c.both(), [true, true]);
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
  const hooks = new api.FolderPinNativeHooks(c.w.host, c.policy, c.a, r => results.push(r));
  hooks.start();
  const event = () => ({target: c.w.here.cmd, preventDefault() {}, stopImmediatePropagation() {}, getModifierState: () => false});
  return {manager, listeners, results, hooks, event};
}

test('a URL-pin conflict does not block Close, Unload (with a healthy tab) or the close command; Use Current Page still waits', async () => {
  const c = await commandWorld();
  c.store.write(c.w.here.tab, true);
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

test('after a failed rollback, an explicit Pin URL or Unpin URL settles every copy and clears the mark, even after a reload', async () => {
  const c = await commandWorld();
  // Injected: the other copy's record can't be written, and the address rollback fails.
  c.w.fail = (tab, name) => tab.name === 'other' && name === api.FOLDER_PIN_INTENT_KEY;
  const restore = c.a.restoreBaseline;
  c.a.restoreBaseline = () => false;
  assert.deepEqual(await c.policy.pin(c.w.here.tab), {ok: false, reason: 'rollback-failed'});
  assert.deepEqual(c.urls(), ['https://example.test/current', 'https://example.test/current'], 'the address stayed new');
  assert.equal(c.policy.blocked(c.w.here.tab), 'uncertain-state');
  // Writes work again; the mod is loaded again in this window (a new policy, same Zen).
  c.w.fail = null;
  c.a.restoreBaseline = restore;
  const again = await c.adapters();
  assert.equal(again.policy.blocked(c.w.here.tab), 'uncertain-state', 'the mark outlives a reload');
  c.w.here.tab.state = {entries: [{url: 'https://example.test/chosen', title: 'Chosen'}], index: 1, image: null};
  assert.deepEqual(await again.policy.pin(c.w.here.tab), {ok: true});
  assert.deepEqual(c.both(), [true, true]);
  assert.deepEqual(c.urls(), ['https://example.test/chosen', 'https://example.test/chosen']);
  assert.equal(again.policy.blocked(c.w.here.tab), null, 'mark cleared: other commands work again');
  assert.equal(again.a.coordinator.uncertain.has('tab-1'), false, 'the shared mark every window reads is gone');
  // Unpin URL settles a marked tab too; an already-pinned Pin URL rewrites this copy's address everywhere.
  again.a.coordinator.uncertain.add('tab-1');
  c.w.other.tab._zenPinnedInitialState = {entry: {url: 'https://example.test/stale'}, image: null};
  assert.deepEqual(await again.policy.pin(c.w.here.tab), {ok: true});
  assert.deepEqual(c.urls(), ['https://example.test/chosen', 'https://example.test/chosen']);
  assert.equal(again.policy.blocked(c.w.here.tab), null);
  again.a.coordinator.uncertain.add('tab-1');
  assert.deepEqual(await again.policy.unpin(c.w.here.tab), {ok: true});
  assert.deepEqual(c.both(), [false, false]);
  assert.equal(again.policy.blocked(c.w.here.tab), null);
});

test('a marked tab with a malformed copy stays blocked, even for Pin URL and Unpin URL', async () => {
  const c = await commandWorld();
  c.a.coordinator.uncertain.add('tab-1');
  c.values.set(`other:${api.FOLDER_PIN_INTENT_KEY}`, 'bad');
  assert.deepEqual(await c.policy.pin(c.w.here.tab), {ok: false, reason: 'conflicting-intent'});
  c.values.set(`other:${api.FOLDER_PIN_INTENT_KEY}`, JSON.stringify({schema: 1, tabId: 'tab-1', explicit: false}));
  c.w.other.tab.closest = () => null;
  assert.equal(c.policy.blocked(c.w.here.tab, {resolving: true}), 'windows-unverified');
});
